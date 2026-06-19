# meeting-notes-kit

**Drop in a transcript. Get a summary, decisions, and action items. You approve before anything sends.**

Built for anyone who runs meetings and hates writing them up. Paste a meeting transcript (or a notetaker export) and Claude turns it into:

- a short **summary** a busy attendee can skim,
- the **decisions** that were actually made (not the ones you deferred),
- and the **action items**, each with an **owner** and a **due date**.

Then it **drafts the follow-ups for you** - a recap email to attendees and a task entry per action item - and shows them to **you** first. **Nothing reaches an inbox or a task board without an explicit tap.**

The kit never invents an attendee, a decision, an owner, an email, or a date. If the transcript didn't say it, the kit doesn't make it up. And your transcript stays on your machine.

This is a real, runnable, MIT-licensed kit. No paywall, no neutered features. Run it on your own machine.

---

## Quickstart

```bash
git clone https://github.com/0xJRP/meeting-notes-kit.git
cd meeting-notes-kit
npm install
npm run setup     # friendly wizard: Claude API key + your name/email (+ optional send config)
npm run dryrun    # summarizes the bundled sample transcript and SENDS/CREATES NOTHING
```

`npm run dryrun` calls Claude, summarizes the bundled sample transcript, drafts the recap email and a task entry per action item, renders a printable notes document into `out/`, and prints exactly what the email *would* contain and what tasks *would* be created - then sends and creates nothing. It is the safest way to see the whole pipeline end to end. (It needs `ANTHROPIC_API_KEY` set, since it actually calls Claude.)

When you're ready to run a real transcript:

```bash
npm run notes -- data/your-transcript.txt    # summarize; write the drafts; send nothing
npm run email -- data/your-transcript.txt    # draft the recap email, then confirm before sending
npm run tasks -- data/your-transcript.txt    # draft task entries, then confirm before creating
cat transcript.txt | node src/cli.js notes -  # or pipe a transcript in via stdin
```

Open the rendered notes file in `out/` and print to PDF (Cmd/Ctrl-P, Save as PDF) to get a PDF.

---

## What it does

```
   Transcript              Claude brain              Your output
  ┌──────────┐   ───▶   ┌────────────────┐   ───▶   ┌──────────────────┐
  │ raw       │          │ summary,        │          │ recap email DRAFT│
  │ meeting   │          │ decisions,      │          │ + task per action│
  │ transcript│          │ action items    │          │ + notes HTML/PDF │
  └──────────┘          └────────────────┘          └──────────────────┘
   CLI / Telegram / MCP    owners & dates kept         shown for approval
   transcript stays local  faithful to transcript      before anything sends
```

1. **A transcript.** Paste it via the CLI, the optional Telegram channel (reuse the Lesson 2 bot), or an MCP client. The transcript never leaves the machine running the kit.
2. **A brain.** Claude reads the transcript and returns a structured object: summary, decisions, and action items with owners and due dates. It is told, in hard rules, never to invent an attendee, a decision, an owner, an email, or a date.
3. **Drafted follow-ups.** A recap email (summary + decisions + action items) and one task entry per action item, plus a clean notes document rendered to HTML you can print to PDF.
4. **Your approval.** The drafts are shown to **you** first. Approve the email, it sends to attendees. Approve the tasks, they get created at your destination. Decline, and nothing happens. Nothing reaches anyone without an explicit tap.

### Decisions vs. deferred

The kit is careful about one thing meetings get wrong: it only lists something under **Decisions** if the group actually resolved it. Anything that was held, deferred, or flagged to "revisit next week" goes under **Open questions** instead, never as a decision. That distinction is baked into the prompt.

### Summaries and drafts as MCP tools

The pipeline is also exposed as an [MCP](https://modelcontextprotocol.io) server (`npm run mcp`, built on the official `@modelcontextprotocol/sdk`). It offers three **draft-only** tools - `summarize_transcript`, `extract_action_items`, `draft_recap_email` - so any MCP-aware client (Claude Desktop, an agent) can summarize a transcript and read the action items or a recap draft, with no ability to send an email or create a task.

---

## The safety model - draft-first, transcript stays local

This kit is **draft-first by design**. That's the whole point, and it's Rabbithole's trust differentiator.

- **The transcript stays on your machine.** Summarizing, drafting, and rendering are local. The only network calls are to Claude (to summarize) and, *only if you explicitly send*, to your SMTP server / task webhook.
- **Two locks guard every send and every task.** A recap email goes out, or a task is created, only when (1) `DRY_RUN=false` in your `.env` **and** (2) you type `yes` to the confirmation. `DRY_RUN` defaults to `true` on a fresh checkout - a hard kill switch that makes every send and write path a no-op until you deliberately turn it off.
- **The Telegram reply is your private draft.** When you paste a transcript to the bot, it replies to *you* with the draft. It does **not** email attendees or create tasks.
- **The kit can't invent facts.** Owners, due dates, and emails come only from the transcript. Anything not stated is left blank, never guessed.
- **Money is never moved.** Action items are tasks, not charges. The kit does not touch a payment processor.

| Path | What guards it |
|---|---|
| Summarize a transcript (Claude call) | Local; sends nothing to attendees |
| Render notes HTML/PDF + task plan | Local file write to `out/` |
| **Email the recap to attendees** | `DRY_RUN=false` **and** typed `yes` confirmation |
| **Create tasks at your destination** | Same two locks; tasks only, never a charge |
| Charge a card / take payment | **Not implemented - by design** |

CI / demos stay safe automatically: with `DRY_RUN=true` (the default), `npm run dryrun` runs the whole pipeline and provably sends and creates nothing.

---

## Configuration

Run `npm run setup`, or copy `.env.example` to `.env` and fill it in. Every value can also be supplied as a real environment variable, so `npm run dryrun` works non-interactively in CI:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run dryrun
```

Key settings (see `.env.example` for all of them, with comments):

| Variable | What it's for |
|---|---|
| `ANTHROPIC_API_KEY` | Your Claude API key (from console.anthropic.com) |
| `ANTHROPIC_MODEL` | Defaults to `claude-opus-4-8`. For high volume, `claude-haiku-4-5` is cheaper and faster |
| `BUSINESS_NAME` / `_EMAIL` | Signs the recap email and shows on the notes |
| `RECAP_RECIPIENTS` | Default recap recipients, used when the transcript has no attendee emails |
| `SMTP_*` | Email creds - only needed to actually send an approved recap |
| `TASK_WEBHOOK_URL` | Where approved tasks are created (Slack/Zapier/your endpoint). Blank = plan file only |
| `TELEGRAM_BOT_TOKEN` | Optional phone channel (reuse the Lesson 2 bot) |
| `DRY_RUN` | Global kill switch. `true` (default) = nothing can send or be created |

### Which model?

The default is `claude-opus-4-8` - the most capable Opus-tier model, great while you're dialing in how you like your notes. Once it is reliable and you're running high volume, set `ANTHROPIC_MODEL=claude-haiku-4-5` for a cheaper, faster option. Summarizing a transcript is a clean structured task, so Haiku handles it well.

### Where do tasks go?

By default, nowhere automatic: `npm run tasks` writes a `*.tasks.json` plan file you can paste into any tool. To push tasks automatically (once unlocked), set `TASK_WEBHOOK_URL` to a Slack incoming webhook, a Zapier/Make catch hook, or any endpoint that accepts a JSON POST. The payload is generic (a `text` line for Slack plus a structured `task` object), so it fits most destinations with no code.

### Want an actual PDF (not just print-to-PDF)?

The kit renders self-contained HTML so there's no headless-browser binary to install. If you want a real `.pdf` generated automatically, add Puppeteer (`npm i puppeteer`) and render the HTML file to PDF - about ten lines. Print-to-PDF from any browser works today with zero extra setup.

---

## How it's built

- **Runtime:** Node.js, ES modules.
- **Brain:** the official Anthropic SDK (`@anthropic-ai/sdk`) with structured outputs (`messages.parse` + `zodOutputFormat`) so notes come back as a typed object. Model defaults to `claude-opus-4-8`.
- **Tools:** the official MCP SDK (`@modelcontextprotocol/sdk`) exposes the pipeline as draft-only tools.
- **Email:** `nodemailer` (only used when you turn sending on).
- **Inbound:** Telegram long-polling over `fetch` - no extra dependency.

```
src/
  config.js        # loads .env (and real env vars) into typed config
  notes-engine.js  # the Claude brain - transcript -> structured notes (summary/decisions/actions)
  render.js        # notes -> printable HTML, recap email body, task plan, plain-text plan
  mailer.js        # the recap-email send path; gated behind DRY_RUN + confirmation
  tasker.js        # the task-creation path; gated behind DRY_RUN + confirmation
  pipeline.js      # transcript -> notes -> rendered drafts (sends/creates nothing)
  cli.js           # dryrun / notes / email / tasks commands (confirm-before-send)
  setup.js         # the first-run wizard (writes .env)
  mcp-server.js    # MCP server exposing the pipeline as draft-only tools
  server.js        # Telegram inbound - replies to YOU with a draft
data/
  sample-transcript.txt    # the example meeting the dry run uses
```

---

## DIY, or have us run it

You just got a complete, working meeting-notes-to-action-items bot for free. Run it yourself - that's the whole idea.

When you're ready for the production version, that's where we come in. **Rabbithole wires this to your real tools and runs it for your team:** your actual notetaker (Granola, Fireflies, Zoom), your task board (Asana, Linear, Jira), your calendar and CRM, real send-tracking, per-person task routing, and guardrails tuned to how your team actually runs meetings.

**You can run this yourself - or we'll build the production version for your whole team. → [rabbithole.consulting](https://rabbithole.consulting)**

---

## License

MIT © 2026 Rabbithole Consulting. See [LICENSE](./LICENSE). Use it, fork it, ship it.
