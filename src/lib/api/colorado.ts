import { cacheLife } from "next/cache";
import type { LineString, MultiLineString, Position } from "geojson";
import { REGION, REGION_ENVELOPE, inRegion } from "@/lib/region";
import type { EvacuationStatus, EvacuationZone, OutageReport, PowerOutage, RoadClosure } from "@/types/flood";
import { queryGeoJson } from "./arcgis";
import { getJson } from "./http";

const BOULDER_ROADS = "https://amsagsprod1-bouldercounty.msappproxy.net/server/rest/services/PW/genRoadClosures/FeatureServer/0";
const BOULDER_EVACUATIONS = "https://services3.arcgis.com/0jWpHMuhmHsukKE3/arcgis/rest/services/Evacuation_Notification_Areas__Public_VIEW_NEW/FeatureServer/0";
const XCEL_OUTAGES = "https://emcs-gis.esriemcs.com/arcgis/rest/services/Xcel/XcelOutage/MapServer/3";
const OUTAGE_TOTALS = "https://poweroutmap.com/api/v1/outages/states/CO";
const COUNTY_FIPS = new Set(REGION.fips.map((code) => code.slice(1)));

// Representative display locations near each county's communities, independent of outage locations.
const COUNTY_MARKERS: Partial<Record<string, [number, number]>> = {
  "08001": [-104.806, 39.986],
  "08005": [-104.754, 39.614],
  "08013": [-105.29, 40.036],
  "08014": [-105.07, 39.933],
  "08031": [-104.972, 39.737],
  "08059": [-105.228, 39.704],
  "08019": [-105.51, 39.71],
  "08035": [-104.86, 39.37],
  "08039": [-104.46, 39.35],
  "08047": [-105.51, 39.8],
  "08049": [-106.11, 40.06],
  "08057": [-106.28, 40.73],
  "08069": [-105.08, 40.59],
  "08073": [-103.54, 39.14],
  "08075": [-103.21, 40.63],
  "08087": [-103.8, 40.25],
  "08093": [-105.99, 39.22],
  "08095": [-102.31, 40.58],
  "08115": [-102.26, 40.99],
  "08117": [-106.04, 39.48],
  "08121": [-103.21, 40.16],
  "08123": [-104.71, 40.42],
};

const BOULDER_EVACUATION_STATUS: ReadonlyMap<string, EvacuationStatus> = new Map([
  ["Evacuation Order", "order"],
  ["Order to Evacuate", "order"],
  ["BCSO - IPAWS - Evacuation Order", "order"],
  ["Evacuation Warning", "warning"],
  ["Warning to Evacuate", "warning"],
  ["BCSO - IPAWS - Evacuation Warning", "warning"],
  ["Shelter In Place Order", "shelter"],
  ["Order to Shelter in Place", "shelter"],
]);

interface BoulderEvacuation {
  OBJECTID: number;
  EvacStatus: string;
  EvacZoneName: string | null;
  INCIDENTNM: string | null;
  DESCRIPTION: string | null;
  MESSAGE: string | null;
  NOTIFICATIONID: string | null;
  BEGINDATE: number | null;
  ENDDATE: number | null;
  LASTUPDATE: number | null;
}

export async function getBoulderEvacuations(): Promise<EvacuationZone[]> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 180 });

  const statuses = [...BOULDER_EVACUATION_STATUS.keys()].map((status) => `'${status}'`).join(",");
  const { features } = await queryGeoJson<BoulderEvacuation>(BOULDER_EVACUATIONS, {
    where: `IncidentStatus = 'Yes' AND DisplayPublic = 'Yes' AND EvacStatus IN (${statuses})`,
    outFields: "OBJECTID,EvacStatus,EvacZoneName,INCIDENTNM,DESCRIPTION,MESSAGE,NOTIFICATIONID,BEGINDATE,ENDDATE,LASTUPDATE",
    geometry: REGION_ENVELOPE,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    maxAllowableOffset: "0.0002",
    orderByFields: "OBJECTID",
  });
  const now = Date.now();
  return features.flatMap(({ geometry, properties: p }) => {
    const status = BOULDER_EVACUATION_STATUS.get(p.EvacStatus);
    if (!status || (p.BEGINDATE != null && p.BEGINDATE > now) || (p.ENDDATE != null && p.ENDDATE <= now)) return [];
    const points: Position[] = geometry?.type === "Polygon" ? geometry.coordinates.flat()
      : geometry?.type === "MultiPolygon" ? geometry.coordinates.flat(2) : [];
    if (!geometry || !points.length) return [];
    const west = points.reduce((v, [lon]) => Math.min(v, lon), Infinity);
    const east = points.reduce((v, [lon]) => Math.max(v, lon), -Infinity);
    const south = points.reduce((v, [, lat]) => Math.min(v, lat), Infinity);
    const north = points.reduce((v, [, lat]) => Math.max(v, lat), -Infinity);
    const updated = p.LASTUPDATE ?? p.BEGINDATE;
    return [{
      id: `boulder-evac-${p.OBJECTID}`,
      status,
      statusLabel: p.EvacStatus,
      county: "Boulder",
      city: "",
      zoneName: p.EvacZoneName?.trim() || p.INCIDENTNM?.trim() || "Boulder County notification area",
      zoneId: p.NOTIFICATIONID?.trim() || String(p.OBJECTID),
      reason: null,
      criticalInfo: null,
      publicInfo: p.MESSAGE?.trim() || p.DESCRIPTION?.trim() || null,
      updated: updated == null ? null : new Date(updated).toISOString(),
      geometry,
      lon: (west + east) / 2,
      lat: (south + north) / 2,
    }];
  });
}

interface BoulderRoad {
  OBJECTID: number;
  RoadName: string;
  TypeofClosure: string;
  Remarks: string | null;
}

export async function getColoradoRoadClosures(): Promise<RoadClosure[]> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 300, expire: 3600 });

  const { features } = await queryGeoJson<BoulderRoad>(BOULDER_ROADS, {
    where: "RecordStatus = 'Active' AND TypeofClosure IN ('Closed', 'Open – Limited Access')",
    outFields: "OBJECTID,RoadName,TypeofClosure,Remarks",
    orderByFields: "OBJECTID",
  });

  const closures: RoadClosure[] = [];
  for (const { geometry, properties: p } of features) {
    if (geometry?.type !== "LineString" && geometry?.type !== "MultiLineString") continue;
    const line: LineString | MultiLineString = geometry;
    const points = line.type === "LineString" ? line.coordinates : line.coordinates.flat();
    const position = points.find(([lon, lat]) => inRegion(lon, lat));
    if (!position || !p.RoadName?.trim()) continue;
    const [lon, lat] = position;
    const full = p.TypeofClosure === "Closed";
    const reason = p.Remarks?.trim() || "Reason not provided";
    closures.push({
      id: `boulder-${p.OBJECTID}`,
      source: "boulder-county",
      route: p.RoadName.trim(),
      direction: "",
      from: "",
      to: "",
      nearby: "",
      county: "Boulder",
      full,
      closureType: full ? "Full closure" : "Limited access",
      lanesClosed: "",
      totalLanes: "",
      lanesNote: null,
      reason,
      stormRelated: /flood|wash[ -]?out|mudslide|storm damage/i.test(reason),
      facility: "",
      started: null,
      ends: null,
      endIndefinite: false,
      delayMinutes: null,
      lat,
      lon,
      endLat: null,
      endLon: null,
      geometry: line,
    });
  }
  return closures.sort((a, b) => Number(b.stormRelated) - Number(a.stormRelated) || Number(b.full) - Number(a.full));
}

interface XcelOutage {
  objectid: number;
  county: string | null;
  customers: number | null;
  cause: string | null;
  off_: number | null;
  etr: number | null;
}

function outageTime(value: number | null): string | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? new Date(value).toISOString() : null;
}

async function getXcelOutages(): Promise<OutageReport> {
  const { features } = await queryGeoJson<XcelOutage>(XCEL_OUTAGES, {
    where: "states = 'CO' AND customers > 0",
    geometry: REGION_ENVELOPE,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "objectid,county,customers,cause,off_,etr",
    orderByFields: "objectid",
  }, { timeoutMs: 10_000 });

  const counties = new Map(REGION.counties.map((name) => [name.toUpperCase(), { county: name, outages: 0, customers: 0 }]));
  const outages: PowerOutage[] = features.flatMap(({ geometry, properties: p }) => {
    const county = p.county ? counties.get(p.county.trim().toUpperCase()) : undefined;
    if (geometry?.type !== "Point" || !county || !p.customers || p.customers < 0) return [];
    const [lon, lat] = geometry.coordinates;
    if (!inRegion(lon, lat)) return [];
    county.outages += 1;
    county.customers += p.customers;
    return [{
      id: `xcel-${p.objectid}`,
      utility: "Xcel Energy",
      county: county.county,
      customers: p.customers,
      cause: p.cause?.trim() || null,
      started: outageTime(p.off_),
      estimatedRestore: outageTime(p.etr),
      lat,
      lon,
    }];
  });
  return {
    outages,
    areas: { type: "FeatureCollection", features: [] },
    totalCustomers: outages.reduce((sum, outage) => sum + outage.customers, 0),
    byCounty: [...counties.values()].filter((county) => county.outages).sort((a, b) => b.customers - a.customers),
  };
}

interface ColoradoOutageData {
  data: {
    counties: { fips: string; name: string; customers_out: number }[];
  };
  meta: { updated: string };
}

export async function getColoradoOutages(): Promise<OutageReport> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 300, expire: 3600 });

  try {
    return await getXcelOutages();
  } catch {
    return getColoradoOutageTotals();
  }
}

async function getColoradoOutageTotals(): Promise<OutageReport> {
  const totals = await getJson<ColoradoOutageData>(OUTAGE_TOTALS, { timeoutMs: 15_000 });
  if (!Array.isArray(totals.data?.counties) || !Number.isFinite(Date.parse(totals.meta?.updated))) {
    throw new Error("Unexpected Colorado outage data");
  }
  const matching = totals.data.counties
    .filter((c) => COUNTY_FIPS.has(c.fips) && Number.isFinite(c.customers_out) && c.customers_out > 0)
    .sort((a, b) => b.customers_out - a.customers_out);
  return {
    outages: [],
    areas: { type: "FeatureCollection", features: [] },
    totalCustomers: matching.reduce((sum, c) => sum + c.customers_out, 0),
    byCounty: matching.map((c) => ({ county: c.name, outages: null, customers: c.customers_out })),
    countyTotalsUpdatedAt: totals.meta.updated,
    countyMarkers: {
      type: "FeatureCollection",
      features: matching.flatMap((county) => {
        const coordinates = COUNTY_MARKERS[county.fips];
        if (!coordinates) return [];
        return [{
          type: "Feature",
          geometry: { type: "Point", coordinates },
          properties: { id: county.fips, county: county.name, customers: county.customers_out },
        }];
      }),
    },
  };
}
