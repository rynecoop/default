# 25fifteen — Site Audit Engine + Free Audit Widget

A lightweight website-audit engine and an embeddable lead-capture widget for
**25fifteen Solutions**. A visitor enters their URL, gets an instant grade,
and trades their contact details for a full report — a classic inbound lead
magnet that drops qualified prospects straight into your pipeline.

It's built as **one shared audit core with two front doors**, so the outbound
"prospecting machine" (find → audit → quote → outreach) can reuse the exact
same engine later. This repo ships the **inbound free-widget** front door.

## What it does

1. **Fetches** the target site and runs fast, dependency-free checks
   (HTTPS, mobile viewport, page title, meta description, H1, Open Graph,
   image alt text, analytics/tracking, contactability, content freshness,
   response time, page weight, tech/CMS fingerprint).
2. **Runs Google PageSpeed / Lighthouse** for authoritative performance & SEO
   scores (works keyless; a free key raises the rate limit).
3. **Scores** everything into category scores + an overall A–F grade.
4. **Writes a plain-English report** — Claude turns the raw signals into a
   warm, benefit-focused summary and prioritized fixes (falls back to a solid
   templated report with no API key).
5. **Builds a 3-option quote** (Essential / Growth / Partner) with *your*
   rule-based pricing; AI only personalizes the wording.
6. **Captures the lead**, emails the report, and stores the contact.

## Runs with zero keys

Everything degrades gracefully so you can try it immediately:

| Capability   | With key                        | Without key                              |
|--------------|---------------------------------|------------------------------------------|
| AI report    | Claude writes it                | Clean templated report                   |
| Email        | Sent via Resend                 | Saved to `./data/reports/*.html`         |
| PageSpeed    | Higher rate limit               | Keyless (works, rate-limited)            |
| Leads        | —                               | Appended to `./data/leads.jsonl`         |

## Quick start

```bash
cd site-audit
npm install
cp .env.example .env          # optional — fill in keys when you have them

# Try the engine from the terminal:
npm run audit -- https://example.com

# Run the widget server + demo page:
npm run dev
# open http://localhost:3000/demo.html
```

## Embedding on your Duda site

In the Duda editor, add an **HTML / Embed** element where you want the audit,
then paste:

```html
<div id="site-audit"></div>
<script src="https://YOUR-API-HOST/widget.js"
        data-api="https://YOUR-API-HOST"
        data-target="site-audit"
        data-accent="#2b59ff"></script>
```

- `data-api` — where this server is deployed (e.g. Render, Railway, Fly, a VPS).
- `data-accent` — match your brand color.
- Because you whitelabel Duda for clients, you can drop this same snippet on
  **client sites** too and point `data-api` at the same server.

Set `ALLOWED_ORIGINS` in `.env` to your Duda domain(s) in production so only
your sites can call the API.

## Project layout

```
src/
  config.ts            env + feature flags
  server.ts            /api/preview + /api/audit + static widget
  cli.ts               `npm run audit -- <url>` (also the outbound seed)
  audit/
    checks.ts          HTML/header checks (no browser needed)
    pagespeed.ts       Google PageSpeed / Lighthouse
    index.ts           orchestrator + scoring/grade
    types.ts
  report/
    generate.ts        AI narrative (+ templated fallback)
    quote.ts           your 3-tier packages & pricing  ← edit this
    html.ts            polished, email-safe HTML report
  leads/store.ts       JSONL lead store (swap for a DB later)
  email/send.ts        Resend (or file fallback)
public/
  widget.js            embeddable widget
  demo.html            local demo / preview page
```

## Editing your packages & pricing

Open `src/report/quote.ts` and change the `TIERS` array — names, prices, and
what's included. That's the only place pricing lives.

## Where this goes next (outbound machine)

The engine is intentionally reusable. To build the outbound prospecting side:
find businesses (e.g. Google Places by niche + area) → call `auditSite(url)` →
`generateNarrative()` + `buildQuote()` → deliver with the quote section shown →
queue outreach. `src/cli.ts` is the starting point.

> Cold outreach has rules (CAN-SPAM, domain warm-up, opt-outs). The inbound
> widget here sidesteps that because visitors opt in — build outbound
> deliberately.
