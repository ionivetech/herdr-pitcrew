// A pretend agent: no AI, no tokens. It reports status like a real one (OSC 7501), uses crew.mjs, and reads what you send it.
//   node agent.mjs <space> <who> [delay ms]     who: "lead" or a task id; its script is in scenes.mjs
import fs from "fs"; import path from "path"; import readline from "readline"; import { execFileSync } from "child_process";
import { commands, update } from "../../mods/crew/crew.mjs";
import { langOf, openQuestions, stepLine, taskOf } from "../../mods/crew/model.js";
import { SCENES } from "./scenes.mjs";
const [space, who, asked, goal] = process.argv.slice(2), scene = asked === "custom" ? langOf(goal) ?? "en" : asked, S = SCENES[scene], me = who === "lead" ? S.lead : S.tasks.find((x) => x.id === who);
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), job = () => { const j = update(space, (_s, j) => structuredClone(j)); if (mine && j?.id !== mine) process.exit(0); return j; }; // a newer job took over
let mine = null;
const status = (s) => process.stdout.write(`\x1b]7501;state=${s}:app=claude-code\x07`);
const title = (s) => process.stdout.write(`\x1b]2;${s}\x07`);
// Whole words per line, two spaces in, at the terminal's width.
const wrap = (s) => { const w = Math.max(24, (process.stdout.columns || 80) - 4), out = [""]; for (const x of s.split(" ")) (out.at(-1) + " " + x).trim().length > w ? out.push(x) : (out[out.length - 1] = `${out.at(-1)} ${x}`.trim()); return out.join("\n  "); };
const dim = (s) => `\x1b[2m${s}\x1b[0m`, bold = (s) => `\x1b[1m${s}\x1b[0m`;
const say = (s) => console.log(`\n\x1b[36m●\x1b[0m ${wrap(s)}`), did = (s) => console.log(`  ${dim("⎿ " + s)}`), prompt = () => process.stdout.write(`\n${dim("›")} `);

title(who === "lead" ? "Lead" : me.title);
console.log(`${bold(who === "lead" ? "Lead" : me.title)}  ${dim(who === "lead" ? "opus · demo agent" : `${me.model} · demo agent`)}`);
if (goal ?? me.goal) console.log(`\n${dim("›")} ${wrap(goal ?? me.goal)}`);
const W = S.words ?? SCENES.en.words;
if (goal) say(W.look);
if (taskOf(who === "lead" ? null : job(), who)?.status === "done") { for (const s of me.steps) { say(stepLine(s)); if (s.out) did(s.out.split("\n").at(-1)); } say(me.summary.result); }
for (const l of me.log ?? []) l.startsWith("- ") ? did(l.slice(2)) : say(l);
let answered = null;
status("idle"); prompt();

// A long message arrives as several lines at once: wait for the last one.
let lines = [], timer;
readline.createInterface({ input: process.stdin }).on("line", (raw) => { lines.push(raw); clearTimeout(timer); timer = setTimeout(() => { const text = lines.join("\n").replace(/\x1b\[20[01]~/g, "").trim(); lines = []; if (text) heard(text); }, 150); });
async function heard(text) {
  if (answered && /^(Answer to|Jawaban untuk) "/.test(text)) return answered(text.split('": ').slice(1).join('": '));
  if (who === "lead" && /^(Plan approved|Rencana disetujui)/.test(text)) { status("working"); say(W.start); commands.lead(space, { now: "Waiting for the workers" }); status("idle"); return prompt(); }
  status("working"); await wait(1200);
  const w = SCENES[langOf(text) ?? (S.words ? scene : "en")].words, reply = who === "lead" ? w.noted : w.got; // in the language of the message
  commands.reply(space, { from: who, text: reply }); say(reply); status("idle"); prompt();
}

const report = (set) => commands.task(space, { id: who, ...set });
async function work() {
  while (job().plan !== "approved" || (me.after ?? []).some((id) => taskOf(job(), id)?.status !== "done")) await wait(1000);
  await wait(400 + Math.random() * 1500);
  status("working"); report({ status: "working", terminal: process.env.HC_TERMINAL_ID });
  let used = 21000;
  for (const s of me.steps) {
    if (s.ask) {
      commands.ask(space, { from: who, ...s.ask }); say(s.ask.text); status("idle"); prompt();
      const text = await new Promise((r) => { answered = r; }); answered = null;
      status("working"); say(`${W.choice}: ${text}`); continue;
    }
    commands.step(space, { id: who, kind: s.kind, text: s.text }); say(stepLine(s)); await wait(s.ms ?? 4000);
    for (const [file, body] of Object.entries(s.write ?? {})) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); }
    if (s.out || s.ok != null) commands.step(space, { id: who, out: s.out, ok: s.ok });
    if (s.out) did(s.out.split("\n").at(-1));
    used += 4000 + Math.round(Math.random() * 6000); report({ tokens: used });
  }
  report({ status: "done", tokens: used, summary: me.summary }); say(me.summary.result); status("done"); prompt();
}
async function lead() {
  for (;;) {
    await wait(1500); const j = job();
    if (!j || j.report || j.plan !== "approved") continue;
    const done = j.tasks.filter((x) => x.status === "done").length, now = openQuestions(j).length ? "A worker is waiting for your answer" : done < j.tasks.length ? "Waiting for the workers" : "Reading the summaries";
    if (j.lead.now !== now) commands.lead(space, { now });
    if (done === j.tasks.length) { status("working"); await wait(4000); commands.report(space, S.report); say(S.report.result); status("done"); prompt(); }
  }
}
// A job typed into the Crew panel: plan it, and start the workers once it is approved.
async function begin() {
  const cwd = process.cwd(), repo = path.basename(cwd);
  commands.job(space, { goal, terminal: process.env.HC_TERMINAL_ID }); commands.lead(space, { now: "Reading the project", tokens: 24000 }); mine = job().id;
  status("working"); await wait(3500); say(W.plan);
  commands.plan(space, { tasks: S.tasks.map(({ id, title, role, model, brief, after }) => ({ id, title, role, model, brief, after, repo, folder: cwd })) }); status("idle"); prompt();
  while (job().plan !== "approved") await wait(700);
  for (const x of S.tasks) execFileSync("hc", ["run", "--json", "--bg", "--no-notify", "--cwd", cwd, "--", process.execPath, process.argv[1], space, x.id, scene]);
}
if (!goal) mine = job()?.id ?? null;
if (who === "lead") { if (goal) await begin(); lead(); } else if (me.steps && taskOf(job(), who)?.status !== "done") work();
