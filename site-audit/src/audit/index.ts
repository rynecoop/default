// Audit orchestrator — the shared "brain" both front doors reuse.
// Fetches the page, runs checks, runs PageSpeed (in parallel), and rolls
// everything up into category scores + an overall grade.

import { fetchPage, runChecks, detectTech } from "./checks.js";
import { runPageSpeed } from "./pagespeed.js";
import type {
  AuditResult,
  CategoryScore,
  AuditCategory,
  Finding,
} from "./types.js";

const CATEGORIES: AuditCategory[] = [
  "performance",
  "seo",
  "mobile",
  "security",
  "trust",
  "content",
];

const SEVERITY_POINTS: Record<Finding["severity"], number> = {
  good: 100,
  info: 100, // informational, doesn't drag the score down
  warn: 55,
  fail: 15,
};

function scoreCategory(findings: Finding[], category: AuditCategory): number {
  const relevant = findings.filter(
    (f) => f.category === category && f.severity !== "info"
  );
  if (!relevant.length) return 100;
  const total = relevant.reduce((sum, f) => sum + SEVERITY_POINTS[f.severity], 0);
  return Math.round(total / relevant.length);
}

function gradeFor(score: number): string {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

export async function auditSite(rawUrl: string): Promise<AuditResult> {
  const fetchedAt = new Date().toISOString();

  let page;
  try {
    page = await fetchPage(rawUrl);
  } catch (err: any) {
    return {
      url: rawUrl,
      finalUrl: rawUrl,
      fetchedAt,
      overallScore: 0,
      grade: "F",
      categoryScores: [],
      findings: [],
      pagespeed: { available: false },
      tech: {},
      error:
        "We couldn't load that site. Double-check the address is correct and publicly reachable.",
    };
  }

  // A non-success status means we never got the real page (error page, block,
  // login wall). Auditing that HTML would produce misleading findings — bail
  // with a clear message instead.
  if (page.status >= 400) {
    return {
      url: page.requestedUrl,
      finalUrl: page.finalUrl,
      fetchedAt,
      overallScore: 0,
      grade: "F",
      categoryScores: [],
      findings: [],
      pagespeed: { available: false },
      tech: {},
      responseMs: page.responseMs,
      error: `The site returned an HTTP ${page.status} and couldn't be audited. Check that the address is public and reachable.`,
    };
  }

  // Guard against near-empty bodies (e.g. JS-only shells or proxy error pages).
  if (Buffer.byteLength(page.html, "utf8") < 200) {
    return {
      url: page.requestedUrl,
      finalUrl: page.finalUrl,
      fetchedAt,
      overallScore: 0,
      grade: "F",
      categoryScores: [],
      findings: [],
      pagespeed: { available: false },
      tech: {},
      responseMs: page.responseMs,
      error:
        "We couldn't read any content from that page. It may block automated requests or render entirely via JavaScript.",
    };
  }

  // Run the cheap local checks and the PageSpeed call concurrently.
  const [pagespeed] = await Promise.all([runPageSpeed(page.finalUrl)]);
  const findings = runChecks(page);
  const tech = detectTech(page.html, page.headers);

  const categoryScores: CategoryScore[] = CATEGORIES.map((category) => ({
    category,
    score: scoreCategory(findings, category),
  }));

  // Blend our heuristic score with Lighthouse when available (Lighthouse is
  // authoritative for performance/seo, so let it nudge those categories).
  if (pagespeed.available) {
    const nudge = (cat: AuditCategory, ls?: number) => {
      if (ls === undefined) return;
      const c = categoryScores.find((x) => x.category === cat);
      if (c) c.score = Math.round(c.score * 0.4 + ls * 0.6);
    };
    nudge("performance", pagespeed.performance);
    nudge("seo", pagespeed.seo);
  }

  const overallScore = Math.round(
    categoryScores.reduce((s, c) => s + c.score, 0) / categoryScores.length
  );

  return {
    url: page.requestedUrl,
    finalUrl: page.finalUrl,
    fetchedAt,
    overallScore,
    grade: gradeFor(overallScore),
    categoryScores,
    findings,
    pagespeed,
    tech,
    responseMs: page.responseMs,
  };
}

export type { AuditResult } from "./types.js";
