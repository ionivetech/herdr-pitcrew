// Doors into Sidekick: its diff tab, its review (accept or revert each change), its editor, its Git panel and its Notes.
import { exec, notify, panes, run, setShared, shared, spaces } from "herdr";

const base = (p) => p.slice(p.lastIndexOf("/") + 1);
const live = (id, mod) => Boolean(id) && panes().some((p) => p.tab === id && p.mod === mod);

// The file as it was before the task, next to how the task left it.
export function openDiff(task, file) {
  const spec = { root: task.root, on: null, kind: "commit", base: task.base, ref: task.end, path: file.path, status: file.st, label: task.title, title: `${base(file.path)} · ${task.repo}` };
  const id = shared("git-panel.diffs")?.[[spec.kind, spec.ref, spec.path].join("|")];
  if (live(id, "git-panel")) run("tab.select", { id }); else run("tab.new", { name: spec.title, mod: "git-panel", props: { diff: spec } });
}
// Sidekick's review of everything a job changed in one repo, counted from before its first task there.
export async function openReview(job, root) {
  const all = shared("git-panel.review") ?? {}, old = all[root], first = job.tasks.filter((x) => x.root === root && x.role === "worker" && x.base).sort((a, b) => a.started - b.started)[0];
  if (!first) return;
  if (old?.crew === job.id) { if (old.done) setShared("git-panel.review", { ...all, [root]: { ...old, done: false } }); } // what was accepted stays accepted
  else {
    const r = await exec("git", ["rev-parse", `${first.base}^{tree}`], { cwd: root }).catch(() => null);
    if (r?.code !== 0) { notify({ title: "The review could not open", body: "The state this job started from is gone", level: "error" }); return; }
    setShared("git-panel.review", { ...all, [root]: { base: r.stdout.trim(), at: first.started ?? Date.now(), agent: "Crew", crew: job.id } });
  }
  const name = `Review · ${base(root)}`, tab = spaces().flatMap((s) => s.tabs ?? []).find((x) => x.name === name && live(x.id, "git-panel"));
  if (tab) run("tab.select", { id: tab.id }); else run("tab.new", { name, mod: "git-panel", props: { review: { root } } });
}
// Accepting is one decision with two doors. Repos whose review ended in Sidekick; and the other way, a review that is no longer needed.
export const reviewedRoots = (job) => Object.entries(shared("git-panel.review") ?? {}).filter(([, v]) => v.crew === job?.id && v.done).map(([root]) => root);
export function endReview(job, root) { const all = shared("git-panel.review") ?? {}, old = all[root]; if (old?.crew === job.id && !old.done) setShared("git-panel.review", { ...all, [root]: { ...old, done: true } }); }
// Fills the Git panel's empty commit box for one repo; the person still looks, stages and commits there. That panel follows the
// terminal in front, so a repo outside the space gets a tab of its own.
export function draftCommit(cx, space, repo, text) {
  if (space.folder !== repo.root) {
    const name = `Git · ${repo.repo}`, tab = spaces().find((s) => s.id === space.id)?.tabs?.find((x) => x.name === name);
    if (tab) run("tab.select", { id: tab.id }); else run("tab.new", { space: space.id, name, folder: repo.root });
  } else { const pane = panes().find((p) => p.terminal && p.cwd === repo.root && space.tabs?.some((x) => x.id === p.tab)); if (pane) run("tab.select", { id: pane.tab }); }
  run("layout.select", { stack: "panel-body", child: "graph" }); run("layout.show", { id: "panel" });
  cx.timer.after(400, () => setShared("git.draft", { space: space.id, text, n: Date.now() }));
}
export function addNote(space, text) {
  const item = { n: Date.now(), space, t: text };
  setShared("notes.add", { ...item, q: [...(shared("notes.add")?.q ?? []).slice(-9), item] });
  notify({ title: "Added to Notes", level: "info", timeout: 2500 });
}
