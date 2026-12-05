import { cachedJson, errorJson } from "@/lib/http";
import { IS_COLORADO } from "@/lib/region";
import { getAlerts, isInlandFloodAlert } from "@/lib/api/nws";
import { getGauges } from "@/lib/api/gauges";
import { getRainOutlook } from "@/lib/api/rain";
import { getTideReports } from "@/lib/api/tides";
import { buildOutlook } from "@/lib/outlook";

export async function GET() {
  try {
    // Rain is required; the other signals degrade gracefully if one upstream is down.
    const [rain, gauges, tides, alerts] = await Promise.all([
      getRainOutlook(),
      getGauges().catch(() => []),
      IS_COLORADO ? Promise.resolve([]) : getTideReports().catch(() => []),
      getAlerts().catch(() => []),
    ]);
    const floodAlerts = IS_COLORADO ? alerts.filter(({ event }) => isInlandFloodAlert(event)) : alerts;
    return cachedJson(buildOutlook(rain, gauges, tides, floodAlerts), 300);
  } catch (err) {
    console.error("outlook", err);
    return errorJson("Forecast outlook is unavailable", 502);
  }
}
