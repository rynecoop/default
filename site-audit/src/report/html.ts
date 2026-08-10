// Renders a polished, self-contained HTML report from the audit + narrative +
// quote. Inline styles only, so it survives email clients and iframe embeds.

import { config } from "../config.js";
import type { AuditResult, Finding } from "../audit/types.js";
import type { Narrative } from "./generate.js";
import type { Quote } from "./quote.js";

const COLORS = {
  good: "#1a9e5c",
  warn: "#d98a00",
  fail: "#d13438",
  info: "#6b7280",
  ink: "#1f2430",
  muted: "#5b6472",
  line: "#e6e8ec",
  brand: "#2b59ff",
  bg: "#f6f7f9",
};

const SEV_LABEL: Record<Finding["severity"], string> = {
  good: "Looking good",
  warn: "Needs attention",
  fail: "Costing you customers",
  info: "FYI",
};

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string)
  );
}

function gradeColor(grade: string): string {
  if (grade === "A" || grade === "B") return COLORS.good;
  if (grade === "C") return COLORS.warn;
  return COLORS.fail;
}

function scoreBar(label: string, score: number): string {
  const color = score >= 80 ? COLORS.good : score >= 60 ? COLORS.warn : COLORS.fail;
  return `
    <div style="margin:10px 0;">
      <div style="display:flex;justify-content:space-between;font-size:13px;color:${COLORS.muted};margin-bottom:4px;">
        <span style="text-transform:capitalize;">${esc(label)}</span><span>${score}/100</span>
      </div>
      <div style="background:${COLORS.line};border-radius:6px;height:8px;overflow:hidden;">
        <div style="background:${color};height:8px;width:${Math.max(3, score)}%;"></div>
      </div>
    </div>`;
}

function recCard(title: string, why: string, severity: Finding["severity"]): string {
  const color = COLORS[severity];
  return `
    <div style="border:1px solid ${COLORS.line};border-left:4px solid ${color};border-radius:8px;padding:14px 16px;margin:10px 0;background:#fff;">
      <div style="font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:${color};">${SEV_LABEL[severity]}</div>
      <div style="font-size:16px;font-weight:600;color:${COLORS.ink};margin:3px 0;">${esc(title)}</div>
      <div style="font-size:14px;color:${COLORS.muted};line-height:1.5;">${esc(why)}</div>
    </div>`;
}

function quoteCard(tier: Quote["tiers"][number], featured: boolean): string {
  const border = featured ? COLORS.brand : COLORS.line;
  return `
    <div style="border:${featured ? "2px" : "1px"} solid ${border};border-radius:12px;padding:18px;background:#fff;flex:1;min-width:210px;">
      ${featured ? `<div style="display:inline-block;background:${COLORS.brand};color:#fff;font-size:11px;font-weight:700;padding:2px 8px;border-radius:20px;margin-bottom:8px;">MOST POPULAR</div>` : ""}
      <div style="font-size:17px;font-weight:700;color:${COLORS.ink};">${esc(tier.name)}</div>
      <div style="font-size:22px;font-weight:800;color:${COLORS.brand};margin:6px 0;">${esc(tier.priceLabel)}</div>
      <div style="font-size:13px;color:${COLORS.muted};margin-bottom:10px;">${esc(tier.bestFor)}</div>
      <ul style="margin:0;padding-left:18px;color:${COLORS.ink};font-size:13px;line-height:1.7;">
        ${tier.includes.map((i) => `<li>${esc(i)}</li>`).join("")}
      </ul>
    </div>`;
}

export interface RenderInput {
  audit: AuditResult;
  narrative: Narrative;
  quote: Quote;
  recipientName?: string;
  /** include the quote section (outbound) or hide it (free inbound teaser) */
  includeQuote?: boolean;
}

export function renderReportHtml(input: RenderInput): string {
  const { audit, narrative, quote, recipientName, includeQuote = true } = input;
  const g = audit.grade;

  const psSection = audit.pagespeed.available
    ? `<div style="font-size:13px;color:${COLORS.muted};margin-top:8px;">
         Google PageSpeed (mobile): performance <b>${audit.pagespeed.performance ?? "–"}</b>,
         SEO <b>${audit.pagespeed.seo ?? "–"}</b>${audit.pagespeed.lcp ? `, largest paint ${esc(audit.pagespeed.lcp)}` : ""}.
       </div>`
    : "";

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:${COLORS.bg};font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${COLORS.ink};">
<div style="max-width:680px;margin:0 auto;padding:24px 16px;">

  <div style="text-align:center;padding:8px 0 20px;">
    <div style="font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${COLORS.brand};">${esc(config.companyName)}</div>
    <div style="font-size:22px;font-weight:800;margin-top:4px;">Website Audit Report</div>
    <div style="font-size:14px;color:${COLORS.muted};">${esc(audit.finalUrl)}</div>
  </div>

  <div style="background:#fff;border:1px solid ${COLORS.line};border-radius:14px;padding:22px;text-align:center;">
    ${recipientName ? `<div style="font-size:15px;color:${COLORS.muted};margin-bottom:10px;">Hi ${esc(recipientName)}, here's how your site is doing:</div>` : ""}
    <div style="display:inline-flex;align-items:center;justify-content:center;width:96px;height:96px;border-radius:50%;background:${gradeColor(g)}1a;border:3px solid ${gradeColor(g)};">
      <span style="font-size:44px;font-weight:800;color:${gradeColor(g)};">${esc(g)}</span>
    </div>
    <div style="font-size:15px;color:${COLORS.muted};margin-top:10px;">Overall score: <b style="color:${COLORS.ink};">${audit.overallScore}/100</b></div>
    ${psSection}
  </div>

  <div style="background:#fff;border:1px solid ${COLORS.line};border-radius:14px;padding:20px;margin-top:16px;">
    <div style="font-size:15px;line-height:1.6;">${esc(narrative.summary)}</div>
    <div style="margin-top:16px;">
      ${audit.categoryScores.map((c) => scoreBar(c.category, c.score)).join("")}
    </div>
  </div>

  <div style="margin-top:20px;">
    <div style="font-size:18px;font-weight:700;margin-bottom:4px;">What we'd fix first</div>
    ${narrative.recommendations.map((r) => recCard(r.title, r.why, r.severity)).join("")}
  </div>

  ${
    includeQuote
      ? `<div style="margin-top:24px;">
    <div style="font-size:18px;font-weight:700;">How ${esc(config.companyName)} can help</div>
    <div style="font-size:14px;color:${COLORS.muted};margin:4px 0 14px;">Three ways to work together — pick the one that fits.</div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      ${quote.tiers.map((t, i) => quoteCard(t, i === 1)).join("")}
    </div>
  </div>`
      : ""
  }

  <div style="text-align:center;margin-top:28px;padding-top:18px;border-top:1px solid ${COLORS.line};color:${COLORS.muted};font-size:13px;">
    Prepared by ${esc(config.companyName)} · <a href="${esc(config.companyWebsite)}" style="color:${COLORS.brand};">${esc(config.companyWebsite.replace(/^https?:\/\//, ""))}</a>
    <div style="margin-top:6px;font-size:11px;">Audit generated ${esc(new Date(audit.fetchedAt).toUTCString())} · scores are automated estimates and a starting point for conversation.</div>
  </div>

</div></body></html>`;
}
