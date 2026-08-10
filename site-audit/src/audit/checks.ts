// Lightweight, dependency-free checks derived from the page's HTML + headers.
// Deliberately regex/string based (no headless browser needed) so this is fast
// and cheap enough to run on every widget submission.

import type { Finding, AuditCategory } from "./types.js";

export interface PageFetch {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  html: string;
  headers: Headers;
  responseMs: number;
  redirectedToHttps: boolean;
}

const UA =
  "Mozilla/5.0 (compatible; 25fifteen-SiteAudit/0.1; +https://25fifteensolutions.com)";

export function normalizeUrl(input: string): string {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  return url;
}

export async function fetchPage(rawUrl: string): Promise<PageFetch> {
  const url = normalizeUrl(rawUrl);
  const started = Date.now();

  // First try https; note whether an http input got upgraded.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": UA, accept: "text/html,*/*" },
    });
    const html = await res.text();
    const responseMs = Date.now() - started;
    return {
      requestedUrl: url,
      finalUrl: res.url || url,
      status: res.status,
      html,
      headers: res.headers,
      responseMs,
      redirectedToHttps:
        url.startsWith("http://") && res.url.startsWith("https://"),
    };
  } finally {
    clearTimeout(timeout);
  }
}

function has(re: RegExp, s: string): boolean {
  return re.test(s);
}

function firstMatch(re: RegExp, s: string): string | undefined {
  const m = s.match(re);
  return m?.[1]?.trim();
}

/** Detect common analytics / tracking so we can flag "flying blind". */
function detectAnalytics(html: string): string[] {
  const found: string[] = [];
  const map: Record<string, RegExp> = {
    "Google Analytics (GA4)": /gtag\(|googletagmanager\.com\/gtag|G-[A-Z0-9]{6,}/,
    "Google Tag Manager": /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]+/,
    "Meta Pixel": /connect\.facebook\.net\/.*fbevents\.js|fbq\(/,
    Plausible: /plausible\.io\/js/,
    Fathom: /cdn\.usefathom\.com/,
    "Microsoft Clarity": /clarity\.ms\/tag/,
  };
  for (const [name, re] of Object.entries(map)) if (re.test(html)) found.push(name);
  return found;
}

/** Rough tech fingerprint from generator meta + common markers. */
export function detectTech(html: string, headers: Headers): Record<string, string> {
  const tech: Record<string, string> = {};
  const generator = firstMatch(
    /<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i,
    html
  );
  if (generator) tech.generator = generator;
  if (/wp-content|wp-includes/.test(html)) tech.cms = "WordPress";
  else if (/cdn\.shopify\.com|Shopify\./.test(html)) tech.cms = "Shopify";
  else if (/static\.parastorage\.com|wix\.com/.test(html)) tech.cms = "Wix";
  else if (/squarespace/i.test(html)) tech.cms = "Squarespace";
  else if (/dudaone|d\.dudaone|irp\.cdn-website\.com/.test(html)) tech.cms = "Duda";
  const server = headers.get("server");
  if (server) tech.server = server;
  return tech;
}

/**
 * Run all HTML/header checks and return findings. Pure and synchronous
 * once we have the fetched page.
 */
export function runChecks(page: PageFetch): Finding[] {
  const { html, headers, finalUrl, responseMs, redirectedToHttps } = page;
  const findings: Finding[] = [];
  const add = (
    id: string,
    label: string,
    severity: Finding["severity"],
    category: AuditCategory,
    detail: string
  ) => findings.push({ id, label, severity, category, detail });

  // ── Security ────────────────────────────────────────────────
  const isHttps = finalUrl.startsWith("https://");
  add(
    "https",
    "Secure connection (HTTPS)",
    isHttps ? "good" : "fail",
    "security",
    isHttps
      ? redirectedToHttps
        ? "The site loads over HTTPS and upgrades insecure requests."
        : "The site is served securely over HTTPS."
      : "The site is NOT served over HTTPS. Visitors see a 'Not secure' warning and Google penalizes it."
  );

  const hsts = headers.get("strict-transport-security");
  add(
    "hsts",
    "HSTS security header",
    hsts ? "good" : "info",
    "security",
    hsts
      ? "HSTS is enabled, enforcing secure connections."
      : "No HSTS header — a minor hardening opportunity."
  );

  // ── Performance ─────────────────────────────────────────────
  add(
    "ttfb",
    "Server response time",
    responseMs < 800 ? "good" : responseMs < 2000 ? "warn" : "fail",
    "performance",
    `Initial response took ~${responseMs} ms.` +
      (responseMs >= 800 ? " Slow responses lose visitors before the page even paints." : "")
  );

  const pageBytes = Buffer.byteLength(html, "utf8");
  add(
    "html_weight",
    "HTML document size",
    pageBytes < 150_000 ? "good" : pageBytes < 400_000 ? "warn" : "fail",
    "performance",
    `The HTML document is ~${Math.round(pageBytes / 1024)} KB.` +
      (pageBytes >= 150_000 ? " Large documents slow down first paint, especially on phones." : "")
  );

  // ── Mobile ──────────────────────────────────────────────────
  const viewport = has(/<meta[^>]+name=["']viewport["']/i, html);
  add(
    "viewport",
    "Mobile viewport tag",
    viewport ? "good" : "fail",
    "mobile",
    viewport
      ? "A responsive viewport tag is present."
      : "No mobile viewport tag — the site likely renders zoomed-out and unusable on phones, where most local traffic is."
  );

  // ── SEO ─────────────────────────────────────────────────────
  const title = firstMatch(/<title[^>]*>([^<]*)<\/title>/i, html);
  add(
    "title",
    "Page title",
    title && title.length >= 10 && title.length <= 65 ? "good" : title ? "warn" : "fail",
    "seo",
    title
      ? `Title: "${title.slice(0, 80)}" (${title.length} chars).` +
          (title.length > 65 ? " Longer than ideal — gets truncated in search results." : "")
      : "No <title> tag — this is the single most important on-page SEO element."
  );

  const desc = firstMatch(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
    html
  );
  add(
    "meta_description",
    "Meta description",
    desc && desc.length >= 50 ? "good" : desc ? "warn" : "fail",
    "seo",
    desc
      ? `Description present (${desc.length} chars).`
      : "No meta description — Google will scrape random text for your search snippet, hurting click-through."
  );

  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  add(
    "h1",
    "Primary heading (H1)",
    h1Count === 1 ? "good" : h1Count === 0 ? "fail" : "warn",
    "seo",
    h1Count === 1
      ? "Exactly one H1 heading, as recommended."
      : h1Count === 0
      ? "No H1 heading found — search engines can't tell what the page is about."
      : `${h1Count} H1 headings found — should typically be one.`
  );

  const ogTitle = has(/<meta[^>]+property=["']og:/i, html);
  add(
    "open_graph",
    "Social sharing tags (Open Graph)",
    ogTitle ? "good" : "warn",
    "seo",
    ogTitle
      ? "Open Graph tags present — links preview nicely when shared."
      : "No Open Graph tags — shared links (Facebook, LinkedIn, texts) show no image or preview."
  );

  // ── Content / trust ─────────────────────────────────────────
  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  const imgWithAlt = imgTags.filter((t) => /\balt\s*=/.test(t)).length;
  const altRatio = imgTags.length ? imgWithAlt / imgTags.length : 1;
  add(
    "img_alt",
    "Image alt text (accessibility + SEO)",
    altRatio >= 0.9 ? "good" : altRatio >= 0.5 ? "warn" : "fail",
    "content",
    imgTags.length === 0
      ? "No images detected on the homepage."
      : `${imgWithAlt}/${imgTags.length} images have alt text. Missing alt text hurts accessibility and image SEO.`
  );

  const analytics = detectAnalytics(html);
  add(
    "analytics",
    "Analytics / tracking installed",
    analytics.length ? "good" : "warn",
    "content",
    analytics.length
      ? `Detected: ${analytics.join(", ")}.`
      : "No analytics detected — the business is flying blind on where traffic and leads come from."
  );

  const hasPhone = has(/tel:\+?[\d\s().-]{7,}/i, html) || has(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/, html);
  const hasEmail = has(/mailto:/i, html);
  const hasContactCue = has(/contact|get\s+a\s+quote|book\s+now|schedule/i, html);
  const contactSignals = [hasPhone, hasEmail, hasContactCue].filter(Boolean).length;
  add(
    "contactability",
    "Easy to contact / clear call-to-action",
    contactSignals >= 2 ? "good" : contactSignals === 1 ? "warn" : "fail",
    "trust",
    contactSignals >= 2
      ? "Clear contact paths / calls-to-action are present."
      : "Weak or missing calls-to-action — visitors who are ready to buy can't easily reach the business."
  );

  // Staleness signal: look for an old copyright year.
  const years = (html.match(/(?:©|&copy;|copyright)\s*\D{0,6}(20\d{2})/gi) || [])
    .map((m) => Number((m.match(/(20\d{2})/) || [])[1]))
    .filter((n) => n >= 2000 && n <= 2100);
  if (years.length) {
    const newest = Math.max(...years);
    const currentYear = new Date().getUTCFullYear();
    const stale = currentYear - newest >= 2;
    add(
      "freshness",
      "Content freshness",
      stale ? "warn" : "good",
      "trust",
      stale
        ? `Footer copyright shows ${newest} — a dated site signals "out of business?" to visitors.`
        : `Footer copyright is current (${newest}).`
    );
  }

  return findings;
}
