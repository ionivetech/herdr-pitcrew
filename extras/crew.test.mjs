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
  c.say("s1", { to: "lead", text: "tolong jangan ubah yang ini" }, () => {}); c.reply("s1", { from: "lead", text: "Baik" }); assert.equal(job().lang, "id"); assert.deepEqual(job().talk.map((x) => x.from), ["you", "lead"]);
  assert.deepEqual([m.langOf("Move the guide to its own page"), m.langOf("Pindahkan panduan ke halaman sendiri"), m.langOf("README")], ["en", "id", null]);
  const feed = m.activity(job()); assert.ok(feed.every((x, i) => !i || feed[i - 1].at >= x.at)); assert.ok(feed.some((x) => x.text === "X" && x.who === "you"));
  c.job("s1", { goal: "Tolong buat panduan ini", terminal: "t1" }); assert.equal(state().jobs.at(-2).tasks[0].steps, undefined); c.plan("s1", { tasks: [] }); c.approve("s1", {}, (...a) => sent.push(a)); assert.match(sent.at(-1)[1], /disetujui/);
  const now = Date.now(), old = { started: now - 20 * 86400e3 };
  assert.equal(m.prune([old, old], now).length, 1); assert.equal(m.prune(Array(30).fill({ started: now }), now).length, 20);
  fs.writeFileSync(path.join(home, "data/crew/s2.json"), "{broken"); assert.throws(() => c.job("s2", { goal: "x" })); assert.equal(fs.readFileSync(path.join(home, "data/crew/s2.json"), "utf8"), "{broken", "an unreadable file is left alone");
  assert.deepEqual([m.age(30e3), m.age(5 * 60e3), m.age(7200e3), m.short(84200)], ["now", "5m", "2h", "84k"]);
  console.log("crew tests passed");
} finally { fs.rmSync(home, { recursive: true, force: true }); }
