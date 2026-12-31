#!/usr/bin/env node
// The crew's tools, as an MCP server over stdio: tools.mjs <space> <who>. One runs beside each agent.
// "plan" does the managing without a model: it waits for approval, starts each task when its turn comes, and returns the results.
import path from "path"; import readline from "readline"; import { execFileSync } from "child_process"; import { fileURLToPath } from "url";
import { commands, gitLine, load } from "./crew.mjs";
import { AT_ONCE, MOST, current, planWaits, taskOf } from "./model.js";

const here = path.dirname(fileURLToPath(import.meta.url)), [space, who] = process.argv.slice(2);
const job = () => current(load(space)) ?? {}, mine = job().id, nap = (ms) => new Promise((r) => setTimeout(r, ms));
const str = (description) => ({ type: "string", description }), list = (items, description) => ({ type: "array", items, description });
const obj = (properties, required) => ({ type: "object", properties, required });
const ASK = { name: "ask", description: "Ask the person one question and wait for the answer. Offer 2 to 4 options when you can.", inputSchema: obj({ question: str("One clear question"), options: list(obj({ label: str("Short answer"), note: str("What it means, in a few words"), suggested: { type: "boolean" } }, ["label"]), "Answers to pick from") }, ["question"]) };
const RESULT = { result: str("What is true now, in one or two sentences"), tests: str("What was checked, and how it went"), left: str("What still has to happen, if anything") };
const TOOLS = who === "lead" ? [
  { name: "plan", description: "Show tasks to the person, run them after approval, and return every result. Call it again to add tasks.", inputSchema: obj({ tasks: list(obj({ title: str("What it achieves, under 60 characters"), brief: str("Everything the agent needs to know"), role: { type: "string", enum: ["scout", "worker", "reviewer"] }, folder: str("Absolute path of another repo, if not this one"), after: list({ type: "integer" }, "Numbers of the tasks in this list (from 1) that must finish first") }, ["title", "brief", "role"])) }, ["tasks"]) },
  { name: "wait", description: "Go on waiting for the plan, after you were interrupted or the person wrote something.", inputSchema: obj({}) },
  ASK, { name: "report", description: "Finish the job with a report for the person.", inputSchema: obj({ ...RESULT, commit: str("A commit message for the change, one line") }, ["result"]) },
] : [ASK, { name: "done", description: "Finish this task with a short result.", inputSchema: obj({ ...RESULT, why: str("The reason behind the main choice") }, ["result"]) }];

// Waits until `ready(job)` gives something. What the person writes meanwhile comes first: it may change the course.
async function until(ready, signal, every = 700) {
  commands.waits(space, { who, pid: process.pid });
  try {
    for (;;) {
      if (signal.aborted) throw new Error("interrupted");
      const j = job();
      if (j.id !== mine) throw new Error("this job was replaced by a newer one");
      const word = commands.inbox(space, { who }, (j.talk ?? []).some((m) => m.unread && m.to === who));
      if (word) return { word };
      const out = await ready(j);
      if (out) return { out };
      await nap(every);
    }
  } finally { commands.waits(space, { who, pid: null }); }
}

function start(x) {
  commands.task(space, { id: x.id, status: "working", folder: x.folder });
  const args = ["run", "--json", "--bg", "--no-notify", "--cwd", x.folder, ...(process.env.HC_TERMINAL_ID ? ["--parent", process.env.HC_TERMINAL_ID] : []), "--", process.execPath, path.join(here, "launch.mjs"), "task", space, x.id];
  try { commands.task(space, { id: x.id, terminal: JSON.parse(execFileSync("hc", args, { encoding: "utf8", timeout: 20000 })).address }); }
  catch (e) { commands.task(space, { id: x.id, status: "failed", summary: { result: `It could not start: ${String(e.stderr || e.message).trim().slice(0, 200)}` } }); }
}
const ended = (t) => { try { return JSON.parse(execFileSync("hc", ["get", t, "--json"], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "ignore"] })).state !== "live"; } catch { return true; } };
let looked = 0;
// One look at the crew: start what may start, notice what died. Gives the results once nothing is left to do.
function turn(j) {
  if (planWaits(j)) return null;
  const busy = j.tasks.filter((x) => x.status === "working");
  if (Date.now() - looked > 5000) { looked = Date.now(); for (const x of busy) if (x.terminal && ended(x.terminal)) { commands.task(space, { id: x.id, status: "failed", summary: { result: "Its terminal was closed before it finished." } }); return null; } }
  const roots = new Set(busy.filter((x) => x.role === "worker").map((x) => x.root ?? x.folder)); // two workers never edit one repo at once
  let free = Math.min(MOST, Math.max(1, j.atOnce || AT_ONCE)) - busy.length;
  for (const x of j.tasks) {
    if (free <= 0 || x.status !== "queued" || !(x.after ?? []).every((id) => taskOf(j, id)?.status === "done")) continue;
    const root = gitLine(x.folder, "--show-toplevel") ?? x.folder;
    if (x.role === "worker") { if (roots.has(root)) continue; roots.add(root); }
    start(x); free--; busy.push(x);
  }
  if (busy.length) return null;
  return j.tasks.map((x, i) => `${i + 1}. ${x.title} [${x.status === "queued" ? "not started: a task before it failed" : x.status}]${x.summary ? `\n   ${["result", "why", "tests", "left"].filter((k) => x.summary[k]).map((k) => `${k}: ${x.summary[k]}`).join("\n   ")}` : ""}${x.files?.length ? `\n   files: ${x.files.map((f) => `${f.path} +${f.add} -${f.del}`).join(", ")}` : ""}`).join("\n");
}
const said = (word) => `The person wrote:\n${word}\n\n`;
async function crew(signal) {
  commands.lead(space, { now: planWaits(job()) ? "Waiting for your approval" : "Waiting for the workers" });
  const { word, out } = await until(async (j) => { if (!planWaits(j) && j.lead.now !== "Waiting for the workers") commands.lead(space, { now: "Waiting for the workers" }); return turn(j); }, signal, 1000);
  if (word) return said(word) + (planWaits(job()) ? 'The plan is not approved yet. If it should change, call "plan" with the new list; it replaces the tasks that have not started. If not, call "wait".' : 'The crew is still at work. Act on this if needed, then call "wait".');
  commands.lead(space, { now: "Reading the results" });
  return `${out}\n\nCheck these against the goal, then call "report", or "plan" for what is missing.`;
}
const call = {
  async plan({ tasks }, signal) {
    if (!Array.isArray(tasks) || !tasks.length || tasks.length > 12) throw new Error("give 1 to 12 tasks");
    const j = job(), kept = j.tasks.filter((x) => x.status !== "queued"), first = kept.reduce((n, x) => Math.max(n, +x.id.slice(1)), 0), id = (n) => `t${first + n}`;
    const next = tasks.map((x, i) => {
      const folder = path.resolve(x.folder || j.folder), after = (x.after ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= tasks.length);
      if (after.some((n) => n > i)) throw new Error(`task ${i + 1} can only come after tasks above it`);
      if (!gitLine(folder, "--show-toplevel") && x.role === "worker") throw new Error(`${folder} is not a git repo, so its changes could not be reviewed`);
      return { id: id(i + 1), title: String(x.title).slice(0, 120), brief: String(x.brief).slice(0, 6000), role: x.role, model: j.roles?.[x.role]?.model, folder, repo: path.basename(gitLine(folder, "--show-toplevel") ?? folder), after: after.map(id) };
    });
    commands.plan(space, { tasks: next, add: true });
    return crew(signal);
  },
  wait: (_a, signal) => crew(signal),
  async ask({ question, options }, signal) {
    const id = commands.ask(space, { from: who, text: question, options: (options ?? []).map((o) => ({ label: o.label, note: o.note, pick: o.suggested })) });
    if (who === "lead") commands.lead(space, { now: "Waiting for your answer" });
    const { word, out } = await until((j) => j.questions.find((q) => q.id === id)?.answer && commands.takeAnswer(space, { id }), signal);
    if (word) commands.closeQuestion(space, { id, text: word });
    return word ?? out;
  },
  async report(a) { commands.report(space, a); return "The person has the report. Stop here."; },
  async done(a) { commands.task(space, { id: who, status: "done", summary: a }); return "Recorded. Stop here."; },
};

// ---- MCP: one JSON message per line -------------------------------------------------------------
const write = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`), running = new Map();
readline.createInterface({ input: process.stdin }).on("line", async (raw) => {
  let m; try { m = JSON.parse(raw); } catch { return; }
  const { id, method, params } = m;
  if (method === "notifications/cancelled") return running.get(params?.requestId)?.abort();
  if (id === undefined) return;
  if (method === "initialize") return write({ id, result: { protocolVersion: params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "crew", version: "0.1.0" } } });
  if (method === "ping") return write({ id, result: {} });
  if (method === "tools/list") return write({ id, result: { tools: TOOLS } });
  if (method !== "tools/call") return write({ id, error: { code: -32601, message: `unknown method: ${method}` } });
  const stop = new AbortController(); running.set(id, stop);
  try {
    if (!TOOLS.some((x) => x.name === params?.name)) throw new Error(`unknown tool: ${params?.name}`);
    const miss = (TOOLS.find((x) => x.name === params.name).inputSchema.required ?? []).filter((k) => !params.arguments?.[k]?.length);
    if (miss.length) throw new Error(`missing: ${miss.join(", ")}`);
    const text = await call[params.name](params.arguments ?? {}, stop.signal);
    if (!stop.signal.aborted) write({ id, result: { content: [{ type: "text", text: String(text) }] } });
  } catch (e) { if (!stop.signal.aborted) write({ id, result: { isError: true, content: [{ type: "text", text: String(e.message ?? e) }] } }); }
  finally { running.delete(id); }
}).on("close", () => { for (const s of running.values()) s.abort(); setTimeout(() => process.exit(0), 1500).unref(); });
