// node extras/crew.test.mjs — the crew file and its rules (no Herdr needed).
import assert from "assert/strict"; import fs from "fs"; import os from "os"; import path from "path"; import { execFile, execFileSync } from "child_process"; import { fileURLToPath } from "url"; import { promisify } from "util";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "crew-")); process.env.HERDR_APP_HOME = home;
const here = path.dirname(fileURLToPath(import.meta.url)), cli = path.join(here, "../mods/crew/crew.mjs");
const { commands: c, update } = await import(cli); const m = await import("../mods/crew/model.js");
const state = () => m.parse(fs.readFileSync(path.join(home, "data/crew/s1.json"), "utf8")), job = () => m.current(state());
try {
  c.job("s1", { goal: "Goal", terminal: "t1" });
  c.plan("s1", { tasks: [{ title: "A", role: "worker", terminal: "t2" }, { title: "B", role: "worker" }] });
  assert.equal(m.needs({ s1: state() })[0].kind, "plan");
  assert.throws(() => c.approve("s1", {}, () => { throw new Error("gone"); })); assert.equal(job().plan, "proposed", "a failed send approves nothing");
  const sent = []; c.approve("s1", {}, (...a) => sent.push(a)); assert.equal(job().plan, "approved"); assert.equal(sent[0][0], "t1");
  c.task("s1", { id: "t1", status: "working" }); c.ask("s1", { from: "t1", text: "Which?", options: [{ label: "X" }] });
  assert.equal(m.taskState(job(), job().tasks[0]), "blocked"); assert.equal(m.headline(job()), "1 waiting for you");
  const id = job().questions[0].id;
  assert.throws(() => c.answer("s1", { id, text: "X" }, () => { throw new Error("gone"); })); assert.equal(m.openQuestions(job()).length, 1, "a failed send keeps the question open");
  assert.throws(() => c.answer("s1", { id, text: "  " }, () => {}));
  c.answer("s1", { id, text: "X" }, (...a) => sent.push(a)); assert.equal(sent[1][0], "t2", "the answer goes to the worker that asked");
  assert.throws(() => c.answer("s1", { id, text: "Y" }, () => {}), /already/);
  assert.throws(() => c.say("s1", { to: "t2", text: "hi" }, () => {}), /not running/);
  await Promise.all(Array.from({ length: 12 }, (_, i) => promisify(execFile)(process.execPath, [cli, "ask", "s1", JSON.stringify({ from: "lead", text: `q${i}` })])));
  assert.equal(job().questions.length, 13, "reports at the same time are all kept");
  assert.throws(() => update("../x", () => {}));
  // steps, masking, and changes read from git
  c.step("s1", { id: "t1", kind: "run", text: "npm test" }); c.step("s1", { id: "t1", out: "api_key=abcd1234efgh ok", ok: true });
  assert.deepEqual(job().tasks[0].steps.map((x) => [x.text, x.out, x.ok]), [["npm test", "api_key=*** ok", true]]);
  for (let i = 0; i < 85; i++) c.step("s1", { id: "t1", kind: "read", text: `f${i}` });
  assert.equal(job().tasks[0].steps.length, 80); assert.equal(job().tasks[0].dropped, 6);
  const repo = path.join(home, "repo"), git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd: repo });
  fs.mkdirSync(repo); git("init", "-q"); fs.writeFileSync(path.join(repo, "a b.txt"), "1\n2\n"); fs.writeFileSync(path.join(repo, "gone"), "x\n"); git("add", "."); git("commit", "-qm", "x");
  c.task("s1", { id: "t2", folder: repo, status: "working" }); assert.deepEqual(job().tasks[1].files, []);
  fs.writeFileSync(path.join(repo, "a b.txt"), "1\n3\n4\n"); fs.rmSync(path.join(repo, "gone")); fs.writeFileSync(path.join(repo, "new é"), "n\n"); c.files("s1", { id: "t2" });
  assert.deepEqual(job().tasks[1].files, [{ path: "a b.txt", add: 2, del: 1, st: "M" }, { path: "gone", add: 0, del: 1, st: "D" }, { path: "new é", add: 1, del: 0, st: "A" }]);
  git("add", "."); git("commit", "-qm", "y"); c.files("s1", { id: "t2" }); assert.equal(job().tasks[1].add, 3, "work the agent committed still shows");
  fs.writeFileSync(path.join(repo, ".env"), "A=1\n"); c.files("s1", { id: "t2" }); assert.equal(job().tasks[1].hidden, 1); assert.equal(job().tasks[1].files.length, 3, "a secret file is counted, not listed");
  c.task("s1", { id: "t2", status: "done" }); fs.writeFileSync(path.join(repo, "later"), "x\n"); c.files("s1", { id: "t2" }); assert.equal(job().tasks[1].files.length, 3, "later work is not this task's");
  assert.equal(m.toAccept(job()).length, 1); c.accept("s1", { ids: ["t2"], on: true }); assert.equal(m.toAccept(job()).length, 0); assert.equal(m.repos(job()).length, 1);
  c.say("s1", { to: "lead", text: "tolong jangan ubah yang ini" }, () => {}); c.reply("s1", { from: "lead", text: "Baik" }); assert.deepEqual(job().talk.map((x) => x.from), ["you", "lead"]);
  const feed = m.activity(job()); assert.ok(feed.every((x, i) => !i || feed[i - 1].at >= x.at)); assert.ok(feed.some((x) => x.text === "X" && x.who === "you"));
  c.job("s1", { goal: "Tolong buat panduan ini", terminal: "t1" }); assert.equal(state().jobs.at(-2).tasks[0].steps, undefined); c.plan("s1", { tasks: [] }); c.approve("s1", {}, (...a) => sent.push(a)); assert.match(sent.at(-1)[1], /approved/);
  const now = Date.now(), old = { started: now - 20 * 86400e3 };
  assert.equal(m.prune([old, old], now).length, 1); assert.equal(m.prune(Array(30).fill({ started: now }), now).length, 20);
  fs.writeFileSync(path.join(home, "data/crew/s2.json"), "{broken"); assert.throws(() => c.job("s2", { goal: "x" })); assert.equal(fs.readFileSync(path.join(home, "data/crew/s2.json"), "utf8"), "{broken", "an unreadable file is left alone");
  assert.deepEqual([m.age(30e3), m.age(5 * 60e3), m.age(7200e3), m.short(84200)], ["now", "5m", "2h", "84k"]);
  assert.deepEqual(["claude-opus-5-6", "claude-haiku-4-5-20251001", "claude-opus-4-20250514", "cc/claude-fable-5-2", "opus", "gpt-x"].map(m.modelName), ["Opus 5.6", "Haiku 4.5", "Opus 4", "Fable 5.2", "Opus", "gpt-x"]);
  const list = m.claudeModels(["claude-opus-5-5", "claude-sonnet-5", "claude-opus-5-6", "other"], { sonnet: "claude-sonnet-4-6" });
  assert.deepEqual(list.map((x) => x.now ?? x.id), ["", "Opus 5.6", "Sonnet 4.6", "", "claude-opus-5-6", "claude-opus-5-5", "claude-sonnet-5"], "newest first, and your own settings decide what an alias means");
  assert.deepEqual([m.repoState("## main...origin/main [ahead 2, behind 1]\n M a\n?? b\n"), m.repoState("## main\n"), m.repoState("")], [{ branch: "main", changed: 2, ahead: 2 }, { branch: "main", changed: 0, ahead: 0 }, null]);
  assert.deepEqual([m.agentState("working", 5 * 60e3), m.agentState("done", 0), m.agentState("done", 7200e3), m.agentState("idle", null)], ["Working for 5m", "Just finished", "Finished 2h ago", "Idle"]);
  const W = (id, repo, after = [], role = "worker") => ({ id, repo, after, role, status: "queued", title: id });
  assert.deepEqual(m.stages([W("t1", "a"), W("t2", "b"), W("t3", "a"), W("t4", "b", ["t3"]), W("t5", "a", ["t1", "t2", "t3", "t4"], "reviewer")]).map((s) => s.map((x) => x.id)), [["t1", "t2"], ["t3"], ["t4"], ["t5"]], "side by side in different repos, by turns in one");
  assert.deepEqual(m.stages([{ ...W("t1", "a"), started: 1, ended: 5 }, { ...W("t2", "a"), started: 6 }, { ...W("t3", "b"), started: 7 }, W("t4", "a", ["t2"])]).map((s) => s.map((x) => x.id)), [["t1"], ["t2", "t3"], ["t4"]], "what started shows what really overlapped");
  assert.match(m.waitsFor({ tasks: [W("t1", "a"), W("t2", "a")] }, { ...W("t2", "a") }), /turn in a|room/);
  const R = (kind, text, more) => ({ kind, text, ...more }), story = m.chapters([R("read", "a/x.js"), R("read", "y.js"), R("search", "foo"), R("read", "z.js"), R("run", "npm test", { ok: false }), R("edit", "a/x.js"), R("edit", "a/x.js"), { q: 1 }, R("run", "npm test")]);
  assert.deepEqual(story.map((x) => (x.sort ? m.chapterTitle(x) : x.text ?? "q")), ["Read 3 files, searched once", "npm test", "Edited x.js", "q", "npm test"], "small steps fold, a failure and a question stand alone");
  assert.equal(m.command('cd /a/b && S=/private/tmp/x; export F="-O2 -g"\nrtk proxy go test ./...'), "go test ./..."); assert.equal(m.plain("baca ini /Users/x/Kerjaan/plans/CR-1/PLAN.md, `a`"), "baca ini CR-1/PLAN.md, a"); assert.equal(m.plain("https://a.b/home/c/d/e/f"), "https://a.b/home/c/d/e/f");
  assert.equal(m.gist("INTERNAL. Files are checked by type now. See `a.go`."), "Files are checked by type now."); assert.equal(m.gist("[INTERNAL] Done"), "Done"); assert.equal(m.opening("Short.", 50), "");
  const no = JSON.stringify({ type: "system", timestamp: "2026-01-01T00:00:00Z", content: "UserPromptSubmit operation blocked by hook:\nShield: personal data\n\nMasked: x\n\nOriginal prompt: Write to a\nand b" }); assert.deepEqual(m.refusals(`{}\n${no}\n{"content":"operation blocked by hook"}`), [{ reason: "Shield: personal data", prompt: "Write to a\nand b" }]); assert.deepEqual(m.refusals(no, Date.now()), []); assert.equal(m.opening("**CONFIDENTIAL**\n\nThe first part is in place. The second is not.\n\n- one\n- two", 40), "The first part is in place."); assert.equal(m.opening("x".repeat(30) + " " + "y".repeat(30), 40), "x".repeat(30) + "…");
  assert.deepEqual(m.chapters([R("run", "cd /a && cat x", { ok: false }), R("read", "y"), R("run", "Run the tests", { cmd: "go test" }), R("run", "Fix lint", { cmd: "x" })]).map((x) => (x.sort ? m.chapterTitle(x) : m.stepLine(x))), ["Read y", "Run the tests", "Fix lint"], "looking around folds, described commands read as they are");
  assert.deepEqual([m.lasting({ at: 0 }, 300e3), m.lasting({ at: 0 }, 60e3), m.lasting({ at: 0, end: true }, 300e3), m.lasting(undefined, 1)], [" · for 5m", "", "", ""]);
  { const m = await import("../mods/crew/model.js"), now = +new Date(2026, 5, 15, 12), D = 86400e3; // the numbers of the summary and the history
  const r = m.record({ id: "j", goal: "G", started: now - 7200e3, finished: now, round: 2, reports: [{ round: 1, result: "One" }], report: { round: 2, result: "Two", left: "Merge" }, lead: { ran: "claude-opus-5-6", tokens: 10, cached: 5 },
    tasks: [{ title: "a", role: "worker", round: 1, status: "done", ran: "claude-sonnet-5-6", tokens: 20, root: "/r", repo: "r", files: [{ path: "x" }], add: 3, del: 1, started: 1, ended: 60001 }, { title: "b", role: "worker", round: 2, status: "done", ran: "claude-sonnet-5-6", tokens: 5, root: "/r", repo: "r", files: [{ path: "x" }] }, { title: "c", role: "reviewer", round: 2, status: "failed", summary: { findings: [{ level: "high", text: "f" }] }, decided: { fix: [0] } }] }, "s");
  assert.deepEqual([r.done, r.tasks, r.files, r.add, r.found, r.serious, r.fixed, r.worked, r.rounds.map((x) => x.result), r.left], [2, 3, 1, 3, 1, 1, 1, 60e3, ["One", "Two"], "Merge"]);
  assert.deepEqual(m.spent([r], "role"), [{ key: "worker", tokens: 25, cached: 0, tasks: 2, redone: 0 }, { key: "lead", tokens: 10, cached: 5, tasks: 0, redone: 0 }]);
  const old = { ...r, ended: now - 3 * D }, b = m.buckets([r, old, { ...r, ended: now - 40 * D }], 7, now); assert.deepEqual(b.map((x) => x.tokens), [0, 0, 0, 35, 0, 0, 35]); assert.equal(m.buckets([r, { ...r, ended: now - 40 * D }], 0, now).reduce((n, x) => n + x.jobs, 0), 2);
  const w = { waited: 0, tasks: [], questions: [], plan: "proposed" }; m.clockWait(w, 100); w.questions.push({ from: "lead" }); m.clockWait(w, 150); w.plan = "approved"; m.clockWait(w, 200); assert.equal(w.waited, 0, "two things waiting at once count once"); w.questions[0].answer = "x"; m.clockWait(w, 300); assert.deepEqual([w.waited, w.turn], [200, undefined]);
  w.report = {}; w.ended = 400; m.clockWait(w, 405); const more = structuredClone(w); w.finished = 900; m.clockWait(w, 900); assert.equal(w.waited, 200, "the time after the last report holds nothing up"); delete more.report; m.clockWait(more, 500); assert.equal(more.waited, 300, "between two parts it does"); const before = { plan: "proposed" }; m.clockWait(before, 1); assert.equal(before.turn, undefined);
  const text = m.reportText({ ...r, redone: 1, waited: 60e3, time: 7200e3, name: "Mail a@b.co", later: ["Next\npart"] }); for (const part of ["# Mail [email]", "2 of 3 done, 1 redone", "2h, 1m of it waiting for a person", "Sonnet 5.6 25", "- **a**: One", "- Merge\n- Next part"]) assert.ok(text.includes(part), `${part} in\n${text}`);
  assert.deepEqual([m.span(30e3), m.span(3600e3), m.span(3900e3), m.day(now)], ["1m", "1h", "1h 5m", "15 Jun"]); }
console.log("crew tests passed");
} finally { fs.rmSync(home, { recursive: true, force: true }); }
