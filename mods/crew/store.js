// Live crew files, and the calls that change them (always through crew.mjs, the one writer).
import { appHome, checking, exec, notify, openOverlay, panes, readTextFile, run, setShared, shared, spaces, terminals, watchFolder, window } from "herdr";
import { AT_ONCE, DEFAULT_ROLES, ROLES, ROLE_INFO, current, parse, record } from "./model.js";

const DIR = () => `${appHome()}/data/crew`;
const CLI = () => `${appHome()}/mods/crew/crew.mjs`;

export class Store {
  constructor(cx) {
    this.states = {}; this.busy = new Set();
    this.load(cx);
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        try { await watchFolder(DIR()); await this.load(cx); }
        catch { return; } // no folder yet, or it cannot be watched: the timer below covers it
      }
    });
    // Also moves the "4m" ages along, so it redraws only while someone can see it.
    cx.timer.every(5000, (cx) => { if (window()?.visible) this.load(cx); });
  }
  async load(cx) {
    const ids = spaces().filter((s) => !s.machine).map((s) => s.id), next = {};
    // An unreadable file (half a write cannot happen: renames are whole) keeps what was shown.
    await Promise.all(ids.map(async (id) => { const text = await readTextFile(`${DIR()}/${id}.json`).catch(() => null); const s = text == null ? null : parse(text) ?? this.states[id]; if (s) next[id] = s; }));
    this.past = parse(await readTextFile(`${DIR()}/history.json`).catch(() => "") ?? "")?.jobs ?? this.past ?? [];
    this.states = next; cx.notify();
  }
  job(space) { return current(this.states[space]); }
  // Every job there is a record of, newest first; the ones still open as they are now.
  history() {
    const live = Object.entries(this.states).flatMap(([space, s]) => { const j = current(s); return j?.tasks?.length ? [{ ...record(j, space), open: !j.finished }] : []; }), known = new Set(live.map((x) => `${x.space} ${x.id}`));
    return [...live, ...(this.past ?? []).filter((x) => !known.has(`${x.space} ${x.id}`))].sort((a, b) => (b.open ? Infinity : b.ended ?? b.started) - (a.open ? Infinity : a.ended ?? a.started) || b.started - a.started);
  }
  // Runs one crew command; `key` marks the control busy until it lands. Resolves true when it worked.
  async act(cx, key, cmd, space, args) {
    if (this.busy.has(key)) return false;
    this.busy.add(key); cx.notify();
    const r = await exec("sh", [...NODE, CLI(), cmd, space, JSON.stringify(args ?? {})]).catch((e) => ({ code: 1, stderr: String(e) }));
    this.busy.delete(key);
    if (r.code !== 0) notify({ title: "Your message was not delivered", body: (r.stderr || "Unknown error").trim().split("\n")[0].slice(0, 200), level: "error" });
    await this.load(cx);
    return r.code === 0;
  }
  // For refreshes nobody asked for: no spinner, no message.
  async quiet(cx, cmd, space, args) { await exec("sh", [...NODE, CLI(), cmd, space, JSON.stringify(args)]).catch(() => null); await this.load(cx); }
}

export const liveStatus = (address) => (address ? terminals().find((x) => x.address === address && x.state === "live")?.status ?? null : null);
// The space, its lead's tab and the Crew panel. Sidekick restores a space's own panel right after a switch, so Crew opens a beat later.
export function openLead(cx, space, job, focus) {
  const pane = panes().find((p) => p.terminal && p.terminal === job?.lead?.terminal);
  run("space.select", { id: space });
  if (pane) run("tab.select", { id: pane.tab });
  cx.timer.after(250, () => { run("layout.select", { stack: "panel-body", child: "crew" }); run("layout.show", { id: "panel" }); });
  if (focus) setShared("crew.focus", { space, ...focus, n: Date.now() });
}
export const peek = (terminal) => run("terminal.peek", { terminal });
export const openRoles = () => openOverlay({ mod: "crew", kind: "dialog", width: 680, height: 520 });
// The models each installed agent offers, read from its own files.
export const loadModels = async () => { try { return JSON.parse((await exec("sh", [...NODE, CLI(), "models"])).stdout); } catch { return {}; } };

// Opened from the Finder, Herdr may not see a Node.js that only the interactive shell knows (nvm): then ask that shell for its PATH.
const NODE = ["-c", `command -v node >/dev/null || PATH="$PATH:$("\${SHELL:-/bin/sh}" -lic 'printf "\\n%s" "$PATH"' 2>/dev/null </dev/null | tail -1)"; exec node "$@"`, "node"];
const LAUNCH = () => `${appHome()}/mods/crew/launch.mjs`;
const demo = async () => JSON.parse((await readTextFile(`${DIR()}/demo.json`).catch(() => null)) ?? "null");
// A new job gets a new lead and a new session. The last job's lead closes, and its workers with it; their sessions can be resumed.
export async function startLead(space, goal, old) {
  const d = await demo(), fake = d?.spaces?.includes(space.id);
  const atOnce = shared("crew.atOnce") ?? AT_ONCE, roles = Object.fromEntries(ROLES.map((r) => [r, { ...DEFAULT_ROLES[r], ...(shared("crew.roles")?.[r] ?? {}) }])), other = ROLES.find((r) => roles[r].agent !== "claude");
  if (!fake && other) { notify({ title: `${ROLE_INFO[other].name} is set to ${roles[other].agent}`, body: "Crew can run Claude Code only, for now. Change it in Agents and models.", level: "warning" }); return false; }
  if (!fake) {
    const r = await exec("sh", [...NODE, CLI(), "start", space.id, JSON.stringify({ goal, folder: space.folder, roles, atOnce })]).catch((e) => ({ code: 1, stderr: String(e) }));
    if (r.code !== 0) { notify({ title: "The lead did not start", body: (r.stderr || "Unknown error").trim().split("\n")[0].slice(0, 200), level: "error" }); return false; }
  }
  const tab = old?.lead?.terminal && panes().find((p) => p.terminal === old.lead.terminal)?.tab;
  run("tab.new", { space: space.id, name: "Lead", folder: space.folder, argv: fake ? [...d.argv, space.id, "lead", "custom", goal] : ["sh", ...NODE, LAUNCH(), "lead", space.id] });
  if (tab) run("tab.close", { id: tab, confirmed: true });
  return true;
}
// Opens a Claude session again: the lead ("lead"), a task (its id), or an earlier job's lead ({ job }).
export function resume(space, what, name) {
  const args = what === "lead" ? ["lead", space.id, "resume"] : what.job ? ["old", space.id, what.job] : ["task", space.id, what, "resume"];
  run("tab.new", { space: space.id, name, folder: space.folder, argv: ["sh", ...NODE, LAUNCH(), ...args] });
}
