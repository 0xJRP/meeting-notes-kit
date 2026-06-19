#!/usr/bin/env node
// cli.js - command-line entry point.
//
//   meeting-notes dryrun           Run the full pipeline on the sample transcript:
//                                  summarize, draft the recap email + task entries,
//                                  render the document, and SEND/CREATE NOTHING.
//                                  CI-safe.
//   meeting-notes notes [file|-]   Summarize a transcript (file or stdin) and write
//                                  the notes document + task plan. Sends nothing.
//   meeting-notes email [file|-]   Summarize, then ask for explicit approval before
//                                  emailing the recap to attendees. Nothing sends
//                                  without a typed yes (and DRY_RUN off).
//   meeting-notes tasks [file|-]   Summarize, then ask for explicit approval before
//                                  creating tasks at your task destination. Nothing
//                                  is created without a typed yes (and DRY_RUN off).
//
// Money is never moved - action items are tasks, never charges.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { config, ROOT } from "./config.js";
import { runPipeline } from "./pipeline.js";
import { sendRecapEmail, planRecap } from "./mailer.js";
import { createTasks, planTasks } from "./tasker.js";

const SAMPLE = resolve(ROOT, "data/sample-transcript.txt");

function readTranscriptArg(arg) {
  if (!arg || arg === "-") {
    // Read from stdin if piped; else fall back to the sample transcript.
    if (!stdin.isTTY) return readFileSync(0, "utf8");
    return readFileSync(SAMPLE, "utf8");
  }
  const path = resolve(process.cwd(), arg);
  if (!existsSync(path)) throw new Error(`Transcript file not found: ${path}`);
  return readFileSync(path, "utf8");
}

function banner(line) {
  console.log("\n" + "-".repeat(64));
  console.log(line);
  console.log("-".repeat(64));
}

function printPlan(planText, htmlPath, taskPlanPath) {
  console.log("\n" + planText);
  console.log(`\nRendered notes document: ${htmlPath}`);
  console.log("   (open it in a browser; Cmd/Ctrl-P -> Save as PDF to get a PDF)");
  console.log(`Task plan (one entry per action item): ${taskPlanPath}`);
}

async function cmdDryrun() {
  banner("DRY RUN - summarizes the sample transcript and SENDS/CREATES NOTHING");
  const transcript = readFileSync(SAMPLE, "utf8");
  console.log(`\nTranscript in: data/sample-transcript.txt (${transcript.trim().length} chars)`);

  const { notes, htmlPath, taskPlanPath, planText } = await runPipeline(transcript);
  printPlan(planText, htmlPath, taskPlanPath);

  // Show what the recap email WOULD look like - but send nothing.
  const recap = planRecap(notes, htmlPath);
  banner("WHAT THE RECAP EMAIL WOULD BE (nothing is sent in a dry run)");
  console.log(`  To:      ${recap.to}`);
  console.log(`  From:    ${recap.from}`);
  console.log(`  Subject: ${recap.subject}`);
  console.log(`  Attach:  ${recap.attachment}`);

  // Show what tasks WOULD be created - but create nothing.
  const tasks = planTasks(notes);
  banner("WHAT TASKS WOULD BE CREATED (nothing is created in a dry run)");
  console.log(`  Destination: ${tasks.destination}`);
  console.log(`  Action items: ${tasks.count}`);
  tasks.items.forEach((t) =>
    console.log(`   - ${t.id}: ${t.title}${t.owner ? ` (${t.owner})` : ""}${t.due ? ` [due ${t.due}]` : ""}`),
  );

  console.log(
    `\n  DRY_RUN=${config.dryRun}  -> no email sent, no task created, no card charged. The transcript never left this machine.`,
  );
  banner("Dry run complete. Drafts created. Sent and created nothing.");
}

async function cmdNotes(arg) {
  banner("NOTES - summarize a transcript and write the drafts (sends nothing)");
  const transcript = readTranscriptArg(arg);
  const { htmlPath, taskPlanPath, planText } = await runPipeline(transcript);
  printPlan(planText, htmlPath, taskPlanPath);
  banner("Notes ready. Sent and created nothing.");
}

async function cmdEmail(arg) {
  banner("DRAFT RECAP EMAIL - you will be asked to approve before anything is sent");
  const transcript = readTranscriptArg(arg);
  const { notes, htmlPath, taskPlanPath, planText } = await runPipeline(transcript);
  printPlan(planText, htmlPath, taskPlanPath);

  const recap = planRecap(notes, htmlPath);
  banner("REVIEW - this is what would be emailed");
  console.log(`  To:      ${recap.to}`);
  console.log(`  From:    ${recap.from}`);
  console.log(`  Subject: ${recap.subject}`);

  if (config.dryRun) {
    console.log(`\n  DRY_RUN is on (default). This is a hard kill switch - nothing can send.`);
    console.log(`  To actually email attendees, set DRY_RUN=false in .env on a machine where you mean it.`);
    banner("Recap drafted. Sent nothing (dry-run).");
    return;
  }

  const rl = createInterface({ input: stdin, output: stdout });
  const answer = (await rl.question(`\nSend this recap to ${recap.to}? Type "yes" to send: `)).trim();
  await rl.close();
  if (answer.toLowerCase() !== "yes") {
    banner("Not confirmed. Sent nothing.");
    return;
  }

  const result = await sendRecapEmail(notes, htmlPath, { confirmed: true });
  if (result.sent) banner(`Sent. messageId: ${result.messageId}`);
  else banner(`Not sent (${result.reason}). The draft is saved at ${htmlPath}.`);
}

async function cmdTasks(arg) {
  banner("DRAFT TASKS - you will be asked to approve before anything is created");
  const transcript = readTranscriptArg(arg);
  const { notes, htmlPath, taskPlanPath, planText } = await runPipeline(transcript);
  printPlan(planText, htmlPath, taskPlanPath);

  const tasks = planTasks(notes);
  banner("REVIEW - these tasks would be created");
  console.log(`  Destination: ${tasks.destination}`);
  tasks.items.forEach((t) =>
    console.log(`   - ${t.id}: ${t.title}${t.owner ? ` (${t.owner})` : ""}${t.due ? ` [due ${t.due}]` : ""}`),
  );

  if (config.dryRun) {
    console.log(`\n  DRY_RUN is on (default). This is a hard kill switch - no task can be created.`);
    console.log(`  To actually create tasks, set TASK_WEBHOOK_URL and DRY_RUN=false where you mean it.`);
    console.log(`  Either way the task plan is on disk: ${taskPlanPath}`);
    banner("Tasks drafted. Created nothing (dry-run).");
    return;
  }

  const rl = createInterface({ input: stdin, output: stdout });
  const answer = (await rl.question(`\nCreate ${tasks.count} task(s) at ${tasks.destination}? Type "yes": `)).trim();
  await rl.close();
  if (answer.toLowerCase() !== "yes") {
    banner("Not confirmed. Created nothing.");
    return;
  }

  const result = await createTasks(notes, { confirmed: true });
  if (result.created) banner(`Created ${tasks.count} task(s).`);
  else banner(`Not created (${result.reason}). The task plan is saved at ${taskPlanPath}.`);
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  try {
    switch (cmd) {
      case "dryrun":
        await cmdDryrun();
        break;
      case "notes":
        await cmdNotes(arg);
        break;
      case "email":
        await cmdEmail(arg);
        break;
      case "tasks":
        await cmdTasks(arg);
        break;
      default:
        console.log(
          [
            "meeting-notes-kit - turn a transcript into a summary, decisions, and action items with Claude.\n",
            "Usage:",
            "  npm run dryrun                       Summarize the sample transcript; send/create nothing (CI-safe)",
            "  npm run notes -- data/meeting.txt    Summarize a transcript; write drafts; send nothing",
            "  npm run email -- data/meeting.txt    Draft the recap email; confirm before sending",
            "  npm run tasks -- data/meeting.txt    Draft task entries; confirm before creating",
            "  cat meeting.txt | node src/cli.js notes -   Pipe a transcript in via stdin",
            "",
            "Run `npm run setup` first to create your .env.",
          ].join("\n"),
        );
    }
  } catch (err) {
    console.error(`\nError: ${err.message}`);
    process.exitCode = 1;
  }
}

main();
