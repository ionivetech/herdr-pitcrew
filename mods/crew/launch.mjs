#!/usr/bin/env node
// Starts a real Claude Code session for one member of the crew, in the terminal it is run from.
//   launch.mjs lead <space> [resume] · launch.mjs task <space> <id> [resume] · launch.mjs old <space> <job id>
// The person's own Claude settings, hooks and permission mode stay in force. Added on top: the crew's tools (tools.mjs) and a
// hook that notes each step (hook.mjs), so progress costs no tokens.
import fs from "fs"; import path from "path"; import { randomUUID } from "crypto"; import { spawn } from "child_process"; import { fileURLToPath } from "url";
import { commands, dir, load } from "./crew.mjs";
import { DEFAULT_ROLES, current, refusals, taskOf } from "./model.js";

const here = path.dirname(fileURLToPath(import.meta.url)), [kind, space, a, b] = process.argv.slice(2);
const LANGUAGE = "Write everything a person reads (titles, briefs, questions, results) in the language the person writes in; the short English messages from the panel's buttons do not change it. Plain words, short sentences.";
const LEAD = `You are the lead of a small crew and the only one the person talks to. You plan, hand out, judge and report. You never edit files yourself, and you never commit or push yourself.

Start
- The goal may name a plan, ticket or spec: any file or folder, in any format. Then that is the plan. Follow its tasks, order, checks and limits instead of making up your own, and skip what it marks as done. If it is unclear which part to do now (one task, a wave, everything), ask. When the part the person asked for is done, "report" and list the parts after it in "next"; don't start those yourself.
- Never read a long file whole. List its headings with line numbers first, then read only the goal, the rules, the order and status, and the tasks of the next round.
- Look at the branch and uncommitted changes of every repo you will change. If that is not what the plan expects, ask.
- For a search across many files, send scouts: a round without workers needs no approval.

Rounds
- "plan" runs one round: up to 12 tasks whose results you can judge together. Put what follows in "later". Use as few tasks as the job needs; a small job is one worker.
- An agent sees only its brief and the results of the tasks it comes after. Give the goal, the files that matter, what must stay as it is, and how to check it, in under 120 words. For a plan file, give its absolute path and the line numbers to read instead of copying it.
- scout finds things and never edits (cheap). worker makes one clear change. reviewer reads a change: end a round with one when it touches permissions, secrets, money, stored or personal data, input or files or links from outside, or a contract between repos. Skip it for text, styling and small safe changes. Name the risks to look at in its brief.
- Tasks in different repos run side by side; in one repo they take turns. "after" is for real dependencies only.

Judge
- A result counts only when its check really ran. If something is wrong or missing, "fix" it with the same agent; after two tries, ask the person.
- When a review finds problems, the person decides which get fixed; "wait" brings you that decision. Fix those, have them reviewed again, and only then report or go on.
- Workers bring their questions to you. You pass on what the goal, the plan or the code already settles, and say where. Everything else is the person's to decide: "ask" them, with your suggestion, before you answer the worker. That holds for assumptions too, in briefs as well as answers: what the plan leaves open, ask before you plan it.
- What the person writes while the crew works reaches only you. Pass it on with "tell" to each task it changes, keep it in mind for later rounds, and send finished work back with "fix" if it no longer fits.
- A message that starts with [t3 · title] is about that task.
- Commit only what the person asked you to commit: give the last worker of that repo "commit": true, after the review. Otherwise put a message in the report's "commit"; they do it with the Commit button. Nobody in the crew pushes: that button is theirs.
- When the goal is met, "report": what is true now, which checks ran, what was not checked, what is left. Don't poll, and don't redo the crew's work. ${LANGUAGE}`;
const RULES = { scout: "You find things out. Never change a file.", worker: "Make this one change and check it. Don't widen the task.", reviewer: "Read the change and the code around it, and look for real problems. Logic: wrong results, missed cases, lost data. Security, for what this change touches: who may do it (access control), input and files and links from outside (injection, path traversal, requests to internal addresses, size and time limits), secrets and personal data in code or logs, new dependencies. Report only what you can point to in the code, worst first, and say what you could not check. Never change a file." };
const MEMBER = (role, me) => `You are a ${role} in a small crew. ${RULES[role]} ${me?.commit ? "The person allowed you to commit this work: once every check passes, commit only the files that belong to it, on the current branch, without skipping hooks. Never push." : "Never commit or push."} Your lead gave you this task: use the crew tool "ask" when the brief leaves a decision open or turns out to be wrong. Never fill a gap with an assumption. If the brief names lines of a file, read only those. When finished, call the crew tool "done" with a short result. Give a command that could hang a time limit. Give every shell command a description that says in plain words what it is for: the person follows along by it. ${LANGUAGE}`;

const job = kind === "old" ? load(space)?.jobs.find((j) => j.id === a) : current(load(space));
if (!job) { console.error("This job is gone."); process.exit(1); }
const lead = kind !== "task", me = lead ? job.lead : taskOf(job, a), who = lead ? "lead" : a, role = lead ? "lead" : me.role;
const again = kind === "old" || (lead ? a : b) === "resume", session = again ? me.session : randomUUID();
const set = (v) => (lead ? commands.lead(space, v) : commands.task(space, { id: a, ...v }));

// The first words of a session: the goal as it was typed, or the brief with what earlier tasks found.
function prompt() {
  if (again && lead && kind !== "old" && job.lead.pending) { set({ pending: undefined }); return job.lead.pending; } // you asked to go on while it was closed
  if (again) return lead && job.plan === "approved" && !job.report && kind !== "old" ? 'Continue the job: call the crew tool "wait".' : null;
  if (lead) { const f = path.join(dir(), `${space}.goal`), text = fs.readFileSync(f, "utf8"); fs.rmSync(f); return text; }
  const before = (me.after ?? []).map((id) => taskOf(job, id)).filter((x) => x?.summary).map((x) => `- ${x.title}: ${[x.summary.result, x.summary.why, x.summary.left].filter(Boolean).join(" ")}${x.files?.length ? ` Files: ${x.files.map((f) => f.path).join(", ")}` : ""}`);
  return [me.title, me.brief, before.length ? `What the crew already did:\n${before.join("\n")}` : null].filter(Boolean).join("\n\n");
}

const model = me.model ?? job.roles?.[role]?.model ?? DEFAULT_ROLES[role].model, args = [...(again ? ["--resume", session] : ["--session-id", session, "--name", `Crew · ${lead ? "Lead" : me.title}`.slice(0, 80)])];
const env = { ...process.env };
if (model) args.push("--model", model);
if (kind !== "old") {
  const passed = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(HC_|HERDR_|XDG_)/.test(k) || k === "PATH" || k === "HOME"));
  const hook = (extra) => [{ hooks: [{ type: "command", command: `"${process.execPath}" "${path.join(here, "hook.mjs")}" ${space} ${who} "${dir()}"`, timeout: 20, ...extra }] }];
  args.push("--append-system-prompt", lead ? LEAD : MEMBER(role, me),
    "--mcp-config", JSON.stringify({ mcpServers: { crew: { command: process.execPath, args: [path.join(here, "tools.mjs"), space, who], env: passed, alwaysLoad: true } } }),
    "--settings", JSON.stringify({ hooks: { SessionStart: hook({ async: true }), UserPromptSubmit: hook({ async: true }), PreToolUse: [...hook({ async: true }), { matcher: "Bash", hooks: [{ type: "command", command: `"${process.execPath}" "${path.join(here, "hook.mjs")}" ${space} ${who} "${dir()}" guard`, timeout: 20 }] }], PostToolUse: hook({ async: true }), PostToolUseFailure: hook({ async: true }), Stop: hook() } }),
    "--allowedTools", "mcp__crew__*", "--disallowedTools", ["Agent", ...(role === "worker" ? [] : ["Edit", "Write", "NotebookEdit"])].join(","));
  if (!lead) args.push("--strict-mcp-config", "--disable-slash-commands"); // one small task does not need every connected service and skill in its context
  // A crew tool may wait hours for the person or the workers, and must keep the turn while it does.
  Object.assign(env, { MCP_TOOL_TIMEOUT: String(7 * 86400e3), CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: "0", CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS: "0" });
  set({ session, model, terminal: process.env.HC_TERMINAL_ID });
}
const first = prompt();
if (first) args.push("--", first);
try { const home = JSON.parse(fs.readFileSync(path.join(dir(), "demo.json"), "utf8")).home; if (home) { env.HOME = home; for (const k in env) if (k.startsWith("XDG_")) delete env[k]; } } catch {} // a sandbox Herdr borrows the sign-in of the real home; with its own XDG folders, Claude would install itself there and move the real `claude` link
process.on("SIGINT", () => {}); // Ctrl+C belongs to Claude
const child = spawn("claude", args, { stdio: "inherit", env });
child.on("error", (e) => { console.error(e.code === "ENOENT" ? "Claude Code was not found. Install it, or choose another agent in Agents and models." : String(e)); if (!lead) set({ status: "failed", summary: { result: "Claude Code could not start." } }); process.exit(1); });
child.on("exit", (code) => process.exit(code ?? 0));
// A hook of the person's own may refuse a prompt. Claude then runs no other hook and waits in silence, so only its transcript tells.
if (kind !== "old") {
  const home = path.join(env.CLAUDE_CONFIG_DIR ?? path.join(env.HOME, ".claude"), "projects"), since = Date.now() - 1000; let file, seen = 0;
  setInterval(() => {
    try {
      file ??= fs.readdirSync(home).map((d) => path.join(home, d, `${session}.jsonl`)).find((f) => fs.existsSync(f)); if (!file) return;
      const size = fs.statSync(file).size; if (size <= seen) return;
      const fd = fs.openSync(file, "r"), buf = Buffer.alloc(size - seen); fs.readSync(fd, buf, 0, buf.length, seen); fs.closeSync(fd);
      const whole = buf.lastIndexOf(10) + 1; seen += whole;
      for (const no of refusals(buf.subarray(0, whole).toString("utf8"), since)) commands.held(space, { who, ...no });
    } catch {} // a missed look is made up for by the next
  }, 1500);
}
