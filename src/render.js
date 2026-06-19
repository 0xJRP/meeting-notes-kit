// render.js - turn a structured notes object into clean, printable HTML plus
// the plain-text plans the CLI and Telegram channel show for review.
//
// We render self-contained HTML (no external assets) that prints nicely to PDF
// from any browser (Cmd/Ctrl-P -> Save as PDF). This keeps the kit dependency-
// light: no headless-browser binary to install. The README explains the
// one-line option to auto-generate a PDF with Puppeteer if you want it.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { OUT_DIR } from "./config.js";

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}

/** Render the structured notes to a self-contained HTML string. */
export function renderHtml(n) {
  const summary = n.summary?.length
    ? `<ul>${n.summary.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`
    : `<p class="muted">No summary points.</p>`;

  const decisions = n.decisions?.length
    ? `<ul>${n.decisions.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>`
    : `<p class="muted">No decisions were recorded.</p>`;

  const actionRows = n.action_items?.length
    ? n.action_items
        .map(
          (a) => `
      <tr>
        <td class="task">${esc(a.task)}</td>
        <td>${esc(a.owner || "Unassigned")}${a.owner_email ? `<span class="sub">${esc(a.owner_email)}</span>` : ""}</td>
        <td>${esc(a.due || "No date")}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="3" class="muted">No action items.</td></tr>`;

  const open = n.open_questions?.length
    ? `<div class="notes"><h3>Open questions &amp; deferred</h3><ul>${n.open_questions
        .map((q) => `<li>${esc(q)}</li>`)
        .join("")}</ul></div>`
    : "";

  const attendees = n.attendees?.length ? n.attendees.map(esc).join(", ") : "-";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(n.title)} - ${esc(n.notes_number)}</title>
<style>
  :root { --ink:#1a1a1a; --muted:#6b7280; --line:#e3e6eb; --navy:#0a0e1c; --blue:#1d3a8a; }
  * { box-sizing: border-box; }
  body { font: 15px/1.55 -apple-system, "Segoe UI", Inter, Roboto, Arial, sans-serif;
         color: var(--ink); margin: 0; background:#fff; }
  .sheet { max-width: 760px; margin: 32px auto; padding: 40px; }
  header { display:flex; justify-content:space-between; align-items:flex-start;
           border-bottom: 3px solid var(--navy); padding-bottom: 18px; }
  .biz h1 { margin:0; font-size: 20px; color: var(--navy); }
  .biz p { margin: 2px 0; color: var(--muted); font-size: 13px; }
  .doc { text-align:right; }
  .doc .kind { font-size: 22px; font-weight: 800; letter-spacing: 1.5px; color: var(--blue); }
  .doc p { margin: 2px 0; font-size: 13px; color: var(--muted); }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .6px; color: var(--muted);
       margin: 26px 0 8px; border-bottom: 1px solid var(--line); padding-bottom: 6px; }
  ul { margin: 6px 0 0; padding-left: 20px; }
  li { margin: 4px 0; }
  .muted { color: var(--muted); }
  table { width:100%; border-collapse: collapse; margin-top: 8px; }
  th { text-align:left; font-size: 12px; text-transform: uppercase; letter-spacing:.5px;
       color: var(--muted); border-bottom: 2px solid var(--line); padding: 8px 6px; }
  td { padding: 10px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
  td.task { width: 58%; }
  td .sub { display:block; color: var(--muted); font-size: 12px; }
  .notes { margin-top: 22px; font-size: 14px; }
  .notes h3 { font-size: 12px; text-transform: uppercase; letter-spacing:.5px; color: var(--muted); }
  footer { margin-top: 30px; padding-top: 16px; border-top:1px solid var(--line);
           font-size: 12px; color: var(--muted); }
  .draft-badge { position: fixed; top: 14px; left: 14px; background:#fef3c7; color:#92400e;
                 border:1px solid #fcd34d; border-radius: 6px; padding: 4px 10px; font-size: 12px;
                 font-weight: 700; }
  @media print { .draft-badge { display:none; } .sheet { margin: 0; padding: 24px; } }
</style>
</head>
<body>
  <div class="draft-badge">DRAFT - review before sending</div>
  <div class="sheet">
    <header>
      <div class="biz">
        <h1>${esc(n.title)}</h1>
        ${n.meeting_date ? `<p>${esc(n.meeting_date)}</p>` : ""}
        <p>Attendees: ${attendees}</p>
      </div>
      <div class="doc">
        <div class="kind">MEETING NOTES</div>
        <p>#${esc(n.notes_number)}</p>
        <p>Prepared ${esc(n.processed_date)}</p>
      </div>
    </header>

    <h2>Summary</h2>
    ${summary}

    <h2>Decisions made</h2>
    ${decisions}

    <h2>Action items</h2>
    <table>
      <thead>
        <tr><th>Task</th><th>Owner</th><th>Due</th></tr>
      </thead>
      <tbody>${actionRows}</tbody>
    </table>

    ${open}

    <footer>
      Prepared by ${esc(n.business.name)}${n.business.email ? ` &lt;${esc(n.business.email)}&gt;` : ""}.
      These notes are a draft - no email has been sent and no task has been created.
    </footer>
  </div>
</body>
</html>`;
}

/** Render and write the HTML notes document to out/. Returns the file path. */
export function writeDocument(n) {
  mkdirSync(OUT_DIR, { recursive: true });
  const file = resolve(OUT_DIR, `${n.notes_number}.html`);
  writeFileSync(file, renderHtml(n), "utf8");
  return file;
}

/** Build the plain-text body of the recap email (what attendees would read). */
export function recapEmailBody(n) {
  const lines = [];
  lines.push(`Hi all,`);
  lines.push("");
  lines.push(`Here is a quick recap of ${n.title}${n.meeting_date ? ` (${n.meeting_date})` : ""}.`);
  lines.push("");
  if (n.summary?.length) {
    lines.push("Summary:");
    n.summary.forEach((s) => lines.push(`  - ${s}`));
    lines.push("");
  }
  if (n.decisions?.length) {
    lines.push("Decisions:");
    n.decisions.forEach((d) => lines.push(`  - ${d}`));
    lines.push("");
  }
  if (n.action_items?.length) {
    lines.push("Action items:");
    n.action_items.forEach((a) => {
      const who = a.owner || "Unassigned";
      const when = a.due ? ` (due ${a.due})` : "";
      lines.push(`  - ${who}: ${a.task}${when}`);
    });
    lines.push("");
  }
  if (n.open_questions?.length) {
    lines.push("Still open / to revisit:");
    n.open_questions.forEach((q) => lines.push(`  - ${q}`));
    lines.push("");
  }
  lines.push(`Thanks,`);
  lines.push(n.business.name || "");
  return lines.join("\n");
}

/**
 * Build the task plan: one entry per action item, ready to POST or paste. We
 * write it as a JSON+markdown plan so it works with any task destination.
 */
export function buildTaskPlan(n) {
  return n.action_items.map((a, i) => ({
    id: `${n.notes_number}-A${i + 1}`,
    title: a.task,
    owner: a.owner || "",
    owner_email: a.owner_email || "",
    due: a.due || "",
    source: n.notes_number,
    meeting: n.title,
  }));
}

/** Write the task plan to out/ as JSON. Returns the file path. */
export function writeTaskPlan(n) {
  mkdirSync(OUT_DIR, { recursive: true });
  const plan = buildTaskPlan(n);
  const file = resolve(OUT_DIR, `${n.notes_number}.tasks.json`);
  writeFileSync(file, JSON.stringify(plan, null, 2) + "\n", "utf8");
  return file;
}

/** A plain-text plan of the notes - used in the approval prompt and Telegram. */
export function notesPlanText(n) {
  const lines = [];
  lines.push(`MEETING NOTES ${n.notes_number} - ${n.title}`);
  if (n.meeting_date) lines.push(`Date: ${n.meeting_date}`);
  if (n.attendees?.length) lines.push(`Attendees: ${n.attendees.join(", ")}`);
  lines.push("");
  if (n.summary?.length) {
    lines.push("Summary:");
    n.summary.forEach((s) => lines.push(`  - ${s}`));
    lines.push("");
  }
  if (n.decisions?.length) {
    lines.push("Decisions:");
    n.decisions.forEach((d) => lines.push(`  - ${d}`));
    lines.push("");
  }
  lines.push("Action items:");
  if (n.action_items?.length) {
    n.action_items.forEach((a) => {
      const who = a.owner || "Unassigned";
      const when = a.due ? ` [due ${a.due}]` : "";
      lines.push(`  - ${who}: ${a.task}${when}`);
    });
  } else {
    lines.push("  (none)");
  }
  if (n.open_questions?.length) {
    lines.push("");
    lines.push("Open / deferred:");
    n.open_questions.forEach((q) => lines.push(`  ? ${q}`));
  }
  return lines.join("\n");
}
