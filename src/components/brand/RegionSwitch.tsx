"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/format";
import { OTHER_SITES, REGION, type Region, type RegionId } from "@/lib/region";

const SHOW_REGION_SWITCH = process.env.NEXT_PUBLIC_SHOW_REGION_SWITCH !== "false";
const DISMISS_KEY = "bfw-region-hint-dismissed";

/** Arrow-out icon for links that leave for the other site. */
function OutArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M6 3.5h6.5V10M12.5 3.5 4 12" />
    </svg>
  );
}

/** Links to the other deployed regions. */
export function SwitchLink({ tone = "auto", above = false, className }: { tone?: "light" | "auto"; above?: boolean; className?: string }) {
  if (!SHOW_REGION_SWITCH || !OTHER_SITES.length) return null;
  return (
    <details className={cn("relative inline-block text-left", className)}>
      <summary className={cn(
        "cursor-pointer font-medium underline-offset-2 hover:underline",
        tone === "light" ? "text-brand-foam/90 hover:text-white" : "text-accent",
      )}>
        Switch region
      </summary>
      <nav aria-label="Other regions" className={cn("absolute left-0 z-30 w-max min-w-36 rounded-lg border border-border bg-surface p-1 text-sm text-foreground shadow-lg", above ? "bottom-full mb-1" : "mt-1 md:left-auto md:right-0")}>
        {OTHER_SITES.map((site) => (
          <a key={site.id} href={site.siteUrl} className="flex items-center justify-between gap-2 rounded px-3 py-2 hover:bg-surface-muted">
            {site.switchLabel}
            <OutArrow />
          </a>
        ))}
      </nav>
    </details>
  );
}

/** Suggest a configured site that covers the visitor's city-level IP location. */
function useVisitorRegion(): [Region | null, () => void] {
  const [site, setSite] = useState<Region | null>(null);

  useEffect(() => {
    if (!SHOW_REGION_SWITCH || !OTHER_SITES.length) return;
    const ctrl = new AbortController();
    const at = process.env.NODE_ENV === "development" ? new URLSearchParams(location.search).get("at") : null;
    fetch(`/api/where${at ? `?at=${encodeURIComponent(at)}` : ""}`, { signal: ctrl.signal, cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ region: RegionId | null }>) : null))
      .then((data) => {
        const nearby = OTHER_SITES.find((candidate) => candidate.id === data?.region);
        if (!nearby) return;
        try {
          if (localStorage.getItem(DISMISS_KEY) === nearby.id) return;
        } catch {}
        setSite(nearby);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);

  const dismiss = () => {
    setSite(null);
    if (!site) return;
    try {
      localStorage.setItem(DISMISS_KEY, site.id);
    } catch {}
  };
  return [site, dismiss];
}

/** Floating card over the map when the visitor looks to be in the other region. */
export function RegionSwitchHint() {
  const [site, dismiss] = useVisitorRegion();
  if (!site?.siteUrl) return null;
  return (
    <div
      role="region"
      aria-label={`${site.name} suggestion`}
      className={cn(
        "absolute z-20 flex flex-col items-start gap-2 rounded-2xl border border-white/10 bg-brand-navy/95 py-3 pl-3.5 pr-10 text-white shadow-xl backdrop-blur",
        "md:flex-row md:items-center md:gap-3 md:py-2.5 md:pr-10",
        // Phones: top-left, clear of the round Layers button. Desktop: under the layer bar.
        "left-3 right-[4.25rem] top-[calc(0.75rem+env(safe-area-inset-top))]",
        "md:left-1/2 md:right-auto md:top-[6rem] md:w-max md:max-w-md md:-translate-x-1/2",
      )}
    >
      <div className="min-w-0 flex-1 text-[13px] leading-snug">
        <p className="font-semibold">Looks like you&apos;re in {site.place}</p>
        <p className="text-brand-foam/80">This map covers {REGION.place}.</p>
      </div>
      <a
        href={site.siteUrl}
        className="flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-brand-navy hover:bg-brand-foam focus-visible:outline-2 focus-visible:outline-brand-foam"
      >
        Switch to {site.switchLabel}
        <OutArrow />
      </a>
      <button
        type="button"
        onClick={dismiss}
        aria-label={`Stay on ${REGION.name}`}
        className="absolute right-1.5 top-1.5 rounded-full p-1.5 text-brand-foam/80 hover:bg-white/10 hover:text-white md:top-1/2 md:-translate-y-1/2"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>
  );
}
