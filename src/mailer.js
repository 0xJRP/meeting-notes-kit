// mailer.js - the ONLY path that emails the recap. Heavily gated.
//
// Two locks must both be open before a single byte is emailed:
//   1. config.dryRun must be false (the global kill switch, default true), AND
//   2. the caller must pass an explicit `confirmed: true` (a human said yes).
// In dry-run, sendRecapEmail returns a "planned" result describing exactly what
// WOULD be sent, and touches no network. This is the confirm-before-send model.
import nodemailer from "nodemailer";
import { basename } from "node:path";
import { readFileSync } from "node:fs";
import { config } from "./config.js";
import { recapEmailBody } from "./render.js";

/** Pick the recipient list: attendee emails from the notes, else the configured default. */
function resolveRecipients(n) {
  const fromAttendees = (n.action_items || [])
    .map((a) => a.owner_email)
    .filter(Boolean);
  // Attendees array may be names only; we only have addresses from action items
  // and the configured default. Dedupe.
  const all = [...new Set([...fromAttendees, ...config.recapRecipients])];
  return all;
}

/**
 * Build (but do not send) the recap email plan.
 * @returns {{to:string, from:string, subject:string, attachment:string}}
 */
export function planRecap(n, htmlPath) {
  const to = resolveRecipients(n);
  return {
    to: to.length ? to.join(", ") : "(no recipients - set RECAP_RECIPIENTS or add attendee emails)",
    from: config.smtp.from || config.business.email || "(SMTP not configured)",
    subject: `Recap & action items: ${n.title}`,
    attachment: basename(htmlPath),
  };
}

/**
 * Send the approved recap email to attendees. Returns a structured result.
 * @param {object} n structured notes
 * @param {string} htmlPath path to the rendered HTML document (attached)
 * @param {object} opts
 * @param {boolean} opts.confirmed  must be explicitly true - a human approved
 */
export async function sendRecapEmail(n, htmlPath, opts = {}) {
  const plan = planRecap(n, htmlPath);

  // Lock 1: global kill switch.
  if (config.dryRun) {
    return { sent: false, reason: "dry-run", plan };
  }
  // Lock 2: explicit human confirmation.
  if (opts.confirmed !== true) {
    return { sent: false, reason: "not-confirmed", plan };
  }
  // Preconditions for a real send.
  if (!config.smtp.host || !config.smtp.user) {
    return { sent: false, reason: "smtp-not-configured", plan };
  }
  const recipients = resolveRecipients(n);
  if (!recipients.length) {
    return { sent: false, reason: "no-recipients", plan };
  }

  const transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  });

  const html = readFileSync(htmlPath, "utf8");
  const info = await transport.sendMail({
    from: plan.from,
    to: recipients.join(", "),
    subject: plan.subject,
    text: recapEmailBody(n),
    html,
    attachments: [{ filename: plan.attachment, content: html, contentType: "text/html" }],
  });

  return { sent: true, messageId: info.messageId, plan };
}
