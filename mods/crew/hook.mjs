#!/usr/bin/env node
// Claude Code calls this on each tool use and at the end of a turn: hook.mjs <space> <who> <crew data folder>, the event as JSON on stdin.
// It writes the steps you see in Crew. Nothing here reaches the model, except one reminder when a task ends without a result.
import fs from "fs"; import path from "path";
import { current, leadQuestions, taskOf, unanswered } from "./model.js";

const [space, who, data, guard] = process.argv.slice(2);
process.env.HERDR_APP_HOME = path.resolve(data, "../.."); // a hook does not always get the terminal's own environment
const { commands, load } = await import("./crew.mjs");
const e = JSON.parse(fs.readFileSync(0, "utf8")), i = e.tool_input ?? {}, lead = who === "lead";
// The person commits and pushes, or allows one task to commit by approving a plan that says so. Rules in a prompt can be forgotten; this one cannot.
if (guard) {
  const git = (verb) => new RegExp(`\\bgit\\b(\\s+-\\S+(\\s+[^-\\s]\\S*)?)*\\s+${verb}\\b`).test(i.command ?? ""), may = taskOf(current(load(space)), who)?.commit;
  const no = git("push") ? "Crew agents do not push. The person does that from the Git panel." : !git("commit") ? null : !may ? "This task may not commit. The person does that after review, with Commit in the Crew or Git panel. Finish the rest and say so in your result."
    : /\s--no-verify\b|\bcommit\b[^|;&"']*\s-n\b/.test(i.command) ? "Commit without skipping the repo's hooks." : null;
  if (no) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: no } }));
  process.exit(0);
}
const job = current(load(space)), me = lead ? job?.lead : taskOf(job, who);
if (!me || (me.session && e.session_id && e.session_id !== me.session && e.hook_event_name !== "SessionStart")) process.exit(0); // another session, or a job that is gone
const rel = (p) => { const r = path.relative(e.cwd ?? "", p ?? ""); return r && !r.startsWith("..") ? r : p ?? ""; };
const STEP = { Read: () => ["read", rel(i.file_path)], Grep: () => ["search", `${i.pattern}${i.path ? ` in ${rel(i.path)}` : ""}`], Glob: () => ["search", i.pattern], Edit: () => ["edit", rel(i.file_path)], Write: () => ["edit", rel(i.file_path)], NotebookEdit: () => ["edit", rel(i.notebook_path)], Bash: () => (i.description ? ["run", i.description, String(i.command ?? "")] : ["run", String(i.command ?? "")]), WebSearch: () => ["search", `the web for ${i.query}`], WebFetch: () => ["read", i.url], Skill: () => ["read", `the ${i.skill} skill`], ToolSearch: () => null };
const tail = (s) => String(s ?? "").trim().split("\n").slice(-12).join("\n").slice(-600);

// Tokens this session added (input, cache writes and output, each message once); what was read back from the cache is kept apart.
function usage(file) {
  const seen = new Map(); let ran;
  try { for (const l of fs.readFileSync(file, "utf8").split("\n")) { if (!l.includes('"usage"')) continue; try { const m = JSON.parse(l).message; if (m?.usage) { seen.set(m.id, m.usage); if (m.model?.startsWith("claude-")) ran = m.model; } } catch {} } } catch { return {}; }
  let tokens = 0, cached = 0;
  for (const u of seen.values()) { tokens += (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0); cached += u.cache_read_input_tokens ?? 0; }
  return seen.size ? { tokens, cached, ...(ran ? { ran } : {}) } : {}; // `ran`: the exact model, where the choice may only say "opus"
}

const lines = (file, from = 0) => { try { return fs.readFileSync(file, "utf8").split("\n").slice(from).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); } catch { return []; } };
// Whether the lead had read these words when it spoke: the end of a turn that began before them answers something else.
function heard(file, text) {
  const start = text.replace(/\s+/g, " ").slice(0, 60), all = lines(file, -400), at = all.findLastIndex((l) => (l.type === "user" || l.type === "attachment") && JSON.stringify(l.message?.content ?? l.attachment ?? "").replace(/\\n|\s+/g, " ").includes(JSON.stringify(start).slice(1, -1)));
  return at >= 0 && all.slice(at).some((l) => l.type === "assistant" && l.message?.content?.some?.((c) => c.type === "text"));
}

const name = e.tool_name ?? "";
if (e.hook_event_name === "SessionStart") { if (e.session_id && e.session_id !== me.session) lead ? commands.lead(space, { session: e.session_id }) : commands.task(space, { id: who, session: e.session_id }); }
else if (e.hook_event_name === "UserPromptSubmit") {
  if (!lead && me.status === "done") commands.task(space, { id: who, status: "working" }); // you asked for a fix
}
else if (e.hook_event_name === "Stop") {
  const used = usage(e.transcript_path);
  if (lead) {
    commands.lead(space, { ...used, now: undefined });
    // With no crew at work, the lead just says its answer: it belongs in the panel, where you asked.
    if (e.last_assistant_message && unanswered(job).length && heard(e.transcript_path, unanswered(job).at(-1).text)) commands.tell(space, { reply: e.last_assistant_message });
    if (!e.stop_hook_active && !job.report && (job.tasks.some((x) => x.status === "working") || leadQuestions(job).length)) console.log(JSON.stringify({ decision: "block", reason: 'The crew is still at work: call the crew tool "wait".' }));
  }
  else if (me.status !== "working" || leadQuestions(job).some((q) => q.from === who)) commands.task(space, { id: who, ...used });
  else if (!e.stop_hook_active && !me.summary) console.log(JSON.stringify({ decision: "block", reason: 'Call the crew tool "done" with a short result.' }));
  else commands.task(space, { id: who, ...used, status: "done", summary: me.summary ?? { result: String(e.last_assistant_message ?? "Finished without a result.").slice(0, 600) } });
} else if (name && !name.startsWith("mcp__crew__")) {
  if (!lead && me.status === "failed") commands.task(space, { id: who, status: "working", summary: undefined }); // given up on too early: it is at work
  const made = STEP[name] ? STEP[name]() : ["run", name.replace(/^mcp__/, "").replaceAll("__", " ")];
  if (made) {
    const [kind, text, cmd] = made, end = e.hook_event_name !== "PreToolUse", failed = e.hook_event_name === "PostToolUseFailure", r = e.tool_response;
    if (lead) commands.lead(space, { step: { kind, text, cmd } });
    else commands.step(space, { id: who, key: e.tool_use_id, kind, text, cmd, end, ...(failed ? { ok: false, out: tail(e.error) } : end && kind === "run" ? { ok: true, out: tail(typeof r === "string" ? r : [r?.stdout, r?.stderr].filter(Boolean).join("\n")) } : {}) });
  }
}
