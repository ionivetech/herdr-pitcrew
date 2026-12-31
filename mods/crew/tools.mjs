#!/usr/bin/env node
// The crew's tools, as an MCP server over stdio: tools.mjs <space> <who>. One runs beside each agent.
// "plan" does the managing without a model: it waits for approval, starts each task when its turn comes, and returns the results.
import path from "path"; import readline from "readline"; import { execFileSync } from "child_process"; import { fileURLToPath } from "url";
import { commands, gitLine, load } from "./crew.mjs";
import { AT_ONCE, MOST, current, leadQuestions, openFindings, planWaits, taskOf, unanswered } from "./model.js";

const here = path.dirname(fileURLToPath(import.meta.url)), [space, who] = process.argv.slice(2);
const job = () => current(load(space)) ?? {}, mine = job().id, nap = (ms) => new Promise((r) => setTimeout(r, ms));
const str = (description) => ({ type: "string", description }), list = (items, description) => ({ type: "array", items, description });
const obj = (properties, required) => ({ type: "object", properties, required });
const ID = str("Its id, such as t3");
const ASK = (description, more) => ({ name: "ask", description: `${description} Offer 2 to 4 options when you can.`, inputSchema: obj({ question: str("One clear question"), ...more, options: list(obj({ label: str("Short answer"), note: str("What it means, in a few words"), suggested: { type: "boolean" } }, ["label"]), "Answers to pick from") }, ["question"]) });
const RESULT = { result: str("What works now that did not before, in one or two short sentences for someone who does not read code. No file, function or package names: the panel lists the files"), tests: str("Which checks really ran and how they went, in one or two short sentences. Say so if something could not be checked"), left: str("What still has to happen, if anything, in one or two short sentences") };
const PARTS = "one short line each, starting with the plan's own name for it, such as \"Wave 3: limits per pod\"";
const REVIEW = { security: str("Which security risks you checked in this change, and how each turned out. Never quote a secret's value"), findings: list(obj({ level: { type: "string", enum: ["high", "medium", "low"] }, text: str("What can go wrong, in one plain sentence under 160 characters that someone who does not read code understands"), detail: str("The rest, for whoever fixes it: the cause, an example, the suggested fix"), where: str("file:line") }, ["level", "text"]), "Every real problem, worst first. Empty if there is none") };
const role = who === "lead" ? "lead" : taskOf(job(), who)?.role;
const TOOLS = who === "lead" ? [
  { name: "plan", description: "Run one round of tasks: show it to the person, start it after approval, and return the results. Call it again for the next round; it replaces tasks that have not started. A round without workers changes nothing, so it starts at once.", inputSchema: obj({ job: str("A short name for the whole job, under 60 characters"), name: str("This round's name: the plan's own, such as \"Wave 2\", with a few words on what it brings. A round of fixes says so: \"Fixes for Wave 2\""), tasks: list(obj({ title: str("What it achieves, under 60 characters"), brief: str("Everything the agent needs to know"), role: { type: "string", enum: ["scout", "worker", "reviewer"] }, commit: { type: "boolean", description: "Only when the person asked for a commit: this worker may commit in its repo once its checks pass. The person sees and approves it. Never for a push" }, folder: str("Absolute path of another repo, if not this one"), after: list({ type: "integer" }, "Numbers of the tasks in this list (from 1) that must finish first") }, ["title", "brief", "role"])), later: list({ type: "string" }, `What the plan has after this round, also what the person did not ask for yet: ${PARTS}`) }, ["tasks"]) },
  { name: "wait", description: "Go on waiting for the plan, after you were interrupted or the person wrote something.", inputSchema: obj({}) },
  ASK("Ask the person, and wait for the answer.", { task: str("Id of the task it is about, if any") }),
  { name: "answer", description: "Answer a worker that asked you something, then go on waiting. Only pass on what is already settled: by the goal, the plan, the code, or the person. If none of them settles it, \"ask\" the person first; never decide it yourself.", inputSchema: obj({ task: ID, text: str("The answer"), basis: { type: "string", enum: ["goal", "plan", "code", "person"], description: "What settles it. person: they answered your question about it" }, source: str("Where exactly it says so, such as \"PLAN.md line 88\" or \"types.go: ErrScan\". The person sees this") }, ["task", "text", "basis", "source"]) },
  { name: "tell", description: "Answer what the person wrote while the crew works, then go on waiting. They read your answer in the panel, not in your terminal. Pass it on to every running or queued task it changes; they do not see it otherwise.", inputSchema: obj({ reply: str("To the person, one to three short sentences. If they asked something, answer it. If they want something, say what you do with it"), tasks: list(ID, "Ids of the running or queued tasks it concerns"), text: str("What those agents should do differently, as a clear instruction") }, ["reply"]) },
  { name: "fix", description: "Send a finished task back to the same agent, which still knows it, and wait for the new result. Twice at most per task.", inputSchema: obj({ task: ID, text: str("What is wrong, and how to tell that it is right") }, ["task", "text"]) },
  { name: "report", description: "Finish the job with a report for the person.", inputSchema: obj({ ...RESULT, commit: str("A commit message for the change, one line"), next: list({ type: "string" }, `What the plan still has after this, even if the person did not ask for it yet: ${PARTS}. The person can go on with one click`) }, ["result"]) },
] : [ASK("Ask the lead, and wait for the answer.", {}), { name: "done", description: "Finish this task with a short result. It ends your work, and only what you put in here is read: call it once, when everything is checked.", inputSchema: obj({ ...RESULT, why: str("The reason behind the main choice"), ...(role === "reviewer" ? { ...REVIEW, result: str("The verdict in one sentence. Each problem goes in findings, not here") } : {}) }, role === "worker" ? ["result", "tests"] : role === "reviewer" ? ["result", "security"] : ["result"]) }];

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
// Only Herdr saying so counts: a look that times out on a busy computer says nothing about the agent.
const ended = (t) => { try { return JSON.parse(execFileSync("hc", ["get", t, "--json"], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "ignore"] })).state !== "live"; } catch (e) { return e.status === 3; } }; // 3: no such terminal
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
  if (busy.length || openFindings(j).length) return null; // a review with problems waits for the person
  const news = j.tasks.filter((x) => !x.told); // only what the lead has not read: a long job stays cheap
  commands.told(space, { ids: news.filter((x) => x.ended).map((x) => x.id) });
  if (!news.length) return "Nothing new: every task is finished, and you have read the results.";
  return news.map((x) => `${x.id}. ${x.title} [${x.status === "queued" ? "not started: a task before it failed" : x.status}]${x.summary ? `\n   ${["result", "why", "tests", "security", "left"].filter((k) => x.summary[k]).map((k) => `${k}: ${x.summary[k]}`).concat((x.summary.findings ?? []).map((f) => `${f.level}: ${f.text}${f.detail ? ` ${f.detail}` : ""}${f.where ? ` (${f.where})` : ""}`)).join("\n   ")}` : ""}${x.files?.length ? `\n   files in ${x.repo}: ${x.files.slice(0, 20).map((f) => `${f.path} +${f.add} -${f.del}`).join(", ")}${x.files.length > 20 ? ` and ${x.files.length - 20} more` : ""}` : ""}`).join("\n");
}
const said = (word) => `The person wrote:\n${word}\n\n`;
async function crew(signal) {
  if (!planWaits(job())) commands.close(space);
  commands.lead(space, { now: planWaits(job()) ? "Waiting for your approval" : "Waiting for the workers" });
  const { word, out } = await until(async (j) => { const q = leadQuestions(j)[0]; if (q) return { q }; if (!planWaits(j)) { const now = openFindings(j).length && !j.tasks.some((x) => x.status === "working") ? "Waiting for your decision on the review" : "Waiting for the workers"; if (j.lead.now !== now) { if (j.lead.now === "Waiting for your approval") commands.close(space); commands.lead(space, { now }); } } return turn(j); }, signal, 1000);
  if (word) return said(word) + (planWaits(job()) ? 'The plan is not approved yet. If it should change, call "plan" with the new list; it replaces the tasks that have not started. If not, "tell" the person.' : `The crew is still at work: ${job().tasks.filter((x) => ["working", "queued"].includes(x.status)).map((x) => `${x.id} "${x.title}" ${x.status}`).join(", ") || "no task is open"}. Answer the person with "tell", and pass it on to the tasks it changes. If they asked something, look it up first (a task's terminal: hc read <address>).`);
  if (out.q) {
    commands.lead(space, { now: "Answering a worker" });
    return `${out.q.from} "${taskOf(job(), out.q.from)?.title}" asks you:\n${out.q.text}${out.q.options.length ? `\nOptions: ${out.q.options.map((o) => `${o.label}${o.note ? ` (${o.note})` : ""}`).join("; ")}` : ""}\n\nAnswer it with "answer" from the goal, the plan or the code. If the decision is the person's, "ask" them first.`;
  }
  commands.lead(space, { now: "Reading the results" });
  const verdict = commands.verdicts(space);
  if (verdict) return `${out}\n\n${verdict}`;
  return `${out}\n\nCheck these against the goal. Then "fix" what is wrong, "plan" the next round, or "report".`;
}
const call = {
  async plan({ tasks, later, name, job: title }, signal) {
    if (!Array.isArray(tasks) || !tasks.length || tasks.length > 12) throw new Error("give 1 to 12 tasks");
    const j = job(), kept = j.tasks.filter((x) => x.status !== "queued"), first = kept.reduce((n, x) => Math.max(n, +x.id.slice(1)), 0), id = (n) => `t${first + n}`;
    const next = tasks.map((x, i) => {
      const folder = path.resolve(x.folder || j.folder), after = (x.after ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= tasks.length);
      if (after.some((n) => n > i)) throw new Error(`task ${i + 1} can only come after tasks above it`);
      if (!gitLine(folder, "--show-toplevel") && x.role === "worker") throw new Error(`${folder} is not a git repo, so its changes could not be reviewed`);
      return { id: id(i + 1), title: String(x.title).slice(0, 120), brief: String(x.brief).slice(0, 6000), role: x.role, model: j.roles?.[x.role]?.model, folder, repo: path.basename(gitLine(folder, "--show-toplevel") ?? folder), after: after.map(id), ...(x.commit && x.role === "worker" ? { commit: true } : {}) };
    });
    commands.plan(space, { tasks: next, later, name, title, add: true, auto: (j.auto && !next.some((x) => x.commit)) || next.every((x) => x.role !== "worker") }); // a commit is always approved by the person
    return crew(signal);
  },
  wait(_a, signal) {
    const word = unanswered(job()).at(-1);
    if (word && !planWaits(job())) throw new Error(`the person wrote "${word.text.slice(0, 200)}" and has no answer yet: use "tell" first`);
    return crew(signal);
  },
  async answer({ task, text, basis, source }, signal) {
    const q = leadQuestions(job()).find((x) => x.from === task);
    if (!q) throw new Error(`${task} has no open question`);
    if (!["goal", "plan", "code", "person"].includes(basis)) throw new Error('say what settles it: goal, plan, code or person. If nothing does, "ask" the person');
    if (basis === "person" && !job().questions.some((x) => x.from === "lead" && x.answer) && !(job().talk ?? []).some((m) => m.from === "you")) throw new Error('the person was not asked about this yet: use "ask" first');
    commands.answer(space, { id: q.id, text, by: "lead", basis, source });
    return crew(signal);
  },
  async tell({ reply, tasks, text }, signal) { commands.tell(space, { reply, tasks, text }); return crew(signal); },
  async fix({ task, text }, signal) { commands.fix(space, { id: task, text }); return crew(signal); },
  async ask({ question, options, task }, signal) {
    const id = commands.ask(space, { from: who, ...(who === "lead" ? { about: taskOf(job(), task)?.id } : { to: "lead" }), text: question, options: (options ?? []).map((o) => ({ label: o.label, note: o.note, pick: o.suggested })) });
    if (who === "lead") commands.lead(space, { now: "Waiting for your answer" });
    const { word, out } = await until((j) => j.questions.find((q) => q.id === id)?.answer && commands.takeAnswer(space, { id }), signal);
    if (word) commands.closeQuestion(space, { id, text: word });
    return word ?? out;
  },
  async report(a) {
    if (job().tasks.some((x) => x.status === "working") || leadQuestions(job()).length) throw new Error('workers are still busy: call "wait"');
    if (openFindings(job()).length) throw new Error('the review found problems and the person has not decided what to fix: call "wait"');
    commands.report(space, a); return "The person has the report. Stop here.";
  },
  async done(a) {
    if ((a.result ?? "").length > 500) throw new Error("result is too long: two plain sentences for the person. Problems go in findings, checks in tests, what is left in left");
    if (a.findings?.some((f) => f.text.length > 220)) throw new Error("a finding's text is too long: one plain sentence, and the rest in detail");
    commands.task(space, { id: who, status: "done", summary: a }); return "Recorded. Stop here."; },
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
