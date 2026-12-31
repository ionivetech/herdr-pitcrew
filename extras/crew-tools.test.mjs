// node extras/crew-tools.test.mjs — the lead's "plan" tool end to end with a pretend hc: no Herdr, no Claude, no tokens.
import assert from "assert/strict"; import fs from "fs"; import os from "os"; import path from "path"; import { execFileSync, spawn } from "child_process"; import readline from "readline"; import { fileURLToPath } from "url";
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "crew-tools-"))), mods = path.join(path.dirname(fileURLToPath(import.meta.url)), "../mods/crew"), bin = path.join(home, "bin"), log = path.join(home, "log");
process.env.HERDR_APP_HOME = home;
const { commands: c, load } = await import(path.join(mods, "crew.mjs")); const m = await import(path.join(mods, "model.js")), { current } = m;
const repo = (n) => { const d = path.join(home, n); fs.mkdirSync(d); execFileSync("git", ["init", "-q"], { cwd: d }); return d; }, A = repo("a"), B = repo("b");
fs.mkdirSync(bin);
// Each pretend agent works 900 ms, writes a file, and is done. The third argument from the end of `hc run` is the space, the last the task.
fs.writeFileSync(path.join(bin, "hc"), `#!/usr/bin/env node
const fs=require("fs"),{spawn}=require("child_process"),a=process.argv.slice(2);
if(a[0]==="get"){console.log('{"state":"live"}');process.exit()}
if(a[0]==="agent"){const [,s,id,cwd]=a;fs.appendFileSync(${JSON.stringify(log)},"start "+id+"\\n");setTimeout(async()=>{fs.writeFileSync(cwd+"/"+id,"x\\n");const {commands}=await import(${JSON.stringify(path.join(mods, "crew.mjs"))});fs.appendFileSync(${JSON.stringify(log)},"end "+id+"\\n");commands.task(s,{id,status:"done",summary:{result:"ok "+id}})},900)}
else if(a[0]==="send"){fs.appendFileSync(${JSON.stringify(log)},"sent "+a[1]+" "+a[2]+"\\n");spawn(process.execPath,[__filename,"agent","s1",a[1].slice(1),${JSON.stringify(path.join(home, "a"))}],{detached:true,stdio:"ignore"}).unref()}
else{const id=a.at(-1),s=a.at(-2),cwd=a[a.indexOf("--cwd")+1];spawn(process.execPath,[__filename,"agent",s,id,cwd],{detached:true,stdio:"ignore"}).unref();console.log(JSON.stringify({address:"x"+id}))}
`, { mode: 0o755 });
c.job("s1", { goal: "Goal", folder: A, roles: { worker: { model: "sonnet" } } });
const mcp = spawn(process.execPath, [path.join(mods, "tools.mjs"), "s1", "lead"], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, stdio: ["pipe", "pipe", "inherit"] }), wait = new Map(); let n = 0;
readline.createInterface({ input: mcp.stdout }).on("line", (l) => { const m = JSON.parse(l); wait.get(m.id)?.(m.result); });
const rpc = (method, params) => new Promise((r) => { wait.set(++n, r); mcp.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: n, method, params })}\n`); }), tool = async (name, args) => { const r = await rpc("tools/call", { name, arguments: args }); return (r.isError ? "ERR " : "") + r.content[0].text; };
const job = () => current(load("s1")), nap = (ms) => new Promise((r) => setTimeout(r, ms)), proposed = async () => { while (job().plan !== "proposed" || !job().waits?.lead) await nap(50); };
setTimeout(() => { console.error("the test hangs"); mcp.kill(); process.exit(1); }, 50000).unref();
const never = () => { throw new Error("nothing may be typed into a waiting agent's terminal"); };
try {
  assert.deepEqual((await rpc("tools/list")).tools.map((x) => x.name), ["plan", "wait", "ask", "answer", "tell", "fix", "report"]);
  assert.match(await tool("report", {}), /ERR missing: result/);
  assert.match(await tool("plan", { tasks: [{ title: "x", brief: "x", role: "worker", folder: home }] }), /not a git repo/);
  const tasks = [{ title: "find", brief: "b", role: "scout" }, { title: "one", brief: "b", role: "worker", after: [1] }, { title: "two", brief: "b", role: "worker", after: [1] }, { title: "other repo", brief: "b", role: "worker", folder: B, after: [1] }, { title: "check", brief: "b", role: "reviewer", after: [2, 3, 4] }];
  let out = tool("plan", { tasks }); await proposed(); c.say("s1", { to: "lead", text: "make it smaller" }, never);
  assert.match(await out, /make it smaller[\s\S]*not approved/); assert.equal(job().tasks.length, 5); assert.ok(!fs.existsSync(log), "nothing starts before approval");
  out = tool("plan", { tasks }); await proposed(); assert.equal(job().tasks.length, 5, "a new plan replaces what had not started"); c.approve("s1", {}, never);
  assert.match(await out, /t5\. check \[done\]/);
  const L = fs.readFileSync(log, "utf8").trim().split("\n"), at = (x) => L.indexOf(x);
  assert.ok(at("end t1") < at("start t2")); assert.ok(at("end t2") < at("start t3") || at("end t3") < at("start t2"), "one repo, one worker at a time"); assert.ok(at("start t4") < Math.max(at("end t2"), at("end t3")), "another repo runs beside it"); assert.equal(L.at(-2), "start t5");
  assert.deepEqual(job().tasks.map((x) => x.files?.map((f) => f.path)), [undefined, ["t2"], ["t3"], ["t4"], undefined], "each task owns only its own change");
  // Sent back to the same agent, twice at most; only news comes back.
  const fixed = await tool("fix", { task: "t5", text: "look again" }); assert.match(fixed, /t5\. check \[done\]/); assert.ok(!/t1\./.test(fixed), "old results are not repeated");
  await tool("fix", { task: "t5", text: "again" }); assert.match(await tool("fix", { task: "t5", text: "again" }), /ERR .*twice/);
  assert.match(await tool("fix", { task: "t2", text: "x" }), /ERR .*another worker changed/);
  // A round of scouts needs no approval, and is a new round.
  assert.match(await tool("plan", { tasks: [{ title: "look", brief: "b", role: "scout" }], later: ["Then change it"] }), /t6\. look \[done\]/); assert.equal(job().round, 2); assert.deepEqual(job().later, ["Then change it"]);
  assert.deepEqual(m.nowTasks(job()).map((x) => x.id), ["t6"]);
  // A worker's question reaches the lead, not the person.
  c.task("s1", { id: "t6", status: "working" }); const member = spawn(process.execPath, [path.join(mods, "tools.mjs"), "s1", "t6"], { env: process.env, stdio: ["pipe", "pipe", "inherit"] }); let got = "";
  member.stdout.on("data", (d) => { got += d; }); member.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "ask", arguments: { question: "Old or new?" } } })}\n`);
  assert.match(await tool("wait", {}), /t6 "look" asks you:\nOld or new\?/); assert.equal(m.openQuestions(job()).length, 0); assert.match(await tool("report", { result: "x" }), /ERR .*still busy/);
  assert.match(await tool("answer", { task: "t6", text: "x", basis: "own", source: "me" }), /ERR .*"ask" the person/); assert.equal(m.leadQuestions(job()).length, 1, "the lead cannot decide alone");
  out = tool("answer", { task: "t6", text: "New", basis: "plan", source: "PLAN.md line 3" }); while (!/New/.test(got)) await nap(50); member.kill(); c.task("s1", { id: "t6", status: "done", summary: { result: "ok" } }); assert.match(await out, /t6\. look/); assert.equal(job().questions[0].by, "lead"); assert.equal(m.decisions(job()).length, 1, "what it answered is shown to the person");
  assert.match(await tool("wait", {}), /Nothing new/);
  const asked = job().questions.length;
  out = tool("ask", { question: "Which?", task: "t6" }); while (!job().questions[asked] || !job().waits?.lead) await nap(50); c.answer("s1", { id: job().questions[asked].id, text: "mail a@b.co" }, never);
  assert.equal(await out, "mail a@b.co"); assert.equal(job().questions[asked].answer, "mail [email]"); assert.equal(job().questions[asked].about, "t6"); assert.equal(job().questions[asked].raw, undefined);
  // A reviewer has to say what it checked for security, and its findings reach the lead.
  c.task("s1", { id: "t5", status: "working" }); c.task("s1", { id: "t6", status: "done" }); const rev = spawn(process.execPath, [path.join(mods, "tools.mjs"), "s1", "t5"], { env: process.env, stdio: ["pipe", "pipe", "inherit"] }); let heard = "";
  rev.stdout.on("data", (d) => { heard += d; }); const done = (a) => rev.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "done", arguments: a } })}\n`);
  done({ result: "Read" }); while (!/missing: security/.test(heard)) await nap(50); done({ result: "Read", security: "Checked paths", findings: [{ level: "high", text: "Path escapes", where: "a.js:3" }] }); while (!/Recorded/.test(heard)) await nap(50); rev.kill();
  // Problems wait for the person: the lead hears nothing and cannot report until they decide.
  assert.equal(m.needs({ s1: load("s1") }).length, 0, "only this round"); c.plan("s1", { tasks: [{ id: "t7", title: "check", brief: "b", role: "reviewer" }], add: true, auto: true, later: ["Wave 9"] });
  const found = [{ level: "high", text: "Path escapes", where: "a.js:3" }, { level: "low", text: "Typo" }]; c.task("s1", { id: "t7", status: "working" }); c.task("s1", { id: "t7", status: "done", summary: { result: "Read", security: "Checked paths", findings: found } });
  assert.match(await tool("report", { result: "x" }), /ERR .*has not decided/); assert.equal(m.taskState(job(), m.taskOf(job(), "t7")), "blocked"); assert.equal(m.needs({ s1: load("s1") })[0].text, "Review found 2 problems, 1 serious");
  out = tool("wait", {}); while (job().lead.now !== "Waiting for your decision on the review") await nap(50); c.decide("s1", { id: "t7", fix: [0] }, never); assert.match(await out, /security: Checked paths\n   high: Path escapes \(a\.js:3\)[\s\S]*wants these problems fixed:\n- Path escapes[\s\S]*Don't start the next part/); assert.throws(() => c.decide("s1", { id: "t7" }, never), /already/);
  // Decided after the report: the job opens again, and the lead gets it typed.
  delete found[0].where; c.task("s1", { id: "t7", status: "working" }); c.task("s1", { id: "t7", status: "done", decided: undefined, summary: { result: "Read", findings: found } }); c.report("s1", { result: "early" }); const said = []; c.lead("s1", { terminal: "L" }); c.decide("s1", { id: "t7", fix: [0, 1] }, (...a) => said.push(a)); assert.match(said[0][1], /- Typo/); assert.equal(job().report, undefined);
  // Reported with more in the plan: one click goes on, in the same session or, when that is closed, in the resumed one.
  await tool("report", { result: "Wave 1 is in", next: ["Wave 2: limits"] }); assert.equal(m.nextName(job()), "Wave 2"); assert.equal(m.headline(job()).includes("Wave 2") || m.toAccept(job()).length > 0, true);
  const typed = []; c.lead("s1", { terminal: "L" }); c.next("s1", {}, (...a) => typed.push(a)); assert.match(typed[0][1], /next part only: Wave 2: limits/); assert.equal(job().report, undefined); assert.equal(job().reports.at(-1).result, "Wave 1 is in");
  assert.throws(() => c.next("s1", {}, never), /nothing is left/); await tool("report", { result: "y", next: ["Wave 3"] }); c.next("s1", { closed: true, all: true }, never); assert.match(job().lead.pending, /everything[\s\S]*Wave 3/); assert.equal(job().auto, true);
  // What the person adds halfway: running agents hear it now, waiting ones find it in their brief, and the person sees where it went.
  c.plan("s1", { tasks: [{ id: "t8", title: "now", brief: "b", role: "worker" }, { id: "t9", title: "later", brief: "b", role: "worker", after: ["t8"] }], add: true, auto: true }); c.task("s1", { id: "t8", status: "working", terminal: "T8" });
  c.say("s1", { to: "lead", text: "keep it tidy" }, () => {}); const passed = []; c.tell("s1", { reply: "Both get it", tasks: ["t8", "t9"], text: "Keep it tidy" }, (...a) => passed.push(a));
  assert.deepEqual(passed, [["T8", "Keep it tidy"]]); assert.match(m.taskOf(job(), "t9").brief, /^b\n\nAlso, from the person: Keep it tidy$/); assert.deepEqual(job().talk.find((x) => x.text === "keep it tidy").passed, ["t8", "t9"]);
  c.say("s1", { to: "lead", text: "why so slow?" }, () => {}); assert.match(await tool("wait", {}), /ERR .*why so slow\?.*"tell" first/); c.tell("s1", { reply: "A test hangs" }, never); assert.equal(m.unanswered(job()).length, 0);
  // The next round closes the sessions of the ones before; a busy one stays, and a closed one cannot be sent back.
  const shut = []; c.task("s1", { id: "t2", session: "S", terminal: "T2" }); c.task("s1", { id: "t3", session: "S3", terminal: "T3" }); c.close("s1", (t) => shut.push(t), (t) => t === "T3"); assert.ok(shut.includes("T2") && !shut.includes("T3") && !shut.includes("T8")); assert.throws(() => c.fix("s1", { id: "t2", text: "x" }, never), /plan a new task|twice|another worker/); c.close("s1", never, (t) => t === "T3");
  assert.throws(() => c.tell("s1", { reply: "x", tasks: ["t1"], text: "y" }, never), /finished: use "fix"/); assert.throws(() => c.tell("s1", { reply: "x", tasks: ["t8"] }, never), /what to pass on/);
  // The hook: a follow-up reopens a finished task, steps are noted, and a silent end is reminded once.
  const hook = (e) => execFileSync(process.execPath, [path.join(mods, "hook.mjs"), "s1", "t2", path.join(home, "data/crew")], { input: JSON.stringify({ session_id: "S", cwd: A, ...e }), encoding: "utf8" }), t2 = () => job().tasks[1];
  c.task("s1", { id: "t2", session: "S" }); hook({ hook_event_name: "UserPromptSubmit" }); assert.equal(t2().status, "working");
  hook({ hook_event_name: "PreToolUse", tool_name: "Edit", tool_use_id: "u", tool_input: { file_path: path.join(A, "t2") } }); hook({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_use_id: "u", tool_input: { file_path: path.join(A, "t2") } });
  assert.deepEqual(t2().steps.map((s) => [s.kind, s.text, s.end]), [["edit", "t2", true]]);
  hook({ hook_event_name: "UserPromptSubmit", session_id: "other" }); hook({ hook_event_name: "Stop", last_assistant_message: "x" }); assert.equal(t2().status, "done");
  const said2 = (text) => { const f = path.join(home, "t.jsonl"); fs.writeFileSync(f, [{ type: "user", message: { content: text } }, { type: "assistant", message: { content: [{ type: "text", text: "x" }] } }].map((l) => JSON.stringify(l)).join("\n")); return f; };
  // A hook of the person's own refused the brief: masked and sent once more, and when that does not help the task says why.
  c.plan("s1", { tasks: [{ id: "h1", title: "held", brief: "b", role: "worker" }], add: true, auto: true }); c.task("s1", { id: "h1", status: "working", terminal: "H" });
  const sent = [], emptied = []; c.held("s1", { who: "h1", prompt: "write to a@b.co", reason: "personal data" }, (...a) => sent.push(a), (t) => emptied.push(t)); assert.deepEqual(sent, [["H", "write to [email]"]]); assert.deepEqual(emptied, ["H"]); assert.match(m.taskOf(job(), "h1").steps.at(-1).text, /sent again with personal data masked/);
  c.held("s1", { who: "h1", prompt: "write to [email]", reason: "still no" }, never, () => {}); assert.equal(m.taskOf(job(), "h1").status, "failed"); assert.match(m.taskOf(job(), "h1").summary.result, /never started.*still no/);
  c.say("s1", { to: "lead", text: "all good?" }, () => {}); execFileSync(process.execPath, [path.join(mods, "hook.mjs"), "s1", "lead", path.join(home, "data/crew")], { input: JSON.stringify({ hook_event_name: "Stop", cwd: A, last_assistant_message: "Old news", transcript_path: said2("something else") }) }); assert.equal(job().talk.findLast((x) => x.from === "you").reply, undefined, "a turn that began before the question does not answer it");
  execFileSync(process.execPath, [path.join(mods, "hook.mjs"), "s1", "lead", path.join(home, "data/crew")], { input: JSON.stringify({ hook_event_name: "Stop", cwd: A, last_assistant_message: "Yes, all good", transcript_path: said2("all good?") }) }); assert.equal(job().talk.findLast((x) => x.from === "you").reply, "Yes, all good", "an answer said in the terminal shows in the panel"); { const w = job().talk.findLast((x) => x.from === "you"); c.seen("s1", { at: w.at }); assert.equal(job().talk.findLast((x) => x.from === "you").seen, true); }
  const guard = (command) => execFileSync(process.execPath, [path.join(mods, "hook.mjs"), "s1", "t2", path.join(home, "data/crew"), "guard"], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_input: { command } }), encoding: "utf8" });
  for (const x of ["git commit -m x", "cd a && git -C b push", "rtk git -c a=b commit"]) assert.match(guard(x), /"deny"/, x);
  c.task("s1", { id: "t2", commit: true }); assert.equal(guard("git commit -m x"), "", "allowed by the plan the person approved"); for (const x of ["git commit --no-verify -m x", "git commit -m x && git push"]) assert.match(guard(x), /"deny"/, x); c.task("s1", { id: "t2", commit: undefined });
  for (const x of ["git log --grep commit", "git stash list", "npm test"]) assert.equal(guard(x), "", x);
  console.log("tools tests passed");
  // Finishing closes what is idle, never what works; the job leaves the inbox and stays in the history, also when its own file is gone.
  const off = []; c.lead("s1", { session: "L", terminal: "T0" }); assert.throws(() => c.finish("s1", {}, (x) => off.push(x), (x) => (x === "T3" ? "working" : "idle")), /still at work/); assert.ok(!job().finished && !off.length);
  c.finish("s1", {}, (x) => off.push(x), (x) => (x === "T0" || x === "T3" ? "idle" : null)); assert.deepEqual([off.at(-1), off.length, off.includes("T2")], ["T0", 2, false]); assert.ok(job().finished); assert.equal(m.needs({ s1: load("s1") }).length, 0);
  let past = load("history").jobs; assert.equal(past.length, 1); assert.equal(past[0].tasks, job().tasks.length); assert.equal(past[0].id, job().id); assert.equal(past[0].started, job().started); assert.ok(past[0].waited > 0 && past[0].waited <= past[0].time, "the wait for approval was counted"); assert.ok(past[0].redone > 0);
  c.reopen("s1"); assert.ok(!job().finished); c.finish("s1", {}, () => {}, () => null); c.job("s1", { goal: "Next", folder: A, roles: {} }); c.log("s1"); past = load("history").jobs; assert.equal(past.length, 1, "one entry per job, none for one without tasks");
} finally { mcp.kill(); await nap(100); fs.rmSync(home, { recursive: true, force: true }); }
