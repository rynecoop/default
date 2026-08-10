// Shared types for the audit engine. These are the "raw signals" that both
// front doors (free widget + outbound machine) feed into the report generator.

export type Severity = "good" | "warn" | "fail" | "info";

export interface Finding {
  /** stable machine key, e.g. "https", "viewport", "meta_description" */
  id: string;
  /** short human label, e.g. "HTTPS / secure connection" */
  label: string;
  severity: Severity;
  /** one-line plain-English explanation of what we found */
  detail: string;
  /** which bucket this belongs to */
  category: AuditCategory;
}

export type AuditCategory =
  | "performance"
  | "seo"
  | "mobile"
  | "security"
  | "trust"
  | "content";

export interface CategoryScore {
  category: AuditCategory;
  /** 0–100 */
  score: number;
}

export interface PageSpeedSummary {
  available: boolean;
  /** 0–100 Lighthouse scores (mobile strategy) */
  performance?: number;
  seo?: number;
  accessibility?: number;
  bestPractices?: number;
  /** Core Web Vitals, human-readable */
  lcp?: string;
  cls?: string;
  tbt?: string;
}

export interface AuditResult {
  url: string;
  finalUrl: string;
  fetchedAt: string;
  /** overall 0–100 and letter grade derived from findings + pagespeed */
  overallScore: number;
  grade: string;
  categoryScores: CategoryScore[];
  findings: Finding[];
  pagespeed: PageSpeedSummary;
  /** rough tech hints, e.g. { generator: "WordPress" } */
  tech: Record<string, string>;
  /** ms to first byte-ish (fetch duration) */
  responseMs?: number;
  error?: string;
}
