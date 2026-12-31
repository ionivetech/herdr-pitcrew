// Pure logic, shared by the panel, the CLI and the tests: no Herdr imports here.
export const ROLES = ["lead", "scout", "worker", "reviewer"];
export const ROLE_INFO = {
  lead: { name: "Lead", does: "Plans the work, splits it, reads the summaries" },
  scout: { name: "Scout", does: "Finds code and reads logs, never edits" },
  worker: { name: "Worker", does: "Makes one clear change and checks it" },
  reviewer: { name: "Reviewer", does: "Reads the final diff when a change is risky" },
};
export const DEFAULT_ROLES = {
  lead: { agent: "claude", model: "opus" }, scout: { agent: "claude", model: "haiku" },
  worker: { agent: "claude", model: "sonnet" }, reviewer: { agent: "claude", model: "opus" },
};
// "claude-opus-5-6" reads as "Opus 5.6". A name it does not know stays as it is.
const FAMILIES = ["fable", "opus", "sonnet", "haiku"];
const version = (id) => { const x = /claude-(fable|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id ?? ""); return x && { family: x[1], n: +x[2] * 100 + +(x[3] ?? 0), name: `${cap(x[1])} ${x[2]}${x[3] ? `.${x[3]}` : ""}` }; };
export const modelName = (id) => version(id)?.name ?? (FAMILIES.includes(id) ? cap(id) : id ?? "");
// Claude Code's choices: each family's newest (the alias, and what it means today), then every exact version.
// `pinned`: the versions the person's own settings give an alias.
export function claudeModels(ids, pinned = {}) {
  const all = ids.map((id) => ({ id, ...version(id) })).filter((x) => x.name).sort((a, b) => FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family) || b.n - a.n);
  return [...FAMILIES.map((f) => ({ id: f, name: `Newest ${cap(f)}`, now: modelName(pinned[f] ?? all.find((x) => x.family === f)?.id) })), ...all.map(({ id, name }) => ({ id, name }))];
}
export const AT_ONCE = 3, MOST = 8; // agents running at the same time in one job
export const KEEP_JOBS = 20, KEEP_MS = 14 * 86400e3;

export function parse(text) {
  try { const s = JSON.parse(text); return s && Array.isArray(s.jobs) ? s : null; } catch { return null; }
}
export const current = (s) => s?.jobs?.[s.jobs.length - 1] ?? null;
// The newest job always stays; older ones go after 20 jobs or 14 days.
export const prune = (jobs, now) => jobs.slice(-KEEP_JOBS).filter((j, i, a) => i === a.length - 1 || now - (j.ended ?? j.started) < KEEP_MS);
// A worker's question goes to the lead, which answers it or asks the person itself.
export const openQuestions = (job) => (job?.questions ?? []).filter((q) => !q.answer && q.to !== "lead");
export const leadQuestions = (job) => (job?.questions ?? []).filter((q) => !q.answer && q.to === "lead");
// A long plan runs in rounds. What matters now: this round, and anything older that is not over.
export const nowTasks = (job) => (job?.tasks ?? []).filter((x) => (x.round ?? 1) === (job.round ?? 1) || !x.ended);
// A round goes by the name the plan gives it ("Wave 3"), and what comes next by the start of its line.
export const jobName = (job) => job.title ?? plain(firstLine(job.goal));
// Without a name it goes by its first task: a bare "Round 3" reads like the plan's own "Wave 3", which it need not be.
export const roundName = (job, n = job.round ?? 1) => { const list = job.tasks.filter((x) => (x.round ?? 1) === n); return job.names?.[n] ?? (list.length ? `${list[0].title}${list.length > 1 ? ` and ${list.length - 1} more` : ""}` : "This round"); };
export const roundShort = (job) => { const s = job.names?.[job.round ?? 1]?.split(/[:：–—]/)[0].trim(); return s && s.length <= 32 ? s : ""; };
export const nextName = (job) => { const s = /^[^:：–—(]+/.exec(job?.later?.[0] ?? "")?.[0].trim(); return s && s.length <= 24 ? s : "Next round"; };
// What the lead answered a worker without asking the person, this round. It needs a source for that, and the person may see it differently.
export const decisions = (job) => (job?.questions ?? []).filter((q) => q.by === "lead" && q.basis !== "person" && nowTasks(job).some((x) => x.id === q.from));
export const reviewers = (job, round = job.round ?? 1) => job.tasks.filter((x) => x.role === "reviewer" && (x.round ?? 1) === round);
// What the person wrote that the lead has read and not answered.
export const unanswered = (job) => (job?.talk ?? []).filter((m) => m.from === "you" && m.to === "lead" && !m.unread && !m.reply && !m.settled);
// A review that found something worth fixing is not the end of a round: the person says what gets fixed. Only small things wait for nobody.
export const serious = (list) => (list ?? []).filter((f) => f.level === "high").length;
export const openFindings = (job) => nowTasks(job).filter((x) => x.role === "reviewer" && x.ended && !x.decided && x.summary?.findings?.some((f) => f.level !== "low"));
export const foundLine = (list) => `${plural(list.length, "problem")}${serious(list) ? `, ${serious(list)} serious` : ""}`;
export const planWaits = (job) => job?.plan === "proposed";
export const taskOf = (job, id) => (job?.tasks ?? []).find((x) => x.id === id) ?? null;
// A task with an open question needs the person, whatever its worker last reported.
export const taskState = (job, task) => (openQuestions(job).some((q) => q.from === task.id || q.about === task.id) || openFindings(job).some((x) => x.id === task.id) ? "blocked" : task.status);
export function counts(job) {
  const c = { total: 0, done: 0, working: 0, blocked: 0, queued: 0, failed: 0 };
  for (const x of job?.tasks ?? []) { c.total++; c[taskState(job, x)]++; }
  return c;
}
export const changes = (job) => (job?.tasks ?? []).reduce((a, x) => ({ add: a.add + (x.add ?? 0), del: a.del + (x.del ?? 0) }), { add: 0, del: 0 });
export const tokens = (job) => (job?.lead?.tokens ?? 0) + (job?.tasks ?? []).reduce((n, x) => n + (x.tokens ?? 0), 0);

// Everything waiting for the person, oldest first. `states`: {spaceId: state}.
export function needs(states) {
  const out = [];
  for (const [space, s] of Object.entries(states)) {
    const job = current(s);
    if (!job || job.finished) continue;
    if (planWaits(job)) out.push({ kind: "plan", space, at: job.planned ?? job.started, text: `Plan ready: ${plural(job.tasks.filter((x) => x.status === "queued").length, "task")}`, commits: job.tasks.some((x) => x.status === "queued" && x.commit), role: "lead" });
    for (const x of openFindings(job)) out.push({ kind: "findings", space, at: x.ended, text: `Review found ${foundLine(x.summary.findings)}`, task: x.id, role: "reviewer" });
    for (const q of openQuestions(job)) out.push({ kind: "question", space, at: q.at, text: q.text, q, role: taskOf(job, q.from)?.role ?? "lead" });
  }
  return out.sort((a, b) => a.at - b.at);
}
// What a worker did, in its own order. `icon` is a file in icons/.
export const KINDS = { read: { verb: "Read", now: "Reading", icon: "file" }, search: { verb: "Searched", now: "Searching", icon: "scout" }, edit: { verb: "Edited", now: "Editing", icon: "pencil" }, run: { verb: "Ran", now: "Running", icon: "terminal" }, note: { verb: "", icon: "bulb" }, };
// `busy`: the step a worker is on right now ("Editing a.ts"), else one it finished ("Edited a.ts").
export const stepLine = (s, busy) => { const k = KINDS[s?.kind] ?? KINDS.note; return !s ? "" : s.cmd ? s.text : `${(busy && k.now) || k.verb} ${s.kind === "run" ? command(s.text) : plain(s.text)}`.trim(); };
// A step that takes long says so: a stuck command looks like any other otherwise.
export const lasting = (s, now) => (s && !s.end && s.ok == null && now - s.at > 120e3 ? ` · for ${age(now - s.at)}` : "");
// Text for reading: a long path by its last two names, and no confidentiality label in front (the file keeps it).
const tidy = (s) => String(s ?? "").replace(/(?<![\w:/.])(?:~|\/(?:Users|home|private|tmp|var))(?:\/[^\s"':;,()`]+){3,}/g, (p) => p.split("/").slice(-2).join("/"));
export const readable = (s) => tidy(s).replace(/^\W*(PUBLIC|INTERNAL|CONFIDENTIAL|RESTRICTED)\b[\s.:\])*-]*/, "").trim();
export const plain = (s) => tidy(s).replace(/`|\*\*/g, "");
const sentence = /^.{20,}?[.!?](?=\s|$)/s;
// A result in one line: its first sentence.
export const gist = (s) => { const x = plain(readable(s)); return sentence.exec(x)?.[0] ?? x; };
// The start of a long text: whole sentences up to `most` signs, and no list. "" when the text is short enough to show as it is.
export function opening(s, most) {
  const x = plain(readable(s)); if (x.length <= most && !/\n\s*([-*]|\d+[.)])\s/.test(x)) return "";
  const flat = x.split(/\n\s*\n|\n\s*(?:[-*]|\d+[.)])\s/).find((p) => p.trim().length > 20)?.replace(/\s+/g, " ").trim() ?? x.replace(/\s+/g, " "), first = sentence.exec(flat)?.[0] ?? flat;
  if (first.length > most) return `${first.slice(0, most).replace(/\s+\S*$/, "")}…`;
  let out = first; for (const m of flat.slice(first.length).matchAll(/.+?[.!?](?=\s|$)/gs)) { if (out.length + m[0].length > most) break; out += m[0]; }
  return out;
}
// A bare command without its setup (cd, variables): what is left says what it does.
export function command(s) {
  let x = String(s).trim();
  for (let i = 0; i < 6; i++) x = x.replace(/^(?:cd\s+\S+|export\s+\w+=(?:"[^"]*"|'[^']*'|\S*?)|\w+=(?:"[^"]*"|'[^']*'|\S*?))\s*(?:&&|;|\n)\s*/, "").replace(/^rtk (proxy )?/, "");
  return plain(firstLine(x));
}
const LOOKS = /^(cat|sed -n|head|tail|ls|grep|rg|find|wc|nl|for)\b/, looks = (s) => s.kind === "run" && !s.cmd && LOOKS.test(command(s.text));
// How a round runs: each entry is what goes on at the same time. For tasks that started, that is what really overlapped; for the rest,
// what will: a task waits for the ones it comes after, and workers in one repo take turns.
export function stages(all) {
  const ran = [], tasks = all.filter((x) => !x.started);
  for (const x of all.filter((y) => y.started).sort((a, b) => a.started - b.started)) { const g = ran.at(-1); g?.every((y) => (y.ended ?? Infinity) > x.started) ? g.push(x) : ran.push([x]); }
  const at = new Map(), out = [], here = new Set(tasks.map((x) => x.id));
  for (const [i, x] of tasks.entries()) {
    let n = Math.max(0, ...(x.after ?? []).filter((id) => here.has(id)).map((id) => (at.get(id) ?? -1) + 1));
    while (x.role === "worker" && tasks.slice(0, i).some((y) => y.role === "worker" && y.repo === x.repo && at.get(y.id) === n)) n++;
    at.set(x.id, n); (out[n] ??= []).push(x);
  }
  return [...ran, ...out.filter(Boolean)];
}
// Why a queued task has not started.
export function waitsFor(job, x) {
  const before = (x.after ?? []).map((id) => taskOf(job, id)).filter((y) => y && y.status !== "done"), turn = x.role === "worker" && job.tasks.find((y) => y !== x && y.role === "worker" && y.repo === x.repo && (y.status === "working" || (y.status === "queued" && job.tasks.indexOf(y) < job.tasks.indexOf(x))));
  return before.length ? `Starts after "${before[0].title}"${before.length > 1 ? ` and ${before.length - 1} more` : ""}` : turn ? `Takes its turn in ${x.repo}` : "Starts as soon as there is room";
}
// Many small steps as a few readable lines: neighbours of one sort become one ("Read 6 files"), a failure and the step going on
// now stand alone, and anything else (a question, a message) passes through. Works oldest or newest first.
const SORT = { read: "look", search: "look", edit: "edit", run: "run" };
export function chapters(list) {
  const out = [];
  for (const s of list) {
    const sort = looks(s) ? "look" : SORT[s.kind], last = out.at(-1);
    if (!sort || s.live || s.cmd || (s.ok === false && sort !== "look")) out.push(s);
    else if (last?.sort === sort && last.who === s.who) last.steps.push(s);
    else out.push({ sort, who: s.who, at: s.at, steps: [s] });
  }
  return out.map((g) => (g.sort && g.steps.length === 1 ? g.steps[0] : g));
}
export function chapterTitle({ sort, steps }) {
  const of = (kind) => [...new Set(steps.filter((s) => s.kind === kind).map((s) => s.text))], name = (p) => p.slice(p.lastIndexOf("/") + 1);
  if (sort === "run") return `Ran ${plural(steps.length, "command")}`;
  if (sort === "edit") { const f = of("edit"); return `Edited ${f.length > 2 ? plural(f.length, "file") : f.map(name).join(" and ")}`; }
  const r = of("read"), q = of("search").length, looked = q ? `searched ${q === 1 ? "once" : `${q} times`}` : "";
  return !r.length ? cap(looked) || "Looked through the code" : `Read ${r.length > 2 ? plural(r.length, "file") : r.map(name).join(" and ")}${q ? `, ${looked}` : ""}`;
}
// Everything that happened in a job, newest first: {at, who (a task id, "lead" or "you"), kind, text, out?, ok?, task?}.
export function activity(job) {
  const out = [{ at: job.started, who: "you", kind: "say", text: job.goal }];
  if (job.planned) out.push({ at: job.planned, who: "lead", kind: "plan", text: `Planned ${plural(job.tasks.length, "task")}` });
  if (job.approved) out.push({ at: job.approved, who: "you", kind: "yes", text: "Approved the plan" });
  for (const x of job.tasks) {
    for (const s of x.steps ?? []) out.push({ ...s, who: x.id });
    if (x.ended) out.push({ at: x.ended, who: x.id, kind: x.status === "failed" ? "failed" : "done", text: x.summary?.result ?? cap(x.status) });
    if (x.decided) out.push({ at: x.decided.at, who: "you", kind: "yes", text: x.decided.fix.length ? `Asked to fix ${x.decided.fix.length} of ${plural(x.summary?.findings?.length ?? 0, "problem")}` : "Left the problems from the review as they are" });
  }
  for (const r of job.reports ?? []) out.push({ at: r.at, who: "lead", kind: "done", text: r.result });
  for (const q of job.questions) { out.push({ at: q.at, who: q.from, kind: "ask", to: q.to ?? "you", open: !q.answer && q.to !== "lead", text: q.text, q }); if (q.answer) out.push({ at: q.answered, who: q.by ?? "you", kind: "say", to: q.from, text: q.answer, of: q.id }); }
  for (const m of job.talk ?? []) out.push({ at: m.at, who: m.from, kind: "say", to: m.to, text: m.text, reply: m.reply });
  if (job.report) out.push({ at: job.ended, who: "lead", kind: "done", text: job.report.result });
  return out.map((x, i) => [x, i]).sort(([a, i], [b, j]) => b.at - a.at || j - i).map(([x]) => x);
}
// A long goal is known by its first line.
export const firstLine = (s) => s.split("\n", 1)[0];
// Only workers change anything, so only their tasks wait for you to accept them.
export const toAccept = (job) => (job?.tasks ?? []).filter((x) => x.role === "worker" && x.status === "done" && !x.accepted);
// The repos a job changed, one entry each: [{root, repo, add, del, tasks}].
export function repos(job) {
  const out = new Map();
  for (const x of job?.tasks ?? []) if (x.files?.length) { const r = out.get(x.root) ?? { root: x.root, repo: x.repo, add: 0, del: 0, tasks: [] }; r.add += x.add; r.del += x.del; r.tasks.push(x); out.set(x.root, r); }
  return [...out.values()];
}
export function clock(ms) { const d = new Date(ms), p = (n) => String(n).padStart(2, "0"); return `${p(d.getHours())}:${p(d.getMinutes())}`; }
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
// Command output can carry secrets and personal data; they are masked before anything is saved. Same rules as Sidekick's.
export function mask(text) {
  return String(text ?? "")
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[private key masked]")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+\/=-]{8,}/g, "$1 ***")
    .replace(/\b(eyJ[\w-]{8,}\.[\w-]+\.[\w-]+|sk-[\w-]{12,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|xox[abpr]-[\w-]{10,})/g, "***")
    .replace(/(:\/\/)[^/@\s:]+:[^/@\s]+@/g, "$1***@")
    .replace(/((?:authorization|token|secret|passw(?:or)?d|pwd|api[-_]?key|cookie|session(?:[-_]?id)?|signature|private[-_]?key)[\w-]*["']?\s*[:=]\s*["']?)(?!\*\*\*|Bearer |Basic |\{\{|\$)[^\s"'&,;]+/gi, "$1***")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "[email]")
    .replace(/(?<![\w.])(\+\d[\d -]{8,16}\d|\d{10,17})(?![\w.])/g, "[number]");
}
// The prompts a hook refused, in lines of a Claude Code transcript: what was sent, and the first line of why not.
export const refusals = (text, since = 0) => text.split("\n").filter((l) => l.includes("operation blocked by hook")).flatMap((l) => {
  try { const d = JSON.parse(l), [, why, prompt] = /^UserPromptSubmit operation blocked by hook:?\s*([\s\S]*?)\n+\s*Original prompt: ?([\s\S]*)$/.exec(d.content ?? "") ?? []; return d.type === "system" && prompt && Date.parse(d.timestamp) >= since ? [{ reason: firstLine(why), prompt }] : []; } catch { return []; }
});
// `git status --porcelain --branch` as {branch, changed, ahead}; null when the folder is no repo.
export function repoState(text) {
  const [head, ...files] = (text ?? "").split("\n").filter(Boolean);
  return head?.startsWith("## ") ? { branch: /^## (?:No commits yet on )?(.+?)(?:\.\.\.|$)/.exec(head)[1], changed: files.length, ahead: Number(/\[ahead (\d+)/.exec(head)?.[1] ?? 0) } : null;
}
// An agent's state in words: "Working for 3m", "Finished 5m ago".
export function agentState(status, ms) {
  const t = ms == null ? "" : age(ms), now = t === "now";
  return status === "working" ? (t && !now ? `Working for ${t}` : "Working") : status === "blocked" ? "Waiting for you" : status === "done" ? (!t || now ? "Just finished" : `Finished ${t} ago`) : t && !now ? `Idle for ${t}` : "Idle";
}
export function headline(job) {
  if (!job) return null;
  if (job.finished) return "Finished";
  const c = counts(job);
  if (planWaits(job)) return "Plan waiting for you";
  const open = openQuestions(job).length;
  if (open) return `${open} waiting for you`;
  if (openFindings(job).length) return "Review waiting for you";
  if (job.report) return toAccept(job).length ? `${plural(toAccept(job).length, "task")} to accept` : job.later?.length ? `${nextName(job)} is next` : "Finished";
  if (c.working) return `${c.working} working`;
  return c.failed ? `${c.failed} failed` : "Getting started";
}
export function age(ms) {
  const m = Math.floor(Math.max(0, ms) / 60000);
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}
export const short = (n) => (n < 1000 ? String(n) : n < 1e6 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(1)}M`);
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");

// How long a job stood still for the person: from the moment something waits for them until nothing does. Called on every change, so
// two things waiting at once count once. After the last report nothing is being held up, so that wait counts only if the job goes on.
export function clockWait(job, now) {
  if (job?.waited == null) return; // a job from before this was kept
  const waits = !job.finished && Boolean(job.report || planWaits(job) || openQuestions(job).length || openFindings(job).length);
  if (waits) job.turn ??= job.report ? job.ended ?? now : now;
  else if (job.turn) { if (!(job.finished && job.report)) job.waited += Math.max(0, now - job.turn); delete job.turn; }
}
export const masked = (r) => JSON.parse(JSON.stringify(r), (k, v) => (typeof v === "string" && !["id", "space"].includes(k) ? mask(v) : v));
const redone = (x) => x.fixes > 0 || x.status === "failed";
// A job in numbers and its reports, for the summary and the history. It outlives the job itself, which goes after two weeks.
export function record(job, space) {
  const all = job.tasks ?? [], found = all.flatMap((x) => x.summary?.findings ?? []), use = {};
  for (const [role, x] of [["lead", job.lead ?? {}], ...all.map((y) => [y.role, y])]) if (x.tokens || x.cached) { const k = `${role} ${x.ran ?? x.model ?? "?"}`, u = (use[k] ??= { role, model: x.ran ?? x.model ?? "?", tokens: 0, cached: 0, tasks: 0, redone: 0 }); u.tasks += role === "lead" ? 0 : 1; u.redone += redone(x) ? 1 : 0; u.tokens += x.tokens ?? 0; u.cached += x.cached ?? 0; }
  const said = [...(job.reports ?? []), ...(job.report ? [{ ...job.report, round: job.round ?? 1 }] : [])], rounds = [...new Set(all.map((x) => x.round ?? 1))].sort((x, y) => x - y);
  return { id: job.id, space, name: jobName(job).slice(0, 120), started: job.started, ended: job.finished ?? job.ended ?? null, finished: job.finished ?? null, repos: [...new Set(all.map((x) => x.repo).filter(Boolean))],
    tasks: all.length, done: all.filter((x) => x.status === "done").length, redone: all.filter(redone).length, time: Math.max(0, (job.ended ?? job.finished ?? Date.now()) - job.started), waited: job.waited == null ? null : job.waited + (job.turn && !job.report ? Math.max(0, Date.now() - job.turn) : 0), worked: all.reduce((n, x) => n + (x.started && x.ended ? x.ended - x.started : 0), 0),
    files: new Set(all.flatMap((x) => (x.files ?? []).map((f) => `${x.root}/${f.path}`))).size, ...changes(job), found: found.length, serious: serious(found), fixed: all.reduce((n, x) => n + (x.decided?.fix?.length ?? 0), 0), asked: (job.questions ?? []).filter((q) => q.from === "lead").length,
    use: Object.values(use), rounds: rounds.map((n) => ({ name: roundName(job, n), tasks: all.filter((x) => (x.round ?? 1) === n).length, done: all.filter((x) => (x.round ?? 1) === n && x.status === "done").length, result: said.findLast((r) => r.round === n)?.result ?? all.filter((x) => (x.round ?? 1) === n).findLast((x) => x.role === "worker" && x.summary)?.summary.result ?? "" })), left: job.report?.left ?? "", later: job.later ?? [] };
}
export const spent = (list, by) => { const out = new Map(); for (const u of list.flatMap((r) => r.use)) { const x = out.get(u[by]) ?? { key: u[by], tokens: 0, cached: 0, tasks: 0, redone: 0 }; x.tasks += u.tasks; x.redone += u.redone; x.tokens += u.tokens; x.cached += u.cached; out.set(u[by], x); } return [...out.values()].sort((a, b) => b.tokens - a.tokens); };
export const total = (list, key) => list.reduce((n, r) => n + (r[key] ?? 0), 0);
// Tokens over time, each job on the day (or, over all time, the month) it ended. `days`: 7, 30 or 0 for everything.
export function buckets(list, days, now) {
  const at = (r) => r.ended ?? now, d = new Date(now), start = (i) => (days ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - i) : new Date(d.getFullYear(), d.getMonth() - i, 1));
  return Array.from({ length: days || 12 }, (_, k) => { const i = (days || 12) - 1 - k, from = start(i), to = start(i - 1), mine = list.filter((r) => at(r) >= from && at(r) < to); return { at: +from, jobs: mine.length, tokens: spent(mine, "role").reduce((n, x) => n + x.tokens, 0) }; });
}
export const since = (days, now) => { const d = new Date(now); return days ? +new Date(d.getFullYear(), d.getMonth(), d.getDate() - days + 1) : 0; };
export const span = (ms) => { const m = ms > 0 ? Math.max(1, Math.round(ms / 60000)) : 0; return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`; };
export const day = (ms) => new Date(ms).toDateString().split(" ").slice(1, 3).reverse().map((x) => x.replace(/^0/, "")).join(" ");
// The summary as Markdown, to paste into a ticket or a pull request.
export function reportText(job) {
  const r = masked(job), use = spent([r], "model"), left = [r.left, ...r.later].filter(Boolean), list = (title, rows) => (rows.length ? `\n## ${title}\n${rows.join("\n")}\n` : ""), flat = (s) => String(s).replace(/\s*\n\s*/g, " ").trim();
  return `# ${flat(r.name)}\n\n${[`- Tasks: ${r.done} of ${r.tasks} done${r.redone ? `, ${r.redone} redone` : ""}`, r.repos.length ? `- Repos: ${r.repos.join(", ")}` : "", `- Changes: ${plural(r.files, "file")}, +${r.add} −${r.del} lines`, `- Time: ${span(r.time)}${r.waited ? `, ${span(r.waited)} of it waiting for a person` : ""}`,
    `- Review: ${r.found ? `${plural(r.found, "problem")} found, ${r.serious} serious, ${r.fixed} sent to be fixed` : "no problems noted"}`, `- AI used: ${short(use.reduce((n, x) => n + x.tokens, 0))} new tokens${use.length ? ` (${use.map((x) => `${x.key === "?" ? "unknown model" : modelName(x.key)} ${short(x.tokens)}`).join(", ")})` : ""}`].filter(Boolean).join("\n")}\n`
    + list("What was done", r.rounds.map((x) => `- **${flat(x.name)}**${x.done < x.tasks ? ` (${x.done} of ${x.tasks} tasks)` : ""}${x.result ? `: ${flat(x.result)}` : ""}`)) + list("Still to do", left.map((x) => `- ${flat(x)}`));
}
