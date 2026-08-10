// HTTP API for the free audit widget.
//
// Two endpoints power the two-step conversion flow:
//   POST /api/preview  { url }                 -> grade + summary teaser (no contact)
//   POST /api/audit    { url, name, email... } -> full report, saves lead, emails it
//
// Static widget assets are served from /public.

import express from "express";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { config } from "./config.js";
import { auditSite } from "./audit/index.js";
import { generateNarrative } from "./report/generate.js";
import { buildQuote } from "./report/quote.js";
import { renderReportHtml } from "./report/html.js";
import { saveLead, newId } from "./leads/store.js";
import { sendEmail } from "./email/send.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "256kb" }));

// ── CORS: allow your Duda site origin(s) to call the widget API ──
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowAll = config.allowedOrigins.includes("*");
  if (origin && (allowAll || config.allowedOrigins.includes(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  } else if (allowAll) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    features: {
      ai: Boolean(config.anthropicApiKey),
      email: Boolean(config.resendApiKey),
      pagespeedKey: Boolean(config.pagespeedApiKey),
    },
  });
});

function validUrl(u: unknown): u is string {
  return typeof u === "string" && u.trim().length > 3 && u.length < 2048;
}

function validEmail(e: unknown): e is string {
  return typeof e === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
}

// Step 1 — teaser. Runs the audit, returns the score/summary but not the
// full report or quote. This is the hook that motivates the contact capture.
app.post("/api/preview", async (req, res) => {
  const { url } = req.body ?? {};
  if (!validUrl(url)) return res.status(400).json({ error: "Please enter a valid website address." });
  try {
    const audit = await auditSite(url);
    if (audit.error) return res.status(422).json({ error: audit.error });
    const narrative = await generateNarrative(audit);
    res.json({
      finalUrl: audit.finalUrl,
      grade: audit.grade,
      overallScore: audit.overallScore,
      categoryScores: audit.categoryScores,
      summary: narrative.summary,
      issueCount: audit.findings.filter((f) => f.severity === "fail" || f.severity === "warn").length,
    });
  } catch (err) {
    console.error("[preview] error:", err);
    res.status(500).json({ error: "Something went wrong running the audit. Please try again." });
  }
});

// Step 2 — capture contact, deliver full report + quote, store the lead.
app.post("/api/audit", async (req, res) => {
  const { url, name, email, phone, company, consent } = req.body ?? {};
  if (!validUrl(url)) return res.status(400).json({ error: "Please enter a valid website address." });
  if (!validEmail(email)) return res.status(400).json({ error: "Please enter a valid email address." });

  try {
    const audit = await auditSite(url);
    if (audit.error) return res.status(422).json({ error: audit.error });

    const [narrative] = await Promise.all([generateNarrative(audit)]);
    const quote = buildQuote(audit);

    // Full report for the visitor (quote hidden — this is the free lead magnet;
    // the soft "how we can help" tiers are shown, but framed as help not a bill).
    const reportHtml = renderReportHtml({
      audit,
      narrative,
      quote,
      recipientName: typeof name === "string" ? name.split(" ")[0] : undefined,
      includeQuote: true,
    });

    const lead = {
      id: newId(email),
      createdAt: new Date().toISOString(),
      name: typeof name === "string" ? name : undefined,
      email,
      phone: typeof phone === "string" ? phone : undefined,
      company: typeof company === "string" ? company : undefined,
      auditedUrl: audit.finalUrl,
      grade: audit.grade,
      overallScore: audit.overallScore,
      source: "widget" as const,
      consent: Boolean(consent),
    };
    await saveLead(lead);

    const emailResult = await sendEmail({
      to: email,
      subject: `Your website audit for ${audit.finalUrl} — grade ${audit.grade}`,
      html: reportHtml,
      bcc: config.notifyEmail || undefined,
    });

    res.json({
      ok: true,
      grade: audit.grade,
      overallScore: audit.overallScore,
      emailDelivered: emailResult.delivered,
      emailDetail: emailResult.detail,
      reportHtml, // returned so the widget can show it inline immediately
    });
  } catch (err) {
    console.error("[audit] error:", err);
    res.status(500).json({ error: "Something went wrong running the audit. Please try again." });
  }
});

app.use(express.static(join(__dirname, "..", "public")));

app.listen(config.port, () => {
  console.log(`\n  25fifteen Site Audit running on http://localhost:${config.port}`);
  console.log(`  Demo page:  http://localhost:${config.port}/demo.html`);
  console.log(`  AI report:  ${config.anthropicApiKey ? "ON (Claude)" : "OFF (templated fallback)"}`);
  console.log(`  Email:      ${config.resendApiKey ? "ON (Resend)" : "OFF (saves to ./data/reports)"}`);
  console.log(`  PageSpeed:  ${config.pagespeedApiKey ? "keyed" : "keyless (rate-limited)"}\n`);
});
