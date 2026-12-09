import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark, WaveEdge } from "@/components/brand/Wordmark";
import { IS_COLORADO, REGION } from "@/lib/region";

export const metadata: Metadata = {
  title: `About · ${REGION.name}`,
  description: `Who built ${REGION.name}, why, where the data comes from, and how to use it responsibly.`,
};

const REPO = "https://github.com/mcsplat/bay-flood";

const SOURCES: [string, string, string][] = IS_COLORADO ? [
  ["National Weather Service", "Winter weather, severe thunderstorms, tornadoes, floods, high winds, extreme temperatures, and fire weather", "about every 2 minutes"],
  ["National Weather Service", "Gridded precipitation forecasts for selected locations across the coverage area", "about every 15 minutes"],
  ["NOAA National Water Prediction Service", "Creek and river levels, flood stages, and official river forecasts", "about every 5 minutes"],
  ["Iowa Environmental Mesonet", "NWS NEXRAD radar mosaic", "about every 5 minutes"],
  ["Boulder County Public Works", "Reported medium- and long-term road closures and access restrictions", "about every 5 minutes"],
  ["CDOT COtrip", "Highway closures, lane restrictions, and traffic cameras", "closures about every 2 minutes, cameras about every 15 minutes"],
  ["Xcel Energy", "Reported outage points and restoration estimates where available. Power Out Map provides county totals if the Xcel feed is unavailable.", "about every 5 minutes"],
  ["Boulder County Office of Disaster Management", "Active evacuation orders, warnings, and shelter-in-place orders published by Boulder County", "about every minute"],
] : [
  ["National Weather Service", "Flood, flash flood, coastal flood, and surf alerts, plus the rain forecast", "about every 2 minutes"],
  ["Cal OES evacuation zones", "County evacuation orders, warnings, and shelter-in-place zones", "about every 2 minutes"],
  ["NOAA Tides & Currents", `${REGION.tidePanel}, predicted tides, and flood thresholds`, "about every 6 minutes"],
  ["NOAA National Water Prediction Service (USGS gauges)", "Creek and river levels, flood stages, and official river forecasts", "about every 5 minutes"],
  ["California Geological Survey and Cal OES", "Tsunami Hazard Areas for evacuation planning", "when the state reissues a county map"],
  ["Caltrans Lane Closure System", "State highway closures crews have in place", "about every 5 minutes"],
  ...(REGION.chp511 ? [["511 SF Bay", "CHP reports of flooding on the road", "about every 5 minutes"] as [string, string, string]] : []),
  [`Cal OES (mirroring ${REGION.utilities})`, "Active power outages and outage areas", "about every 15 minutes"],
  ["Caltrans", "Traffic camera stills and live video", "every few minutes"],
];

export default function AboutPage() {
  return (
    <main className="w-full">
      <div className="bg-gradient-to-br from-brand-navy to-brand-deep pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto max-w-2xl px-4 pb-6 pt-8 sm:pt-12">
          <Link href="/" className="text-sm font-medium text-brand-foam hover:text-white">
            ← Back to the map
          </Link>
          <h1 className="mt-6">
            <Wordmark tone="light" size="md" tagline="About this project" />
          </h1>
        </div>
        <WaveEdge />
      </div>

      <div className="mx-auto max-w-2xl px-4 pb-14">

      <div
        role="note"
        className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed"
      >
        <p className="font-semibold">Informative, not authoritative</p>
        <p className="mt-1">
          {REGION.name} pulls together public data so you can see what&apos;s happening in one place. It is not an
          official warning service and it can be wrong, late, or incomplete. Feeds go down, sensors fail, and
          forecasts and trend estimates are only estimates. Always follow evacuation orders and instructions from
          local officials, and call 911 in an emergency.
        </p>
      </div>

      <Section title="Original Author">
        <p>
          <a href="https://www.linkedin.com/in/matthewecarter/" className="font-medium text-accent underline">Matt Carter</a>{" "}
          originally built Bay Flood Watch. Visit the{" "}
          <a href="https://bayflood.watch/" className="font-medium text-accent underline">original Bay Flood Watch</a>{" "}
          and{" "}
          <a href="https://la.bayflood.watch/" className="font-medium text-accent underline">SoCal Flood Watch</a>, or view the{" "}
          <a href={REPO} className="font-medium text-accent underline">original source code on GitHub</a>.
        </p>
      </Section>

      <Section title="Modification in This Site">
        {IS_COLORADO ? (
          <>
            <p>
              Denver–Boulder Hazard Watch is based on Matt Carter&apos;s original Bay Flood Watch and was adapted for
              the Denver–Boulder area by{" "}
              <a href="https://www.linkedin.com/in/liaofanlin/" className="font-medium text-accent underline">Liaofan Lin</a>.
            </p>
            <p>
              During storms or periods of elevated wildfire risk, it can take several websites to see what&apos;s
              happening across the Denver–Boulder area and surrounding counties. Denver–Boulder Hazard Watch brings
              NWS alerts, including fire-weather alerts, together with weather radar (reflectivity), creek and river
              levels, road closures, and power outages on one live map.
            </p>
            <p>
              Suggestions and bug reports about this version are welcome. Please{" "}
              <a href="https://www.linkedin.com/in/liaofanlin/" className="font-medium text-accent underline">message me directly on LinkedIn</a>.
            </p>
          </>
        ) : (
          <>
            <p>
              These sites are versions of Matt Carter&apos;s original app, modified by{" "}
              <a href="https://www.linkedin.com/in/liaofanlin/" className="font-medium text-accent underline">Liaofan Lin</a>{" "}
              and used mainly for personal testing.
            </p>
            <p>
              When a big storm rolls through {REGION.place}, the information you need is scattered: weather alerts in one
              place, creek gauges in another, and tide tables and traffic cameras on
              other sites. Wildfire season has apps that pull everything into a single, live picture. Flooding deserved the same.
            </p>
            <p>
              The goal is simple: help people see what&apos;s happening right now, and which way things are heading, so
              they can make better decisions about where to go and when to stay put.
            </p>
          </>
        )}
      </Section>

      <Section title="Where the data comes from">
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {SOURCES.map(([name, what, how]) => (
            <li key={what} className="px-4 py-3">
              <p className="text-sm font-medium">{name}</p>
              <p className="text-sm text-muted">
                {what} · refreshed {how}
              </p>
            </li>
          ))}
        </ul>
        <p>
          {IS_COLORADO
            ? "The app calculates the 48-hour flood outlook from precipitation forecasts, river conditions, and flood alerts. Fire-weather alerts describe conditions that favor fire spread. See the official links on the map for current fires, evacuation instructions, outages, and roads."
            : "The app calculates estimates such as projected high tides and trend directions from these data and labels them as estimates."}
        </p>
      </Section>

      <Section title="Use it responsibly">
        <ul className="list-disc space-y-1 pl-5">
          <li>Never drive or walk into flood water. Six inches of moving water can knock you down; a foot can float a car.</li>
          <li>Don&apos;t stop on a freeway or near flood water to check a traffic camera in person.</li>
          <li>Treat downed power lines as live, and stay out of standing water near them.</li>
          <li>Sign up for your county&apos;s official emergency alerts; this app does not replace them.</li>
        </ul>
      </Section>

      <Section title="Open source">
        <p>
          {REGION.name} is open source under the{" "}
          <a href={`${REPO}/blob/main/LICENSE`} className="font-medium text-accent underline-offset-2 hover:underline">
            MIT License
          </a>
          . Anyone can read the code, run it, and build on it.
        </p>
        <p>
          Contributions are encouraged: pull requests, bug reports, and ideas for new data sources (county creek
          sensors, emergency shelters, road closures) all make it more useful for everyone. The{" "}
          <a href={`${REPO}/blob/main/CONTRIBUTING.md`} className="font-medium text-accent underline-offset-2 hover:underline">
            contributing guide
          </a>{" "}
          explains how to get started.
        </p>
      </Section>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed">{children}</div>
    </section>
  );
}
