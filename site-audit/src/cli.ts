// Run an audit from the terminal:  npm run audit -- https://example.com
// Prints the grade + findings and writes the full HTML report to ./data/reports.
// This is also the seed of the outbound "prospecting machine" — the same core.

import { mkdir, writeFile } from "node:fs/promises";
import { auditSite } from "./audit/index.js";
import { generateNarrative } from "./report/generate.js";
import { buildQuote } from "./report/quote.js";
import { renderReportHtml } from "./report/html.js";

async function main() {
  const url = process.argv[2];
  if (!url) {
    console.error("Usage: npm run audit -- <url>");
    process.exit(1);
  }

  console.log(`\nAuditing ${url} ...\n`);
  const audit = await auditSite(url);
  if (audit.error) {
    console.error("Error:", audit.error);
    process.exit(1);
  }

  console.log(`Grade: ${audit.grade}  (${audit.overallScore}/100)`);
  if (audit.tech.cms) console.log(`Platform: ${audit.tech.cms}`);
  console.log("\nFindings:");
  for (const f of audit.findings) {
    const mark = { good: "✓", warn: "!", fail: "✗", info: "·" }[f.severity];
    console.log(`  ${mark} [${f.category}] ${f.label} — ${f.detail}`);
  }

  const narrative = await generateNarrative(audit);
  const quote = buildQuote(audit);
  console.log(`\nSummary (${narrative.generatedBy}):\n  ${narrative.summary}`);

  const html = renderReportHtml({ audit, narrative, quote, includeQuote: true });
  await mkdir("data/reports", { recursive: true });
  const host = audit.finalUrl.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "_");
  const path = `data/reports/${host}.html`;
  await writeFile(path, html, "utf8");
  console.log(`\nFull HTML report written to ${path}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
