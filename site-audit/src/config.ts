// Central configuration, read once from the environment.
// Everything has a safe default so the app boots with zero setup.

function env(name: string, fallback = ""): string {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

export const config = {
  port: Number(env("PORT", "3000")),
  allowedOrigins: env("ALLOWED_ORIGINS", "*")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),

  pagespeedApiKey: env("PAGESPEED_API_KEY"),

  anthropicApiKey: env("ANTHROPIC_API_KEY"),
  anthropicModel: env("ANTHROPIC_MODEL", "claude-sonnet-5"),

  resendApiKey: env("RESEND_API_KEY"),
  fromEmail: env("FROM_EMAIL", "audits@25fifteensolutions.com"),
  notifyEmail: env("NOTIFY_EMAIL"),

  companyName: env("COMPANY_NAME", "25fifteen Solutions"),
  companyWebsite: env("COMPANY_WEBSITE", "https://25fifteensolutions.com"),
} as const;

export const features = {
  ai: Boolean(config.anthropicApiKey),
  email: Boolean(config.resendApiKey),
  pagespeedKey: Boolean(config.pagespeedApiKey),
};
