// node extras/crew-tools.test.mjs — the lead's "plan" tool end to end with a pretend hc: no Herdr, no Claude, no tokens.
import assert from "assert/strict"; import fs from "fs"; import os from "os"; import path from "path"; import { execFileSync, spawn } from "child_process"; import readline from "readline"; import { fileURLToPath } from "url";
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "crew-tools-"))), mods = path.join(path.dirname(fileURLToPath(import.meta.url)), "../mods/crew"), bin = path.join(home, "bin"), log = path.join(home, "log");
process.env.HERDR_APP_HOME = home;
const { commands: c, load } = await import(path.join(mods, "crew.mjs")); const { current } = await import(path.join(mods, "model.js"));
const repo = (n) => { const d = path.join(home, n); fs.mkdirSync(d); execFileSync("git", ["init", "-q"], { cwd: d }); return d; }, A = repo("a"), B = repo("b");
fs.mkdirSync(bin);
// Each pretend agent works 900 ms, writes a file, and is done. The third argument from the end of `hc run` is the space, the last the task.
fs.writeFileSync(path.join(bin, "hc"), `#!/usr/bin/env node
const fs=require("fs"),{spawn}=require("child_process"),a=process.argv.slice(2);
if(a[0]==="get"){console.log('{"state":"live"}');process.exit()}
if(a[0]==="agent"){const [,s,id,cwd]=a;fs.appendFileSync(${JSON.stringify(log)},"start "+id+"\\n");setTimeout(async()=>{fs.writeFileSync(cwd+"/"+id,"x\\n");const {commands}=await import(${JSON.stringify(path.join(mods, "crew.mjs"))});fs.appendFileSync(${JSON.stringify(log)},"end "+id+"\\n");commands.task(s,{id,status:"done",summary:{result:"ok "+id}})},900)}
else{const id=a.at(-1),s=a.at(-2),cwd=a[a.indexOf("--cwd")+1];spawn(process.execPath,[__filename,"agent",s,id,cwd],{detached:true,stdio:"ignore"}).unref();console.log(JSON.stringify({address:"x"+id}))}
`, { mode: 0o755 });
c.job("s1", { goal: "Goal", folder: A, roles: { worker: { model: "sonnet" } } });
const mcp = spawn(process.execPath, [path.join(mods, "tools.mjs"), "s1", "lead"], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, stdio: ["pipe", "pipe", "inherit"] }), wait = new Map(); let n = 0;
readline.createInterface({ input: mcp.stdout }).on("line", (l) => { const m = JSON.parse(l); wait.get(m.id)?.(m.result); });
const rpc = (method, params) => new Promise((r) => { wait.set(++n, r); mcp.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: n, method, params })}\n`); }), tool = async (name, args) => { const r = await rpc("tools/call", { name, arguments: args }); return (r.isError ? "ERR " : "") + r.content[0].text; };
const job = () => current(load("s1")), nap = (ms) => new Promise((r) => setTimeout(r, ms)), proposed = async () => { while (job().plan !== "proposed" || !job().waits?.lead) await nap(50); };
const never = () => { throw new Error("nothing may be typed into a waiting agent's terminal"); };
try {
  assert.deepEqual((await rpc("tools/list")).tools.map((x) => x.name), ["plan", "wait", "ask", "report"]);
  assert.match(await tool("report", {}), /ERR missing: result/);
  assert.match(await tool("plan", { tasks: [{ title: "x", brief: "x", role: "worker", folder: home }] }), /not a git repo/);
  const tasks = [{ title: "find", brief: "b", role: "scout" }, { title: "one", brief: "b", role: "worker", after: [1] }, { title: "two", brief: "b", role: "worker", after: [1] }, { title: "other repo", brief: "b", role: "worker", folder: B, after: [1] }, { title: "check", brief: "b", role: "reviewer", after: [2, 3, 4] }];
  let out = tool("plan", { tasks }); await proposed(); c.say("s1", { to: "lead", text: "make it smaller" }, never);
  assert.match(await out, /make it smaller[\s\S]*not approved/); assert.equal(job().tasks.length, 5); assert.ok(!fs.existsSync(log), "nothing starts before approval");
  out = tool("plan", { tasks }); await proposed(); assert.equal(job().tasks.length, 5, "a new plan replaces what had not started"); c.approve("s1", {}, never);
  assert.match(await out, /5\. check \[done\]/);
  const L = fs.readFileSync(log, "utf8").trim().split("\n"), at = (x) => L.indexOf(x);
  assert.ok(at("end t1") < at("start t2")); assert.ok(at("end t2") < at("start t3") || at("end t3") < at("start t2"), "one repo, one worker at a time"); assert.ok(at("start t4") < Math.max(at("end t2"), at("end t3")), "another repo runs beside it"); assert.equal(L.at(-2), "start t5");
  assert.deepEqual(job().tasks.map((x) => x.files?.map((f) => f.path)), [undefined, ["t2"], ["t3"], ["t4"], undefined], "each task owns only its own change");
  out = tool("ask", { question: "Which?" }); while (!job().questions[0] || !job().waits?.lead) await nap(50); c.answer("s1", { id: job().questions[0].id, text: "mail a@b.co" }, never);
  assert.equal(await out, "mail a@b.co"); assert.equal(job().questions[0].answer, "mail [email]"); assert.equal(job().questions[0].raw, undefined);
  // The hook: a follow-up reopens a finished task, steps are noted, and a silent end is reminded once.
  const hook = (e) => execFileSync(process.execPath, [path.join(mods, "hook.mjs"), "s1", "t2", path.join(home, "data/crew")], { input: JSON.stringify({ session_id: "S", cwd: A, ...e }), encoding: "utf8" }), t2 = () => job().tasks[1];
  c.task("s1", { id: "t2", session: "S" }); hook({ hook_event_name: "UserPromptSubmit" }); assert.equal(t2().status, "working");
  hook({ hook_event_name: "PreToolUse", tool_name: "Edit", tool_use_id: "u", tool_input: { file_path: path.join(A, "t2") } }); hook({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_use_id: "u", tool_input: { file_path: path.join(A, "t2") } });
  assert.deepEqual(t2().steps.map((s) => [s.kind, s.text, s.end]), [["edit", "t2", true]]);
  hook({ hook_event_name: "UserPromptSubmit", session_id: "other" }); hook({ hook_event_name: "Stop", last_assistant_message: "x" }); assert.equal(t2().status, "done");
  console.log("tools tests passed");
} finally { mcp.kill(); await nap(100); fs.rmSync(home, { recursive: true, force: true }); }
