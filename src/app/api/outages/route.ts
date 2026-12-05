import { getColoradoOutages } from "@/lib/api/colorado";
import { IS_COLORADO } from "@/lib/region";
import { cachedJson, errorJson } from "@/lib/http";
import { getOutages } from "@/lib/api/outages";

export async function GET() {
  try {
    return cachedJson({ ...(await (IS_COLORADO ? getColoradoOutages() : getOutages())), fetchedAt: new Date().toISOString() }, 120);
  } catch (err) {
    console.error("outages", err);
    return errorJson("Power outage data is unavailable", 502);
  }
}
