// Email delivery. Uses Resend when RESEND_API_KEY is set; otherwise falls back
// to writing the report to ./data/reports/*.html so nothing is lost and you can
// send it by hand. Swap for SendGrid/Postmark/SES by editing sendEmail only.

import { mkdir, writeFile } from "node:fs/promises";
import { config, features } from "../config.js";

export interface EmailInput {
  to: string;
  subject: string;
  html: string;
  /** internal copy for you + Christopher */
  bcc?: string;
}

export interface EmailResult {
  delivered: boolean;
  via: "resend" | "file";
  detail: string;
}

export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  if (features.email) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${config.resendApiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: config.fromEmail,
          to: [input.to],
          bcc: input.bcc ? [input.bcc] : undefined,
          subject: input.subject,
          html: input.html,
        }),
      });
      if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
      return { delivered: true, via: "resend", detail: `Sent to ${input.to}` };
    } catch (err) {
      console.warn("[email] Resend failed, writing to file:", (err as Error).message);
    }
  }

  // Fallback: persist the report to disk.
  const dir = "data/reports";
  await mkdir(dir, { recursive: true });
  const safe = input.to.replace(/[^a-z0-9]+/gi, "_");
  const path = `${dir}/${safe}_${Date.now()}.html`;
  await writeFile(path, input.html, "utf8");
  return {
    delivered: false,
    via: "file",
    detail: `No email provider configured — report saved to ${path}`,
  };
}
