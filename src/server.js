#!/usr/bin/env node
// server.js - the inbound phone channel (Telegram).
//
// Paste a meeting transcript to the bot and it replies with a drafted summary,
// the decisions, and the action items with owners and dates. It NEVER emails
// attendees or creates a task on its own - the Telegram reply is your private
// draft, and sending the recap or creating tasks is a deliberate, separate step
// (the CLI's `email` / `tasks` commands, with DRY_RUN off). This mirrors the
// secretary kit's Telegram step (Lesson 2) so it feels familiar.
//
// Uses Telegram's long-polling HTTP API via fetch - no extra dependency.
import { config } from "./config.js";
import { runPipeline } from "./pipeline.js";

const API = (method) => `https://api.telegram.org/bot${config.telegram.token}/${method}`;

async function tg(method, body) {
  const res = await fetch(API(method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram ${method} failed: ${json.description}`);
  return json.result;
}

function allowed(chatId) {
  if (!config.telegram.allowedChatId) return true;
  return String(chatId) === String(config.telegram.allowedChatId);
}

async function handleMessage(msg) {
  const chatId = msg.chat.id;
  const text = (msg.text || "").trim();
  if (!text) return;

  if (!allowed(chatId)) {
    await tg("sendMessage", { chat_id: chatId, text: "This bot is private." });
    return;
  }

  if (text === "/start" || text === "/help") {
    await tg("sendMessage", {
      chat_id: chatId,
      text:
        "Meeting-notes bot. Paste me a transcript (or a notetaker export) and I'll draft a summary, the decisions, and the action items with owners and dates.\n\n" +
        "I draft only - I never email attendees or create a task on my own. The transcript stays on the machine running this bot.",
    });
    return;
  }

  await tg("sendChatAction", { chat_id: chatId, action: "typing" });

  try {
    const { planText, htmlPath, taskPlanPath } = await runPipeline(text);
    const reply =
      "DRAFT (nothing sent or created):\n\n" +
      planText +
      `\n\nNotes document: ${htmlPath}` +
      `\nTask plan: ${taskPlanPath}\n` +
      "Approve a send/create from your computer:\n" +
      "  npm run email -- <your transcript file>\n" +
      "  npm run tasks -- <your transcript file>\n" +
      "(DRY_RUN must be off to actually email or create tasks.)";
    await tg("sendMessage", { chat_id: chatId, text: reply });
  } catch (err) {
    await tg("sendMessage", { chat_id: chatId, text: `Couldn't summarize that: ${err.message}` });
  }
}

async function main() {
  if (!config.telegram.token) {
    console.error(
      "TELEGRAM_BOT_TOKEN is not set. Add it in .env (run `npm run setup`) to use the phone channel.\n" +
        "You can still summarize transcripts without Telegram:  npm run dryrun  /  npm run notes -- <file>",
    );
    process.exit(1);
  }
  console.log(`meeting-notes Telegram channel listening (DRY_RUN=${config.dryRun}). Paste the bot a transcript.`);
  console.log("   Drafts only - the bot never emails attendees or creates a task by itself. Ctrl-C to stop.");

  let offset = 0;
  // Long-poll loop.
  for (;;) {
    let updates;
    try {
      updates = await tg("getUpdates", { offset, timeout: 30 });
    } catch (err) {
      console.error(`poll error: ${err.message}; retrying in 3s`);
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    for (const u of updates) {
      offset = u.update_id + 1;
      if (u.message) await handleMessage(u.message).catch((e) => console.error(e.message));
    }
  }
}

main();
