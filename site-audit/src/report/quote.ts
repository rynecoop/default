// 3-option quote builder ("good / better / best").
//
// Pricing is RULE-BASED and lives here so it's always YOUR numbers — the AI
// layer only personalizes the wording/positioning, never the price. Edit the
// TIERS below to match 25fifteen's real packages, or load them from a DB later.

import type { AuditResult, Finding } from "../audit/types.js";

export interface QuoteTier {
  key: "essential" | "growth" | "partner";
  name: string;
  priceLabel: string; // display string; keep pricing conversational, not exact-to-the-cent
  bestFor: string;
  includes: string[];
}

export interface Quote {
  tiers: QuoteTier[];
  /** issues that most justify acting now, pulled from the audit */
  drivers: string[];
}

// ─── Your packages. Change freely. ─────────────────────────────────────
const TIERS: QuoteTier[] = [
  {
    key: "essential",
    name: "Essential Tune-Up",
    priceLabel: "$750 one-time",
    bestFor: "A site that works but is leaking customers on fixable issues.",
    includes: [
      "Fix the highest-impact issues from this audit",
      "Mobile responsiveness + speed pass",
      "On-page SEO basics (titles, descriptions, headings)",
      "Analytics installed so you can see what's working",
    ],
  },
  {
    key: "growth",
    name: "Growth Rebuild",
    priceLabel: "$2,500 one-time",
    bestFor: "A dated or underperforming site that needs a modern foundation.",
    includes: [
      "Everything in Essential",
      "Modern, mobile-first redesign of key pages",
      "Conversion-focused calls-to-action & lead capture",
      "Full SEO setup + Google Business alignment",
      "Social sharing / Open Graph so links look sharp",
    ],
  },
  {
    key: "partner",
    name: "Growth Partner",
    priceLabel: "$500 / month",
    bestFor: "Businesses that want us handling web + growth continuously.",
    includes: [
      "Everything in Growth",
      "Ongoing updates, monitoring & security",
      "Monthly performance + SEO reporting",
      "Continuous conversion improvements",
      "Priority support & a real person to call",
    ],
  },
];

/** Pick the audit findings that make the strongest case to act. */
function topDrivers(audit: AuditResult): string[] {
  const priority: Record<Finding["severity"], number> = {
    fail: 0,
    warn: 1,
    good: 2,
    info: 3,
  };
  return audit.findings
    .filter((f) => f.severity === "fail" || f.severity === "warn")
    .sort((a, b) => priority[a.severity] - priority[b.severity])
    .slice(0, 4)
    .map((f) => f.detail);
}

export function buildQuote(audit: AuditResult): Quote {
  return {
    tiers: TIERS,
    drivers: topDrivers(audit),
  };
}
