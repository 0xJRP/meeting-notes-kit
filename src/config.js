// config.js - load .env (no external dotenv dependency) and expose typed config.
//
// We parse .env ourselves with a tiny loader so the kit has one fewer dependency
// to vet. Every value can ALSO come from a real environment variable, which is
// what lets `npm run dryrun` work non-interactively in CI (set the vars, no .env
// file needed).
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(__dirname, "..");

/** Parse a .env file into key/value pairs. Real process.env always wins. */
export function loadEnvFile(envPath = resolve(ROOT, ".env")) {
  if (!existsSync(envPath)) return;
  const text = readFileSync(envPath, "utf8");
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    // Strip matching surrounding quotes.
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    // Real environment variables take precedence over the file (CI-friendly).
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvFile();

function bool(v, dflt = false) {
  if (v === undefined || v === "") return dflt;
  return String(v).toLowerCase() === "true" || v === "1";
}

/** The single source of truth for runtime configuration. */
export const config = {
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || "",
  // Default to the most capable Opus-tier model; overridable for high-volume use.
  model: process.env.ANTHROPIC_MODEL || "claude-opus-4-8",

  business: {
    // Whose name signs the recap email and shows on the summary document.
    name: process.env.BUSINESS_NAME || "Your Name",
    email: process.env.BUSINESS_EMAIL || "",
  },

  // Default recipients for the recap email when the transcript itself does not
  // name attendees with addresses. Comma-separated. The recap is always shown
  // to YOU first; this is just a convenience default.
  recapRecipients: (process.env.RECAP_RECIPIENTS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),

  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT) || 587,
    secure: bool(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || process.env.SMTP_USER || "",
  },

  // Optional outbound task webhook (Slack incoming webhook, Zapier catch hook,
  // an internal endpoint, etc.). When set AND unlocked, the `tasks` command can
  // POST each action item to it. Left blank, the kit just writes a task plan
  // file you can paste anywhere. Either way it is gated like every send path.
  taskWebhookUrl: process.env.TASK_WEBHOOK_URL || "",

  telegram: {
    token: process.env.TELEGRAM_BOT_TOKEN || "",
    allowedChatId: process.env.TELEGRAM_ALLOWED_CHAT_ID || "",
  },

  // Global kill switch. true => every send/write/charge path is a hard no-op.
  // Default true so a fresh checkout, a demo, and CI never email anyone or
  // create a task anywhere.
  dryRun: bool(process.env.DRY_RUN, true),
};

export const OUT_DIR = resolve(ROOT, "out");
