// Google PageSpeed Insights (Lighthouse) integration.
// Works without an API key at a low rate limit; a key raises the ceiling.
// Fails soft: if the API is unreachable or slow, we return { available: false }
// and the rest of the audit still produces a useful report.

import { config } from "../config.js";
import type { PageSpeedSummary } from "./types.js";

const ENDPOINT =
  "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export async function runPageSpeed(url: string): Promise<PageSpeedSummary> {
  const params = new URLSearchParams({ url, strategy: "mobile" });
  for (const cat of ["performance", "seo", "accessibility", "best-practices"]) {
    params.append("category", cat);
  }
  if (config.pagespeedApiKey) params.set("key", config.pagespeedApiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(`${ENDPOINT}?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) return { available: false };
    const data: any = await res.json();

    const cats = data?.lighthouseResult?.categories ?? {};
    const audits = data?.lighthouseResult?.audits ?? {};
    const pct = (c: any) =>
      typeof c?.score === "number" ? Math.round(c.score * 100) : undefined;

    return {
      available: true,
      performance: pct(cats.performance),
      seo: pct(cats.seo),
      accessibility: pct(cats.accessibility),
      bestPractices: pct(cats["best-practices"]),
      lcp: audits["largest-contentful-paint"]?.displayValue,
      cls: audits["cumulative-layout-shift"]?.displayValue,
      tbt: audits["total-blocking-time"]?.displayValue,
    };
  } catch {
    return { available: false };
  } finally {
    clearTimeout(timeout);
  }
}
