#!/usr/bin/env node
// mcp-server.js - expose the notes pipeline as MCP tools.
//
// This is the official Model Context Protocol server (@modelcontextprotocol/sdk)
// that fronts the transcript-to-notes pipeline. Any MCP-aware client (Claude
// Desktop, an agent, the kit's own brain) can summarize a transcript and read
// back the structured notes, decisions, and action items - WITHOUT any ability
// to send an email or create a task. These tools are draft-only by design: they
// summarize and return text; they never send, write to a third party, or charge.
//
// Tools (all DRAFT-ONLY - this server summarizes and reports; it never sends):
//   summarize_transcript   transcript text -> structured notes (summary, decisions, actions)
//   extract_action_items   transcript text -> just the action items with owners/dates
//   draft_recap_email      transcript text -> the recap email body (NOT sent)
//
// Run standalone:  npm run mcp     (speaks MCP over stdio)
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { draftNotes } from "./notes-engine.js";
import { notesPlanText, recapEmailBody } from "./render.js";

function ok(text) {
  return { content: [{ type: "text", text }] };
}

async function main() {
  const server = new McpServer({
    name: "meeting-notes-kit",
    version: "1.0.0",
  });

  server.registerTool(
    "summarize_transcript",
    {
      title: "Summarize a meeting transcript",
      description:
        "Turn a raw meeting transcript into structured notes: a short summary, the decisions that were made, and action items with owners and due dates. Draft-only; sends nothing.",
      inputSchema: {
        transcript: z.string().describe("The full meeting transcript or notetaker export, as plain text."),
      },
    },
    async ({ transcript }) => {
      const notes = await draftNotes(transcript);
      return ok(notesPlanText(notes));
    },
  );

  server.registerTool(
    "extract_action_items",
    {
      title: "Extract action items",
      description:
        "Return just the action items from a transcript, each with its owner and due date as stated. Owners and dates are never invented. Draft-only.",
      inputSchema: {
        transcript: z.string().describe("The full meeting transcript or notetaker export, as plain text."),
      },
    },
    async ({ transcript }) => {
      const notes = await draftNotes(transcript);
      if (!notes.action_items.length) return ok("No action items found in this transcript.");
      const lines = notes.action_items.map((a, i) => {
        const who = a.owner || "Unassigned";
        const when = a.due ? ` (due ${a.due})` : "";
        const email = a.owner_email ? ` <${a.owner_email}>` : "";
        return `${i + 1}. ${who}${email}: ${a.task}${when}`;
      });
      return ok(lines.join("\n"));
    },
  );

  server.registerTool(
    "draft_recap_email",
    {
      title: "Draft the recap email",
      description:
        "Return the body of a follow-up recap email for a transcript (summary, decisions, action items). This is a DRAFT for review; it is never sent.",
      inputSchema: {
        transcript: z.string().describe("The full meeting transcript or notetaker export, as plain text."),
      },
    },
    async ({ transcript }) => {
      const notes = await draftNotes(transcript);
      return ok(recapEmailBody(notes));
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Note to stderr so stdout stays a clean MCP channel.
  console.error("meeting-notes-kit MCP server ready. 3 draft-only tools (summarize / extract / draft recap). Sends nothing.");
}

main().catch((err) => {
  console.error(`MCP server failed: ${err.message}`);
  process.exit(1);
});
