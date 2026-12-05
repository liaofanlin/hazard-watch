import { IS_COLORADO } from "@/lib/region";
import { cachedJson, errorJson } from "@/lib/http";
import { getCOtripCameras } from "@/lib/api/cotrip";
import { getCameras } from "@/lib/api/cameras";

export async function GET() {
  try {
    return cachedJson({ cameras: await (IS_COLORADO ? getCOtripCameras() : getCameras()), fetchedAt: new Date().toISOString() }, 900);
  } catch (err) {
    console.error("cameras", err);
    return errorJson(IS_COLORADO ? "COtrip traffic cameras are unavailable" : "Caltrans traffic cameras are unavailable", 502);
  }
}
