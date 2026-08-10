// Turns raw audit signals into a client-ready narrative:
//   - a plain-English executive summary
//   - prioritized, benefit-framed recommendations
//
// If ANTHROPIC_API_KEY is set, Claude writes it (warm, non-jargony, sales-aware).
// If not, a solid templated version is generated from the same findings so the
// product is fully functional with zero keys.

import { config, features } from "../config.js";
import type { AuditResult, Finding } from "../audit/types.js";

export interface Narrative {
  summary: string;
  recommendations: { title: string; why: string; severity: Finding["severity"] }[];
  generatedBy: "ai" | "template";
}

function orderedFindings(audit: AuditResult): Finding[] {
  const rank: Record<Finding["severity"], number> = {
    fail: 0,
    warn: 1,
    good: 2,
    info: 3,
  };
  return [...audit.findings].sort((a, b) => rank[a.severity] - rank[b.severity]);
}

// ─── Templated fallback (no API key needed) ────────────────────────────
function templateNarrative(audit: AuditResult): Narrative {
  const issues = orderedFindings(audit).filter(
    (f) => f.severity === "fail" || f.severity === "warn"
  );
  const grade = audit.grade;
  const summary =
    issues.length === 0
      ? `Good news — ${audit.finalUrl} is in solid shape (grade ${grade}). There are still a few opportunities to convert more of your visitors into customers.`
      : `${audit.finalUrl} scored a ${grade}. We found ${issues.length} ` +
        `issue${issues.length === 1 ? "" : "s"} that are likely costing you ` +
        `visitors and leads — the good news is they're all fixable.`;

  return {
    summary,
    recommendations: issues.slice(0, 6).map((f) => ({
      title: f.label,
      why: f.detail,
      severity: f.severity,
    })),
    generatedBy: "template",
  };
}

// ─── Claude-powered version ────────────────────────────────────────────
async function aiNarrative(audit: AuditResult): Promise<Narrative> {
  const findingsText = orderedFindings(audit)
    .map((f) => `- [${f.severity.toUpperCase()}] ${f.label}: ${f.detail}`)
    .join("\n");

  const ps = audit.pagespeed.available
    ? `PageSpeed (mobile): performance ${audit.pagespeed.performance ?? "?"}, ` +
      `SEO ${audit.pagespeed.seo ?? "?"}, LCP ${audit.pagespeed.lcp ?? "?"}, ` +
      `CLS ${audit.pagespeed.cls ?? "?"}.`
    : "PageSpeed data unavailable.";

  const prompt = `You are a friendly web consultant at ${config.companyName} writing a free website audit for a small-business owner who is NOT technical. Be warm, concrete, and benefit-focused (more customers, more calls, more trust) — never jargony or condescending. No fluff, no fake urgency.

Website audited: ${audit.finalUrl}
Overall grade: ${audit.grade} (${audit.overallScore}/100)
${ps}

Findings:
${findingsText}

Return ONLY valid JSON (no markdown, no code fences) with this exact shape:
{
  "summary": "2-3 sentence plain-English summary of where the site stands and the opportunity",
  "recommendations": [
    { "title": "short fix name", "why": "1-2 sentences on why it matters to THEIR customers/revenue", "severity": "fail|warn|good" }
  ]
}
Include the 5-6 highest-impact recommendations, most important first.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": config.anthropicApiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: config.anthropicModel,
      max_tokens: 1200,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!res.ok) throw new Error(`Anthropic API ${res.status}`);
  const data: any = await res.json();
  const text: string = data?.content?.[0]?.text ?? "";
  const jsonStart = text.indexOf("{");
  const jsonEnd = text.lastIndexOf("}");
  const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1));

  return {
    summary: String(parsed.summary ?? ""),
    recommendations: Array.isArray(parsed.recommendations)
      ? parsed.recommendations.slice(0, 6).map((r: any) => ({
          title: String(r.title ?? ""),
          why: String(r.why ?? ""),
          severity: (["fail", "warn", "good"].includes(r.severity)
            ? r.severity
            : "warn") as Finding["severity"],
        }))
      : [],
    generatedBy: "ai",
  };
}

export async function generateNarrative(audit: AuditResult): Promise<Narrative> {
  if (!features.ai) return templateNarrative(audit);
  try {
    return await aiNarrative(audit);
  } catch (err) {
    // Never let an AI hiccup break the audit — fall back cleanly.
    console.warn("[report] AI generation failed, using template:", (err as Error).message);
    return templateNarrative(audit);
  }
}
