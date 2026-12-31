#!/usr/bin/env node
// Starts a real Claude Code session for one member of the crew, in the terminal it is run from.
//   launch.mjs lead <space> [resume] · launch.mjs task <space> <id> [resume] · launch.mjs old <space> <job id>
// The person's own Claude settings, hooks and permission mode stay in force. Added on top: the crew's tools (tools.mjs) and a
// hook that notes each step (hook.mjs), so progress costs no tokens.
import fs from "fs"; import path from "path"; import { randomUUID } from "crypto"; import { spawnSync } from "child_process"; import { fileURLToPath } from "url";
import { commands, dir, load } from "./crew.mjs";
import { DEFAULT_ROLES, current, taskOf } from "./model.js";

const here = path.dirname(fileURLToPath(import.meta.url)), [kind, space, a, b] = process.argv.slice(2);
const LANGUAGE = "Write everything a person reads (titles, briefs, questions, results) in the language the person writes in. Plain words, short sentences.";
const LEAD = `You are the lead of a small crew. You plan and judge; you never edit files yourself, and you never commit or push.
1. Read just enough of the project to plan well.
2. Call the crew tool "plan". Each task goes to a fresh agent that sees only its brief and the results of the tasks it comes after, so a brief must stand alone: the goal, the files that matter, what must stay as it is, how to check it. Keep it under 120 words, and leave out what the agent sees by opening the file. Use as few tasks as the job needs; a small job is one worker task.
   Roles: scout finds things and never edits (cheap). worker makes one clear change. reviewer reads a change when a mistake would be costly.
   "plan" shows the plan to the person, runs the crew after approval, and returns when they are done. Don't poll, and don't redo their work.
3. If a result is wrong or missing, call "plan" again with only the extra tasks. Then call "report".
Use "ask" only for a decision that is the person's to make. ${LANGUAGE}`;
const RULES = { scout: "You find things out. Never change a file.", worker: "Make this one change and check it. Don't widen the task.", reviewer: "Read the change and look for real problems: wrong logic, lost data, security. Never change a file." };
const MEMBER = (role) => `You are a ${role} in a small crew. ${RULES[role]} Never commit or push. Use the crew tool "ask" only for a decision that is the person's to make. When finished, call the crew tool "done" with a short result. ${LANGUAGE}`;

const job = kind === "old" ? load(space)?.jobs.find((j) => j.id === a) : current(load(space));
if (!job) { console.error("This job is gone."); process.exit(1); }
const lead = kind !== "task", me = lead ? job.lead : taskOf(job, a), who = lead ? "lead" : a, role = lead ? "lead" : me.role;
const again = kind === "old" || (lead ? a : b) === "resume", session = again ? me.session : randomUUID();
const set = (v) => (lead ? commands.lead(space, v) : commands.task(space, { id: a, ...v }));

// The first words of a session: the goal as it was typed, or the brief with what earlier tasks found.
function prompt() {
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
  args.push("--append-system-prompt", lead ? LEAD : MEMBER(role),
    "--mcp-config", JSON.stringify({ mcpServers: { crew: { command: process.execPath, args: [path.join(here, "tools.mjs"), space, who], env: passed, alwaysLoad: true } } }),
    "--settings", JSON.stringify({ hooks: { SessionStart: hook({ async: true }), UserPromptSubmit: hook({ async: true }), PreToolUse: hook({ async: true }), PostToolUse: hook({ async: true }), PostToolUseFailure: hook({ async: true }), Stop: hook() } }),
    "--allowedTools", "mcp__crew__*", "--disallowedTools", ["Agent", ...(role === "worker" ? [] : ["Edit", "Write", "NotebookEdit"])].join(","));
  if (!lead) args.push("--strict-mcp-config", "--disable-slash-commands"); // one small task does not need every connected service and skill in its context
  // A crew tool may wait hours for the person or the workers, and must keep the turn while it does.
  Object.assign(env, { MCP_TOOL_TIMEOUT: String(7 * 86400e3), CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: "0", CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS: "0" });
  set({ session, model, terminal: process.env.HC_TERMINAL_ID });
}
const first = prompt();
if (first) args.push("--", first);
try { const home = JSON.parse(fs.readFileSync(path.join(dir(), "demo.json"), "utf8")).home; if (home) env.HOME = home; } catch {} // a sandbox Herdr borrows the sign-in of the real home
process.on("SIGINT", () => {}); // Ctrl+C belongs to Claude
const r = spawnSync("claude", args, { stdio: "inherit", env });
if (r.error) { console.error(r.error.code === "ENOENT" ? "Claude Code was not found. Install it, or choose another agent in Agents and models." : String(r.error)); if (!lead) set({ status: "failed", summary: { result: "Claude Code could not start." } }); process.exit(1); }
process.exit(r.status ?? 0);
