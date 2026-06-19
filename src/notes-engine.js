// notes-engine.js - the Claude brain.
//
// Turns a plain-text meeting transcript into a STRUCTURED set of notes: a short
// summary, the decisions that were made, and action items with an owner and a
// due date. We use the official Anthropic SDK with structured outputs
// (client.messages.parse + zodOutputFormat) so Claude returns a typed object we
// can trust and render directly into a recap email and task entries.
//
// Model: defaults to claude-opus-4-8 (overridable via ANTHROPIC_MODEL).
// We deliberately do NOT pass temperature / top_p / top_k / thinking.budget_tokens
// - those are removed on claude-opus-4-8 and return HTTP 400.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { config } from "./config.js";

// What we ask Claude to produce. The shapes here drive the recap email and the
// task entries, so we keep them tight and honest.
const ActionItemSchema = z.object({
  task: z.string().describe("The action, phrased as a clear imperative, e.g. 'Write the spec for moving card capture to after first-project creation'."),
  owner: z.string().describe("Who owns it. Use the name as stated in the transcript. Empty string if genuinely unassigned."),
  owner_email: z.string().describe("The owner's email if it appears in the transcript, else empty string. Do NOT invent an address."),
  due: z.string().describe("Due date or timeframe exactly as stated, e.g. 'Friday', 'next Wednesday', 'before next sync'. Empty string if none was given. Do NOT invent a date."),
});

const NotesSchema = z.object({
  title: z.string().describe("A short meeting title, from the transcript header if present, else a one-line description."),
  meeting_date: z.string().describe("The meeting date if stated in the transcript, else empty string. Do NOT invent one."),
  attendees: z.array(z.string()).describe("Attendee names as listed or as they speak. Names only."),
  summary: z.array(z.string()).describe("3 to 6 short bullet points summarizing what was discussed. Plain English, no fluff."),
  decisions: z
    .array(z.string())
    .describe("Decisions that were actually MADE in the meeting. Only include things the group resolved, not things they deferred. If a decision was explicitly held or deferred, do NOT list it here."),
  action_items: z.array(ActionItemSchema),
  open_questions: z
    .array(z.string())
    .describe("Things left undecided, deferred, or flagged to revisit. This is where a deferred decision belongs, not under decisions."),
});

/** @typedef {z.infer<typeof NotesSchema>} Notes */

function buildSystemPrompt() {
  return [
    "You are a meeting-notes assistant. You read a raw meeting transcript (which may be a",
    "verbatim transcript or a notetaker export) and produce structured notes: a short summary,",
    "the decisions that were made, and the action items with owners and due dates.",
    "",
    "HARD RULES, follow exactly:",
    "1. Only use information present in the transcript. NEVER invent an attendee, a decision, an",
    "   owner, an email address, or a due date. If something was not stated, leave it as an empty",
    "   string or omit it.",
    "2. A DECISION is something the group actually resolved. If the transcript says a decision was",
    "   deferred, held, or 'revisit next week', that is NOT a decision: put it under open_questions.",
    "3. An ACTION ITEM needs a clear task. Attach the owner and due date only if they were stated.",
    "   Copy the owner's email from the transcript verbatim when present; do not guess it.",
    "4. Keep the summary tight: 3 to 6 bullets a busy attendee can skim.",
    "5. Be faithful and conservative. A human will review these notes before any email is sent or",
    "   any task is created, so accuracy matters more than completeness.",
  ].join("\n");
}

/**
 * Ask Claude to turn the transcript into structured notes.
 * @param {string} transcript
 * @returns {Promise<Notes>}
 */
export async function draftNotes(transcript) {
  if (!config.anthropicApiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Run `npm run setup` or add it to .env / your environment.",
    );
  }
  if (!transcript || !transcript.trim()) {
    throw new Error("The transcript is empty. Pass a transcript file or pipe one in.");
  }

  const client = new Anthropic({ apiKey: config.anthropicApiKey });

  const response = await client.messages.parse({
    model: config.model,
    max_tokens: 4000,
    system: buildSystemPrompt(),
    messages: [
      {
        role: "user",
        content: `Produce structured notes for this meeting transcript:\n\n${transcript.trim()}`,
      },
    ],
    output_config: { format: zodOutputFormat(NotesSchema, "notes") },
  });

  if (response.stop_reason === "refusal") {
    throw new Error("The model declined this request (stop_reason: refusal).");
  }
  const parsed = response.parsed_output;
  if (!parsed) {
    throw new Error("Could not parse structured notes from the model response.");
  }

  // Normalize and stamp. We add the metadata (number, processed date) ourselves
  // rather than trusting the model for it.
  return {
    title: parsed.title || "Meeting notes",
    meeting_date: parsed.meeting_date || "",
    attendees: parsed.attendees || [],
    summary: parsed.summary || [],
    decisions: parsed.decisions || [],
    action_items: (parsed.action_items || []).map((a) => ({
      task: a.task || "",
      owner: a.owner || "",
      owner_email: a.owner_email || "",
      due: a.due || "",
    })),
    open_questions: parsed.open_questions || [],
    notes_number: makeNotesNumber(),
    processed_date: today(),
    business: { ...config.business },
  };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}
function makeNotesNumber() {
  const d = new Date();
  const stamp =
    d.getFullYear().toString() +
    String(d.getMonth() + 1).padStart(2, "0") +
    String(d.getDate()).padStart(2, "0");
  const rand = Math.floor(Math.random() * 9000 + 1000);
  return `MN-${stamp}-${rand}`;
}
