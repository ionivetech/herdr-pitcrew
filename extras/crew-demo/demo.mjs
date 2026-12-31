// Fills a SANDBOX Herdr with fictional spaces and pretend agents. Refuses to touch a real one.
//   node demo.mjs     (inside the sandbox's environment: HERDR_APP_ID, HERDR_APP_HOME and HC_SESSION set)
import fs from "fs"; import path from "path"; import { execFileSync } from "child_process"; import { fileURLToPath } from "url";
import { REPOS, SCENES } from "./scenes.mjs";
const { HERDR_APP_ID, HERDR_APP_HOME, HC_SESSION, HOME } = process.env, here = path.dirname(fileURLToPath(import.meta.url));
if (!/sandbox/.test(HERDR_APP_ID ?? "") || !HERDR_APP_HOME || !HC_SESSION) { console.error("Not a sandbox: set HERDR_APP_ID=…sandbox, HERDR_APP_HOME and HC_SESSION first."); process.exit(1); }
const run = (cmd, args, cwd) => execFileSync(cmd, args, { encoding: "utf8", cwd, stdio: ["ignore", "pipe", "pipe"] });
const app = (name, args) => { const r = JSON.parse(run("herdr-app", ["do", name, JSON.stringify(args)]) || "{}"); if (r?.error) throw new Error(`${name}: ${r.error}`); return r; };
const MIN = 60000, now = Date.now(), data = path.join(HERDR_APP_HOME, "data/crew");
fs.mkdirSync(data, { recursive: true });

// A small repo per project. One made by an earlier demo starts over; any other folder is left alone.
const made = new Set(), write = (dir, files) => { for (const [f, text] of Object.entries(files)) { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); } };
function repo(name) {
  const dir = path.join(HOME, "code", name);
  if (made.has(name)) return dir;
  made.add(name);
  if (fs.existsSync(dir)) { if (!fs.existsSync(path.join(dir, ".git/crew-demo"))) throw new Error(`${dir} exists and is not the demo's`); fs.rmSync(dir, { recursive: true }); }
  write(dir, REPOS[name]);
  const git = (...a) => run("git", ["-c", "user.name=Demo", "-c", "user.email=demo@example.com", ...a], dir);
  git("init", "-q", "-b", "main"); git("add", "."); git("commit", "-q", "-m", "First version"); fs.writeFileSync(path.join(dir, ".git/crew-demo"), "");
  return dir;
}
const agent = (space, who, scene) => ["node", path.join(here, "agent.mjs"), space, who, scene];
let first = null;
for (const [scene, S] of Object.entries(SCENES)) {
  if (!S.space) continue; // started from the panel instead
  const dir = repo(S.space), made = app("space.new", { name: S.space, folder: dir, focus: true }), space = made.space;
  first ??= space;
  const start = now - S.ago * MIN;
  const past = (x) => { const end = now - (S.finished ?? 0) * MIN - 4 * MIN, from = end - x.done * MIN; for (const s of x.steps) write(repo(x.repo), s.write ?? {}); return x.steps.map(({ write: _w, ms, ...s }, i) => ({ at: Math.round(from + ((i + 0.3) * (end - from)) / x.steps.length), ...s })); };
  const tasks = S.tasks.map(({ steps, log, done, startAgo, ...x }) => ({ status: done ? "done" : "queued", folder: repo(x.repo), ...x, ...(done ? { steps: past({ ...x, steps, done }), root: repo(x.repo), base: run("git", ["rev-parse", "HEAD"], repo(x.repo)).trim() } : {}), ...(done ? { started: now - (S.finished ?? 0) * MIN - (done + 4) * MIN, ended: now - (S.finished ?? 0) * MIN - 4 * MIN } : { add: 0, del: 0, summary: undefined }), ...(startAgo ? { started: now - startAgo * MIN } : {}) }));
  const job = { id: `j-${scene}`, goal: S.lead.goal, started: start, planned: start + MIN / 2, ...(S.approved ? { approved: start + MIN } : {}), lead: { terminal: null, tokens: S.lead.tokens, now: "Waiting for the workers" }, plan: S.approved ? "approved" : "proposed", tasks, questions: [], ...(S.finished ? { report: S.report, ended: now - S.finished * MIN } : {}) };
  const jobs = [...(S.earlier ?? []).map((e, i) => ({ id: `old${i}`, goal: e.goal, started: now - (e.ended + 1) * 60 * MIN, ended: now - e.ended * 60 * MIN, tasks: [], questions: [], lead: {}, report: e.report })), job];
  const file = path.join(data, `${space}.json`), save = () => { fs.writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, jobs }, null, 1)); fs.renameSync(`${file}.tmp`, file); };
  save();
  const lead = app("tab.new", { space, name: "Lead", folder: dir, argv: agent(space, "lead", scene) });
  app("tab.close", { id: made.tab, confirmed: true });
  job.lead.terminal = lead.terminal; save();
  for (const x of S.tasks) if (x.done) execFileSync("node", [path.join(here, "../../mods/crew/crew.mjs"), "files", space, JSON.stringify({ id: x.id })]);
  for (const x of S.tasks) {
    const t = JSON.parse(run("hc", ["run", "--json", "--bg", "--no-notify", "--parent", lead.terminal, "--name", `${scene}-${x.id}`, "--cwd", repo(x.repo), "--", ...agent(space, x.id, scene)]));
    // The worker may already have reported, so only the terminal is added, through the one writer.
    if (x.done) execFileSync("node", [path.join(here, "../../mods/crew/crew.mjs"), "task", space, JSON.stringify({ id: x.id, terminal: t.address })]);
  }
}
const docs = app("space.new", { name: "docs-site", folder: repo("docs-site"), focus: false });
// Spaces listed here get the pretend lead. Any other starts a real Claude Code, signed in as in CREW_AGENT_HOME.
fs.writeFileSync(path.join(data, "demo.json"), JSON.stringify({ argv: ["node", path.join(here, "agent.mjs")], spaces: [...fs.readdirSync(data).filter((f) => /^sp\w+\.json$/.test(f)).map((f) => f.slice(0, -5)), docs.space], home: process.env.CREW_AGENT_HOME }));
app("space.select", { id: first });
await new Promise((r) => setTimeout(r, 1800)); // Sidekick first restores the space's own panel
app("layout.select", { stack: "panel-body", child: "crew" }); app("layout.show", { id: "panel" });
console.log("Demo ready.");
