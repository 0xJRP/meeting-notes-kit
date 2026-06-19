// tasker.js - the ONLY path that creates tasks anywhere. Heavily gated.
//
// Same two-lock model as the mailer:
//   1. config.dryRun must be false (the global kill switch, default true), AND
//   2. the caller must pass an explicit `confirmed: true` (a human said yes).
// Creating a task means POSTing each action item to your TASK_WEBHOOK_URL (a
// Slack incoming webhook, a Zapier / Make catch hook, or any JSON endpoint).
// With no webhook configured, there is nothing to push - the kit just leaves
// the task-plan file it already wrote, which you can paste anywhere. This kit
// never moves money: action items are tasks, not charges.
import { config } from "./config.js";
import { buildTaskPlan } from "./render.js";

/**
 * Build (but do not push) the task-creation plan.
 * @returns {{destination:string, count:number, items:object[]}}
 */
export function planTasks(n) {
  const items = buildTaskPlan(n);
  return {
    destination: config.taskWebhookUrl || "(no TASK_WEBHOOK_URL - task plan written to file only)",
    count: items.length,
    items,
  };
}

/**
 * Create the approved tasks at the configured destination. Returns a result.
 * @param {object} n structured notes
 * @param {object} opts
 * @param {boolean} opts.confirmed  must be explicitly true - a human approved
 */
export async function createTasks(n, opts = {}) {
  const plan = planTasks(n);

  // Lock 1: global kill switch.
  if (config.dryRun) {
    return { created: false, reason: "dry-run", plan };
  }
  // Lock 2: explicit human confirmation.
  if (opts.confirmed !== true) {
    return { created: false, reason: "not-confirmed", plan };
  }
  // Precondition: a destination to push to.
  if (!config.taskWebhookUrl) {
    return { created: false, reason: "no-webhook-configured", plan };
  }
  if (!plan.items.length) {
    return { created: false, reason: "no-action-items", plan };
  }

  // POST each action item to the webhook. We keep the payload generic so it
  // works with Slack ("text"), Zapier/Make (arbitrary JSON), or your own hook.
  const results = [];
  for (const item of plan.items) {
    const res = await fetch(config.taskWebhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: `New action item: ${item.title}${item.owner ? ` (owner: ${item.owner})` : ""}${item.due ? ` - due ${item.due}` : ""} [${item.source}]`,
        task: item,
      }),
    });
    results.push({ id: item.id, ok: res.ok, status: res.status });
  }

  const failed = results.filter((r) => !r.ok);
  return {
    created: failed.length === 0,
    reason: failed.length ? "some-pushes-failed" : "ok",
    plan,
    results,
  };
}
