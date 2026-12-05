import { cacheLife } from "next/cache";
import type { Feature, Geometry, Position } from "geojson";
import type { RoadClosure, TrafficCamera } from "@/types/flood";
import { inRegion } from "@/lib/region";
import { getJson } from "./http";

const COTRIP = "https://api-511x-co.carsprogram.org";
const CAMERA_FEED = `${COTRIP}/cameras/map-features`;
const EVENT_FEED = `${COTRIP}/events/map-features`;

interface CameraView {
  type: string;
  url?: string;
  videoPreviewUrl?: string;
  broken?: boolean;
}

interface COtripCamera {
  id: number;
  name: string;
  public: boolean;
  route?: string;
  location?: { cityReference?: string };
  views?: CameraView[];
}

function mediaUrl(raw: string | undefined, hosts: RegExp, extension: RegExp): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && hosts.test(url.hostname) && extension.test(url.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

function toCamera({ geometry, properties: p }: Feature<Geometry, COtripCamera>): TrafficCamera[] {
  if (geometry?.type !== "Point" || p?.public !== true || !p.name?.trim()) return [];
  const [lon, lat] = geometry.coordinates;
  if (!inRegion(lon, lat)) return [];
  const views = (p.views ?? []).flatMap((view) => {
    if (view.broken) return [];
    const streamUrl = mediaUrl(view.url, /^publicstreamer[0-9]+\.cotrip\.org$/, /\.m3u8$/i);
    const imageUrl = mediaUrl(view.videoPreviewUrl ?? view.url, /^cocam\.carsprogram\.org$/, /\.(png|jpe?g)$/i);
    return imageUrl ? [{ imageUrl, streamUrl }] : [];
  });
  const selected = views.find((view) => view.streamUrl) ?? views[0];
  if (!selected) return [];
  return [{
    id: `cdot-${p.id}`,
    source: "cdot",
    name: p.name.trim(),
    route: p.route ?? "",
    direction: "",
    county: "",
    nearby: p.location?.cityReference ?? "",
    lat,
    lon,
    ...selected,
  }];
}

export async function getCOtripCameras(): Promise<TrafficCamera[]> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  const data = await getJson<{ features: Feature<Geometry, COtripCamera>[] }>(CAMERA_FEED, { timeoutMs: 15_000 });
  if (!Array.isArray(data.features)) throw new Error("Unexpected COtrip camera data");
  return [...new Map(data.features.flatMap(toCamera).map((camera) => [camera.id, camera])).values()];
}

interface COtripTime {
  time: number | null;
}

interface COtripEvent {
  id: string;
  active: boolean;
  eventDelayed?: boolean;
  agency?: string;
  icon?: string;
  title?: string;
  route?: string;
  eventReport?: {
    active?: boolean;
    beginTime?: COtripTime | null;
    endTime?: COtripTime | null;
    scheduleOccurrences?: { startTime: COtripTime; endTime: COtripTime }[];
    eventDescription?: { descriptionBrief?: string };
  };
}

function intervalIsCurrent(start: number | null | undefined, end: number | null | undefined, now: number) {
  return (start == null || start <= now) && (end == null || end > now);
}

function timestamp(ms: number | null | undefined): string | null {
  return typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}

function currentRoadClosure({ geometry, properties: p }: Feature<Geometry, COtripEvent>, now: number): RoadClosure[] {
  const report = p.eventReport;
  if (!p.id || !p.active || p.eventDelayed || !report || report.active === false ||
      p.agency !== "Colorado Department of Transportation") return [];
  const title = p.title?.trim();
  if (!title) return [];
  const full = p.icon === "tg_closure";
  const limited = p.icon === "tg_lane_closure";
  const flooding = /\bflood(?:ing|ed)?\b/i.test(title);
  if (!(full || limited || flooding)) return [];

  const begins = report.beginTime?.time;
  const ends = report.endTime?.time;
  if (!intervalIsCurrent(begins, ends, now)) return [];
  const periods = report.scheduleOccurrences ?? [];
  const activePeriod = periods.find(({ startTime, endTime }) => intervalIsCurrent(startTime.time, endTime.time, now));
  if (periods.length && !activePeriod) return [];

  const line = geometry?.type === "LineString" || geometry?.type === "MultiLineString" ? geometry : undefined;
  const points: Position[] = line?.type === "LineString" ? line.coordinates
    : line?.type === "MultiLineString" ? line.coordinates.flat()
    : geometry?.type === "Point" ? [geometry.coordinates] : [];
  const position = points.find(([lon, lat]) => inRegion(lon, lat));
  if (!position) return [];
  const [lon, lat] = position;
  const [heading, ...detail] = title.split(": ");
  const direction = heading.match(/\b(north|south|east|west)bound$/i)?.[1]
    ?? (/\bin both directions$/i.test(heading) ? "Both" : "");
  const reason = detail.join(": ").replace(/\.$/, "") || title;
  return [{
    id: `cotrip-${p.id}`,
    source: "cotrip",
    route: p.route?.trim() || heading,
    direction: direction ? direction[0].toUpperCase() + direction.slice(1).toLowerCase() : "",
    from: "",
    to: "",
    nearby: report.eventDescription?.descriptionBrief?.trim() ?? "",
    county: "",
    full,
    closureType: full ? "Full closure" : limited ? "Lane or shoulder restriction" : "Flooding reported",
    lanesClosed: "",
    totalLanes: "",
    lanesNote: limited ? reason : null,
    reason,
    stormRelated: /flood|wash[ -]?out|mudslide|storm damage/i.test(title),
    facility: "",
    started: timestamp(activePeriod?.startTime.time ?? begins),
    ends: timestamp(activePeriod?.endTime.time ?? ends),
    endIndefinite: false,
    delayMinutes: null,
    lat,
    lon,
    endLat: null,
    endLon: null,
    geometry: line,
  }];
}

export async function getCOtripRoadClosures(): Promise<RoadClosure[]> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 600 });
  const data = await getJson<{ features: Feature<Geometry, COtripEvent>[] }>(EVENT_FEED, { timeoutMs: 18_000 });
  if (!Array.isArray(data.features)) throw new Error("Unexpected COtrip road event data");
  const now = Date.now();
  return [...new Map(data.features.flatMap((event) => currentRoadClosure(event, now)).map((c) => [c.id, c])).values()];
}
