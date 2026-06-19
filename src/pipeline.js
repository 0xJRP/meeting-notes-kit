// pipeline.js - the full notes pipeline in one place, reused by the CLI, the
// Telegram server, and the MCP server. It NEVER sends or creates anything; it
// only summarizes, drafts, and renders. Sending the recap email and creating
// tasks are separate, explicitly-gated steps.
import { draftNotes } from "./notes-engine.js";
import { writeDocument, writeTaskPlan, notesPlanText } from "./render.js";

/**
 * Run a transcript through the brain and produce structured notes, a rendered
 * HTML document, and a task-plan file. Sends nothing, creates no task.
 * @param {string} transcript
 * @returns {Promise<{notes:object, htmlPath:string, taskPlanPath:string, planText:string}>}
 */
export async function runPipeline(transcript) {
  const notes = await draftNotes(transcript);
  const htmlPath = writeDocument(notes);
  const taskPlanPath = writeTaskPlan(notes);
  const planText = notesPlanText(notes);
  return { notes, htmlPath, taskPlanPath, planText };
}
