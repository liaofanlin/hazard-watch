import { getColoradoRoadClosures } from "@/lib/api/colorado";
import { getCOtripRoadClosures } from "@/lib/api/cotrip";
import { IS_COLORADO } from "@/lib/region";
import { cachedJson, errorJson } from "@/lib/http";
import { getRoadClosures } from "@/lib/api/closures";

export async function GET() {
  try {
    if (!IS_COLORADO) {
      return cachedJson({ closures: await getRoadClosures(), fetchedAt: new Date().toISOString() }, 180);
    }
    const [county, state] = await Promise.allSettled([getColoradoRoadClosures(), getCOtripRoadClosures()]);
    if (county.status === "rejected" && state.status === "rejected") {
      return errorJson("Boulder County and COtrip road feeds are unavailable", 502);
    }
    const closures = [
      ...(county.status === "fulfilled" ? county.value : []),
      ...(state.status === "fulfilled" ? state.value : []),
    ].sort((a, b) => Number(b.stormRelated) - Number(a.stormRelated) || Number(b.full) - Number(a.full));
    const unavailableSources = [
      ...(county.status === "rejected" ? ["Boulder County"] : []),
      ...(state.status === "rejected" ? ["COtrip"] : []),
    ];
    return cachedJson({ closures, unavailableSources, fetchedAt: new Date().toISOString() }, 60, 60);
  } catch (err) {
    console.error("closures", err);
    return errorJson("Caltrans road closures are unavailable", 502);
  }
}
