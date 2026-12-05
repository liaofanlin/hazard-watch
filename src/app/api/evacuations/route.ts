import { connection } from "next/server";
import { IS_COLORADO } from "@/lib/region";
import { cachedJson, errorJson } from "@/lib/http";
import { getBoulderEvacuations } from "@/lib/api/colorado";
import { getEvacuationZones } from "@/lib/api/evacuations";

/** Evacuation orders can change minute to minute: keep the edge copy short. */
export async function GET() {
  if (IS_COLORADO) await connection();
  try {
    const zones = await (IS_COLORADO ? getBoulderEvacuations() : getEvacuationZones());
    return cachedJson({ zones, fetchedAt: new Date().toISOString() }, IS_COLORADO ? 30 : 60, IS_COLORADO ? 0 : 120);
  } catch (err) {
    console.error("evacuations", err);
    return errorJson("Evacuation zone data is unavailable", 502);
  }
}
