import { cacheLife } from "next/cache";
import type { Feature, FeatureCollection, Geometry, Polygon, MultiPolygon } from "geojson";
import type { AlertKind, FloodAlert } from "@/types/flood";
import { IS_COLORADO, REGION, inRegion } from "@/lib/region";
import { getJson, mapLimit, settled } from "./http";

/** SAME/FIPS codes for the region's counties. */
const REGION_FIPS = new Set(REGION.fips);

// Extend NWS coverage north and east to Greeley and Fort Morgan.
const COLORADO_ALERT_BOUNDS = { ...REGION.bbox, north: 40.6, east: -103.55 };
const COLORADO_ALERT_FIPS = new Set([...REGION.fips, "008123", "008087"]); // Weld, Morgan

const WATER_EVENTS = /flood|hydrologic|coastal|surf|tsunami|surge|rain/i;
const INLAND_FLOOD_EVENTS = /^(?:(?:flash |areal )?flood\b|hydrologic\b)/i;
const FIRE_WEATHER_EVENTS = /^(?:red flag warning|fire weather watch)$/i;
const COLORADO_WEATHER_EVENTS = [
  /^(?:winter storm|winter weather|blizzard|snow squall|ice storm|freezing rain|blowing snow|heavy snow) (?:warning|watch|advisory)$/i,
  /^(?:severe thunderstorm|tornado) (?:warning|watch)$/i,
  /^(?:high wind|extreme wind|wind) (?:warning|watch|advisory)$/i,
  /^(?:extreme heat|excessive heat|heat|extreme cold|cold weather|wind chill|hard freeze|freeze|frost) (?:warning|watch|advisory)$/i,
];

export function isInlandFloodAlert(event: string) {
  return INLAND_FLOOD_EVENTS.test(event);
}

function matchesCounty(props: NwsAlertProps) {
  const counties = IS_COLORADO ? COLORADO_ALERT_FIPS : REGION_FIPS;
  return props.geocode?.SAME?.some((code) => counties.has(code)) ?? false;
}

interface NwsAlertProps {
  id: string;
  event: string;
  severity: string;
  headline: string | null;
  description: string;
  instruction: string | null;
  areaDesc: string;
  onset: string | null;
  ends: string | null;
  expires: string | null;
  senderName: string;
  affectedZones: string[];
  geocode: { SAME?: string[] };
}

function kindOf(event: string): AlertKind {
  if (/warning/i.test(event)) return "warning";
  if (/watch/i.test(event)) return "watch";
  if (/advisory/i.test(event)) return "advisory";
  return "statement";
}

async function getZoneGeometry(zoneUrl: string): Promise<Geometry | null> {
  "use cache";
  cacheLife("days");
  const zone = await getJson<Feature>(zoneUrl, { accept: "application/geo+json" });
  return zone.geometry ?? null;
}

/** Zone-based alerts have no polygon of their own; merge their zone shapes. */
async function mergeZones(zoneUrls: string[]): Promise<Geometry | null> {
  const shapes = await settled(zoneUrls.map(getZoneGeometry));
  const polygons: Polygon["coordinates"][] = [];
  for (const g of shapes) {
    if (g?.type === "Polygon") polygons.push(g.coordinates);
    if (g?.type === "MultiPolygon") polygons.push(...g.coordinates);
  }
  if (!polygons.length) return null;
  return { type: "MultiPolygon", coordinates: polygons } satisfies MultiPolygon;
}

export async function getAlerts(): Promise<FloodAlert[]> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 3600 });

  const data = await getJson<FeatureCollection<Geometry | null, NwsAlertProps>>(
    `https://api.weather.gov/alerts/active?area=${REGION.state}`,
    { accept: "application/geo+json" },
  );

  const relevant = data.features.filter(({ properties: p }) => {
    if (!IS_COLORADO) return matchesCounty(p) && WATER_EVENTS.test(p.event);
    // Resolve Colorado alert shapes before checking coverage. Forecast zones
    // can cross county boundaries, so county codes are only a geometry fallback.
    return FIRE_WEATHER_EVENTS.test(p.event)
      || isInlandFloodAlert(p.event)
      || COLORADO_WEATHER_EVENTS.some((pattern) => pattern.test(p.event));
  });

  const alerts = await mapLimit(relevant, 8, async ({ properties: p, geometry }) => ({
    countyMatch: matchesCounty(p),
    id: p.id,
    event: p.event,
    kind: kindOf(p.event),
    severity: p.severity,
    headline: p.headline ?? p.event,
    description: p.description,
    instruction: p.instruction,
    areaDesc: p.areaDesc,
    onset: p.onset,
    ends: p.ends ?? p.expires,
    sender: p.senderName,
    geometry: geometry ?? (await mergeZones(p.affectedZones)),
  }));

  return alerts.flatMap(({ countyMatch, ...alert }) => {
    if (!alert.geometry) return countyMatch ? [alert] : [];
    // Forecast and fire-weather zones can enclose the whole region.
    const visible = IS_COLORADO ? overlapsColoradoBounds(alert.geometry) : touchesRegion(alert.geometry);
    return visible ? [alert] : [];
  });
}

/** True when any vertex of the alert's shape falls inside the map region. */
function touchesRegion(g: Geometry): boolean {
  const points: number[][] =
    g.type === "Polygon" ? g.coordinates.flat()
    : g.type === "MultiPolygon" ? g.coordinates.flat(2)
    : [];
  return !points.length || points.some(([lon, lat]) => inRegion(lon, lat));
}

/** Compare each polygon's bounds, including polygons that enclose the map. */
function overlapsColoradoBounds(geometry: Geometry): boolean {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates]
    : geometry.type === "MultiPolygon" ? geometry.coordinates
    : [];
  const area = COLORADO_ALERT_BOUNDS;
  return polygons.some(([outer]) => {
    if (!outer?.length) return false;
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (const [lon, lat] of outer) {
      west = Math.min(west, lon);
      south = Math.min(south, lat);
      east = Math.max(east, lon);
      north = Math.max(north, lat);
    }
    return west <= area.east && east >= area.west && south <= area.north && north >= area.south;
  });
}
