#!/usr/bin/env node
// setup.js - the friendly first-run wizard.
//
// Writes a .env file (Claude API key + your identity + optional email creds +
// optional task webhook) so the kit is ready to run. Designed to be run by a
// non-developer: it explains each step in plain English.
//
// It ALSO reads from environment variables, so it can run non-interactively
// (e.g. in CI: `ANTHROPIC_API_KEY=... npm run setup` writes a .env with no
// prompts). Any value already present in the environment is used as the default
// and, when --non-interactive / no TTY, accepted without asking.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { ROOT } from "./config.js";

const ENV_PATH = resolve(ROOT, ".env");

const nonInteractive = !stdin.isTTY || process.argv.includes("--non-interactive");

async function run() {
  console.log("\n  meeting-notes-kit setup\n");
  console.log("This creates your .env. Nothing is sent anywhere. Your transcripts stay local.\n");

  let rl = null;
  if (!nonInteractive) rl = createInterface({ input: stdin, output: stdout });

  /** Ask a question; fall back to env var / default when non-interactive. */
  async function ask(label, envKey, dflt = "") {
    const envVal = process.env[envKey];
    const fallback = envVal !== undefined && envVal !== "" ? envVal : dflt;
    if (nonInteractive) return fallback;
    const suffix = fallback ? ` [${fallback}]` : "";
    const answer = (await rl.question(`${label}${suffix}: `)).trim();
    return answer || fallback;
  }

  // -- Claude brain --------------------------------------------------------
  console.log("-- Claude (the brain) -------------------------------");
  console.log("Get a key at https://console.anthropic.com/  (looks like sk-ant-...)");
  const apiKey = await ask("Anthropic API key", "ANTHROPIC_API_KEY", "");
  const model = await ask(
    "Model (claude-opus-4-8 default; claude-haiku-4-5 is cheaper/faster)",
    "ANTHROPIC_MODEL",
    "claude-opus-4-8",
  );

  // -- Your identity -------------------------------------------------------
  console.log("\n-- You (signs the recap email, shown on the notes) --");
  const businessName = await ask("Your name", "BUSINESS_NAME", "Your Name");
  const businessEmail = await ask("Your email", "BUSINESS_EMAIL", "");
  const recapRecipients = await ask(
    "Default recap recipients (comma-separated; used if attendee emails aren't in the transcript)",
    "RECAP_RECIPIENTS",
    "",
  );

  // -- Email (optional) ----------------------------------------------------
  console.log("\n-- Email (optional - only needed to actually send) --");
  console.log("Skip these to stay draft-only. SMTP works with Gmail app passwords, Fastmail, etc.");
  const smtpHost = await ask("SMTP host (blank to skip)", "SMTP_HOST", "");
  const smtpPort = await ask("SMTP port", "SMTP_PORT", "587");
  const smtpSecure = await ask("SMTP secure (true/false)", "SMTP_SECURE", "false");
  const smtpUser = await ask("SMTP username", "SMTP_USER", businessEmail);
  const smtpPass = await ask("SMTP password / app password", "SMTP_PASS", "");
  const smtpFrom = await ask("From: address", "SMTP_FROM", smtpUser);

  // -- Task destination (optional) -----------------------------------------
  console.log("\n-- Task destination (optional) ----------------------");
  console.log("A Slack incoming webhook, a Zapier/Make catch hook, or any JSON endpoint.");
  console.log("Leave blank to just write a task-plan file you can paste anywhere.");
  const taskWebhook = await ask("Task webhook URL (blank to skip)", "TASK_WEBHOOK_URL", "");

  // -- Telegram (optional) -------------------------------------------------
  console.log("\n-- Telegram phone channel (optional) ----------------");
  console.log("Reuse the bot from Lesson 2: message @BotFather -> /newbot -> paste the token.");
  const tgToken = await ask("Telegram bot token (blank to skip)", "TELEGRAM_BOT_TOKEN", "");
  const tgChat = await ask("Restrict to your Telegram user id (blank = anyone)", "TELEGRAM_ALLOWED_CHAT_ID", "");

  // -- Safety switch -------------------------------------------------------
  // Keep DRY_RUN=true by default. Only an explicit env flag flips it here.
  const dryRun = process.env.DRY_RUN !== undefined ? process.env.DRY_RUN : "true";

  if (rl) await rl.close();

  const env = [
    "# Written by `npm run setup`. Secrets - do NOT commit this file (.gitignored).",
    "",
    `ANTHROPIC_API_KEY=${apiKey}`,
    `ANTHROPIC_MODEL=${model}`,
    "",
    `BUSINESS_NAME=${businessName}`,
    `BUSINESS_EMAIL=${businessEmail}`,
    `RECAP_RECIPIENTS=${recapRecipients}`,
    "",
    `SMTP_HOST=${smtpHost}`,
    `SMTP_PORT=${smtpPort}`,
    `SMTP_SECURE=${smtpSecure}`,
    `SMTP_USER=${smtpUser}`,
    `SMTP_PASS=${smtpPass}`,
    `SMTP_FROM=${smtpFrom}`,
    "",
    `TASK_WEBHOOK_URL=${taskWebhook}`,
    "",
    `TELEGRAM_BOT_TOKEN=${tgToken}`,
    `TELEGRAM_ALLOWED_CHAT_ID=${tgChat}`,
    "",
    "# Global kill switch. true => nothing can ever be emailed or created (safe default).",
    `DRY_RUN=${dryRun}`,
    "",
  ].join("\n");

  writeFileSync(ENV_PATH, env, "utf8");

  console.log(`\nWrote ${rel(ENV_PATH)}`);
  console.log("\nNext:");
  console.log("  1. Run:  npm run dryrun     (summarizes the sample transcript; sends/creates nothing)");
  console.log("  2. Try your own:  npm run notes -- data/your-transcript.txt");
  console.log("  3. When ready:  npm run email -- <file>   /   npm run tasks -- <file>");
  if (!apiKey) {
    console.log("\nNote: no API key set - `npm run dryrun` will need ANTHROPIC_API_KEY to call Claude.");
  }
  console.log("\nDRY_RUN is on by default. The kit will never email anyone or create a task until you turn it off.\n");
}

function rel(p) {
  return p.replace(ROOT + "/", "");
}

run().catch((err) => {
  console.error(`\nsetup failed: ${err.message}`);
  process.exitCode = 1;
});
