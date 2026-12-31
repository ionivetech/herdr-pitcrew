#!/usr/bin/env node
// The one writer of a space's crew file. The panel calls it for the person, agents call it for themselves.
//   crew.mjs <command> <space> '<json>'
//   person: answer {id, text} · say {to, text} · approve {} · accept {ids, on} · files {id}
//   agents: job {goal, terminal} · plan {tasks} · task {id, ...} · step {id, kind, text} then step {id, out, ok}
//           ask {from, text, options?} · reply {from, text} · lead {...} · report {result, ...}
import fs from "fs"; import os from "os"; import path from "path"; import { execFileSync } from "child_process"; import { pathToFileURL } from "url";
import { claudeModels, langOf, mask, stepLine, parse, prune, current, taskOf } from "./model.js";

export const dir = () => path.join(process.env.HERDR_APP_HOME ?? path.join(os.homedir(), ".config/herdr-app"), "data", "crew");
const fail = (m) => { throw new Error(m); };
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Several agents report at once: a lock folder makes each read-change-write whole.
export function update(space, change) {
  if (!/^[\w-]+$/.test(space ?? "")) fail("bad space id");
  fs.mkdirSync(dir(), { recursive: true });
  const file = path.join(dir(), `${space}.json`), lock = `${file}.lock`;
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== "EEXIST") throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10000) { fs.rmdirSync(lock); continue; } } catch {}
      if (i > 200) fail("the crew file is busy");
      nap(25);
    }
  }
  try {
    const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : '{"v":1,"jobs":[]}';
    const state = parse(text) ?? fail(`${file} is not readable; nothing was changed`);
    const out = change(state, current(state));
    state.jobs = prune(state.jobs, Date.now());
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 1)); fs.renameSync(`${file}.tmp`, file);
    return out;
  } finally { fs.rmdirSync(lock); }
}
const send = (terminal, text) => execFileSync("hc", ["send", terminal, text], { stdio: ["ignore", "pipe", "pipe"], timeout: 20000 });
export const load = (space) => { try { return parse(fs.readFileSync(path.join(dir(), `${space}.json`), "utf8")); } catch { return null; } };
// An agent waiting inside a crew tool picks messages up there; any other gets them typed into its terminal.
const listens = (job, who) => { const pid = job.waits?.[who]; try { return Boolean(pid) && process.kill(pid, 0); } catch { return false; } };
const read = (space) => update(space, (_s, job) => structuredClone(job) ?? fail("no job in this space"));
const need = (job) => job ?? fail("no job in this space");
const line = (s, n = 600) => String(s ?? "").trim().slice(0, n);

// Messages the panel writes for the person, in the language they gave the job in.
const WORDS = {
  en: { approve: "Plan approved. Start the work.", answer: (q, a) => `Answer to "${q}": ${a}` },
  id: { approve: "Rencana disetujui. Silakan mulai.", answer: (q, a) => `Jawaban untuk "${q}": ${a}` },
};
const words = (job) => WORDS[job.lang] ?? WORDS.en;
const STEPS = 80, FILES = 200, TALK = 60;
const talk = (j, from, to, text, at = Date.now()) => { (j.talk ??= []).push({ at, from, to, text: line(mask(text), 4000) }); j.talk = j.talk.slice(-TALK); };
export const gitLine = (folder, ...a) => { try { return execFileSync("git", ["rev-parse", ...a], { cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null; } catch { return null; } };

// File names that hold secrets by convention (Sidekick's list): they are never copied into git's store, only counted.
const SECRET = [/^\.env(\.(?!(example|sample|template|dist)$).+)?$/, /^\.(envrc|dev\.vars|npmrc|netrc|pgpass|secrets)$/, /^id_(rsa|dsa|ecdsa|ed25519)(?!.*\.pub$)/, /\.(pem|key|p12|pfx|p8|jks|keystore|tfvars|tfvars\.json)$/, /^kubeconfig(\..+)?$/,
  /^(secrets?|credentials?|passwords?|client_secret[\w.-]*)(\.(json|ya?ml|toml|ini|env|txt|csv|properties|xml|conf|cfg))?$/, /service[-_]?account[\w.-]*\.json$/, /^token(\.(json|txt))?$/];
const isSecret = (p) => SECRET.some((re) => re.test(path.basename(p).toLowerCase()));

// The working tree as a git tree (tracked and new files), through a throwaway copy of the index: the repo's own index, branches
// and stash stay as they are. Comparing two of these says what one task changed, whatever was there before it.
export function snapshot(folder) {
  const git = (env, ...a) => execFileSync("git", ["-c", "core.fsmonitor=false", "-c", "core.quotepath=false", ...a], { cwd: folder, encoding: "utf8", env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "ignore"], timeout: 60000, maxBuffer: 3e7 });
  let tmp;
  try {
    const root = git({}, "rev-parse", "--show-toplevel").trim(), dir = git({}, "rev-parse", "--absolute-git-dir").trim();
    const hidden = [...new Set([(gitLine(root, "HEAD") ? git({}, "diff", "--name-only", "-z", "HEAD") : git({}, "ls-files", "-z", "--full-name", root)), git({}, "ls-files", "-o", "--exclude-standard", "-z", "--full-name", root)].join("").split("\0"))].filter((p) => p && isSecret(p));
    tmp = path.join(dir, `crew-index-${process.pid}-${Date.now()}`);
    if (fs.existsSync(path.join(dir, "index"))) fs.copyFileSync(path.join(dir, "index"), tmp);
    const env = { GIT_INDEX_FILE: tmp };
    git(env, "-C", root, "add", "-A", "--", ".", ...hidden.map((p) => `:(exclude,literal)${p}`));
    return { tree: git(env, "write-tree").trim(), hidden };
  } catch { return null; } finally { if (tmp) fs.rmSync(tmp, { force: true }); }
}
// What changed between two trees, asked of git and not of the agent.
export function changed(root, base, end) {
  const git = (...a) => execFileSync("git", ["-c", "core.quotepath=false", "diff", "--no-renames", "-z", ...a, base, end], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000, maxBuffer: 3e7 });
  const states = new Map(), parts = git("--name-status").split("\0");
  for (let i = 0; i + 1 < parts.length; i += 2) states.set(parts[i + 1], parts[i]);
  return git("--numstat").split("\0").filter(Boolean).slice(0, FILES).map((l) => { const [add, del, ...p] = l.split("\t"), file = p.join("\t"); return { path: file, add: +add || 0, del: +del || 0, st: states.get(file) ?? "M" }; });
}
// A finished task keeps its last tree, so work done after it is not counted as its own.
const facts = (x, last = false) => {
  if (x.role !== "worker" || !x.root || !x.base || (x.ended && x.end && !last)) return null;
  try { const now = snapshot(x.root); if (!now) return null; const files = changed(x.root, x.base, now.tree); return { end: now.tree, hidden: now.hidden.length, files, add: files.reduce((n, f) => n + f.add, 0), del: files.reduce((n, f) => n + f.del, 0) }; } catch { return null; }
};

export const commands = {
  // The message goes first: a question only counts as answered once its agent has the answer.
  answer(space, { id, text, by }, deliver = send) {
    const job = read(space), q = job.questions.find((x) => x.id === id) ?? fail("no such question"), say = line(text, 40000) || fail("empty answer");
    if (q.answer) fail("already answered");
    const at = Date.now(); // before the agent acts on it
    const there = listens(job, q.from);
    if (!there) deliver(taskOf(job, q.from)?.terminal ?? job.lead.terminal, words(job).answer(line(q.text, 120), say));
    update(space, (_s, j) => { Object.assign(j.questions.find((x) => x.id === id), { answer: line(mask(say), 4000), answered: at, ...(by ? { by } : {}), ...(there ? { raw: say } : {}) }); });
  },
  // `about`: the task on screen, so "fix this" means something to the lead.
  say(space, { to, text, about }, deliver = send) {
    const job = read(space), lang = langOf(text ?? ""), at = Date.now();
    const x = taskOf(job, about), say = (x ? `[${x.id} · ${x.title}] ` : "") + (line(text, 40000) || fail("empty message")), there = listens(job, to);
    if (!there) deliver((to === "lead" ? job.lead : taskOf(job, to))?.terminal ?? fail("that agent is not running"), say);
    update(space, (_s, j) => { talk(j, "you", to, text, at); if (x) j.talk.at(-1).about = x.id; if (there) j.talk.at(-1).unread = say; if (lang) j.lang = lang; });
  },
  // `all`: later rounds start without asking. `ask` below takes that back.
  approve(space, { all } = {}, deliver = send) {
    const job = read(space);
    if (job.plan !== "proposed") fail("no plan is waiting");
    if (!listens(job, "lead")) deliver(job.lead.terminal, words(job).approve + (job.lead.session ? ' Call the crew tool "wait".' : ""));
    update(space, (_s, j) => { j.plan = "approved"; j.approved = Date.now(); if (all) j.auto = true; });
  },
  auto(space, { on }) { update(space, (_s, j) => { need(j).auto = Boolean(on); }); },
  accept(space, { ids, on }) { update(space, (_s, j) => { for (const id of ids) (taskOf(need(j), id) ?? fail("no such task")).accepted = on ? Date.now() : null; }); },
  files(space, { id }) {
    const x = taskOf(read(space), id) ?? fail("no such task"), now = facts(x);
    if (now && (now.end !== x.end || now.hidden !== x.hidden)) update(space, (_s, j) => { Object.assign(taskOf(j, id), now); });
  },
  // A job for a real lead. The goal waits, as typed, in a private file until launch.mjs hands it over; the crew file keeps a masked copy.
  start(space, { goal, folder, roles, atOnce }) {
    commands.job(space, { goal, folder, roles, atOnce });
    fs.writeFileSync(path.join(dir(), `${space}.goal`), String(goal), { mode: 0o600 });
  },
  // The models each agent on this computer offers, as {agent: [{id, name, now?}]}. Only names leave these files.
  // shortcut: both lists are the agents' own caches, not a documented interface; without them the panel still takes a typed name.
  models() {
    const json = (...p) => { try { return JSON.parse(fs.readFileSync(path.join(...p), "utf8")); } catch { return null; } };
    const home = json(dir(), "demo.json")?.home ?? os.homedir(), set = json(home, ".claude/settings.json")?.env ?? {};
    const pinned = Object.fromEntries(["fable", "opus", "sonnet", "haiku"].map((f) => [f, set[`ANTHROPIC_DEFAULT_${f.toUpperCase()}_MODEL`]]).filter(([, v]) => v));
    console.log(JSON.stringify({
      claude: claudeModels(Object.keys(json(home, ".claude.json")?.additionalModelCostsCache ?? {}), pinned),
      codex: (json(home, ".codex/models_cache.json")?.models ?? []).filter((x) => x.visibility === "list").map((x) => ({ id: x.slug, name: x.display_name ?? x.slug })),
    }));
  },
  waits(space, { who, pid }) { update(space, (_s, j) => { if (j) { (j.waits ??= {})[who] = pid; if (!pid) delete j.waits[who]; } }); },
  // What the person wrote to an agent that is waiting, once.
  inbox(space, { who }, any = true) {
    if (!any) return null;
    return update(space, (_s, j) => { const mine = (j?.talk ?? []).filter((m) => m.unread && m.to === who), text = mine.map((m) => m.unread).join("\n\n"); for (const m of mine) delete m.unread; return text || null; });
  },
  // The answer as you wrote it goes to the agent once; the file keeps a masked copy.
  takeAnswer(space, { id }) { return update(space, (_s, j) => { const q = j?.questions.find((x) => x.id === id), text = q?.raw ?? q?.answer ?? null; if (q) delete q.raw; return text; }); },
  closeQuestion(space, { id, text }) { update(space, (_s, j) => { const q = j?.questions.find((x) => x.id === id); if (q && !q.answer) Object.assign(q, { answer: line(mask(text), 4000), answered: Date.now() }); }); },
  job(space, { goal, terminal, folder, roles, atOnce }) {
    // Only the newest job keeps its steps and files; older ones keep the goal and the report.
    update(space, (s) => { for (const j of s.jobs) for (const x of j.tasks ?? []) { delete x.steps; delete x.files; } s.jobs.push({ id: `j${Date.now()}`, goal: line(mask(goal), 8000), lang: langOf(goal ?? "") ?? "en", started: Date.now(), folder, roles, atOnce, lead: { terminal }, plan: null, tasks: [], questions: [] }); });
  },
  // `add` keeps the tasks that already started, and replaces the ones still waiting.
  plan(space, { tasks, auto, add, later }) {
    update(space, (_s, j) => { if (add && need(j).tasks.some((x) => x.status !== "queued" && (x.round ?? 1) === (j.round ?? 1))) j.round = (j.round ?? 1) + 1;
      j.later = (later ?? []).slice(0, 40).map((s) => line(mask(s), 160)); need(j).tasks = (add ? j.tasks.filter((x) => x.status !== "queued") : []).concat(tasks.map((x, i) => ({ id: `t${i + 1}`, status: "queued", ...x, round: j.round ?? 1 }))); delete j.report; delete j.ended; j.plan = auto ? "approved" : "proposed"; j.planned = Date.now(); });
  },
  task(space, { id, ...set }) {
    const old = taskOf(read(space), id) ?? fail("no such task"), folder = set.folder ?? old.folder;
    if (folder && !old.root) Object.assign(set, { root: gitLine(folder, "--show-toplevel"), base: set.base ?? old.base ?? (((set.role ?? old.role) === "worker" && snapshot(folder)?.tree) || gitLine(folder, "HEAD")) });
    const over = set.status === "done" || set.status === "failed", real = facts({ ...old, ...set, ended: over ? null : set.status ? null : old.ended }, over);
    update(space, (_s, j) => {
      const x = taskOf(need(j), id) ?? fail("no such task"), now = Date.now();
      if (set.status === "working") { x.started ??= now; delete x.ended; delete x.accepted; delete x.told; }
      if (set.status === "done" || set.status === "failed") { x.ended = now; delete x.now; }
      Object.assign(x, set, real);
    });
  },
  // The lead has read these results.
  told(space, { ids }) { update(space, (_s, j) => { for (const id of ids) { const x = taskOf(need(j), id); if (x) x.told = true; } }); },
  // Back to the same agent, which still knows the task. Twice at most: after that a person should look.
  fix(space, { id, text }, deliver = send) {
    const job = read(space), x = taskOf(job, id) ?? fail("no such task"), say = line(text, 6000) || fail("say what is wrong");
    if (x.status === "working" || x.status === "queued") fail(`${id} is not finished yet`);
    if ((x.fixes ?? 0) >= 2) fail(`${id} was already sent back twice: ask the person how to go on`);
    const rest = job.tasks.slice(job.tasks.indexOf(x) + 1);
    if (x.role === "worker" && job.tasks.some((y) => y !== x && y.role === "worker" && y.root && y.root === x.root && (y.status === "working" || (rest.includes(y) && y.started)))) fail(`another worker changed ${x.repo} after ${id}: plan a new task instead`);
    deliver(x.terminal ?? fail(`${id} has no terminal: plan a new task instead`), say);
    update(space, (_s, j) => { const y = taskOf(j, id); Object.assign(y, { status: "working", fixes: (y.fixes ?? 0) + 1 }); for (const k of ["summary", "ended", "accepted", "told"]) delete y[k]; delete j.report; delete j.ended; talk(j, "lead", id, text); });
  },
  // `kind` and `text` open a step; `out` and `ok` finish the newest one.
  // Tool calls overlap, so theirs carry a `key`, and `end` once they are over.
  step(space, { id, key, kind, text, out, ok, end }) {
    update(space, (_s, j) => {
      const x = taskOf(need(j), id) ?? fail("no such task"), steps = (x.steps ??= []);
      let last = key && steps.find((s) => s.key === key);
      if (text && !last) { steps.push({ at: Date.now(), ...(key ? { key } : {}), kind, text: line(mask(text), 400) }); x.now = line(mask(text), 160); }
      last ??= steps.at(-1); if (last && end) last.end = true;
      if (last && out != null) last.out = line(mask(out), 600);
      if (last && ok != null) last.ok = Boolean(ok);
      if (steps.length > STEPS) x.dropped = (x.dropped ?? 0) + steps.splice(0, steps.length - STEPS).length;
    });
  },
  ask(space, { from, text, options, to, about }) {
    return update(space, (_s, j) => { const id = `q${Date.now()}${need(j).questions.length}`; j.questions.push({ id, from, ...(to ? { to } : {}), ...(about ? { about } : {}), text: line(text), options: (options ?? []).slice(0, 4), at: Date.now() }); return id; });
  },
  reply(space, { from, text }) { update(space, (_s, j) => talk(need(j), from, "you", text)); },
  lead(space, { step, ...set }) { update(space, (_s, j) => { Object.assign(need(j).lead, set, step ? { now: line(mask(stepLine(step, true)), 160) } : {}); }); },
  report(space, set) { update(space, (_s, j) => { need(j).report = set; j.ended = Date.now(); delete j.lead.now; delete j.waits; }); },
};

if (import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1] ?? "/")).href) {
  const [cmd, space, json] = process.argv.slice(2);
  try { (Object.hasOwn(commands, cmd ?? "") ? commands[cmd] : fail(`unknown command: ${cmd}`))(space, JSON.parse(json ?? "{}")); }
  catch (e) { console.error(String(e.stderr || e.message).trim()); process.exit(1); }
}
