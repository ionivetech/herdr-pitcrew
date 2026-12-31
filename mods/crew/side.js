// The sidebar: what needs the person first (answerable in place), then every space with its crew.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, exec, focused, home, openOverlay, panes, run, setAgentOrder, setBadge, setShared, shared, spaces, terminals, theme, window } from "herdr";
import { age, agentState, counts, firstLine, headline, jobName, needs, nowTasks, openFindings, planWaits, openQuestions, plural, repoState, stepLine, taskState } from "./model.js";
import { Store, openLead, peek } from "./store.js";
import { TOKENS, avatar, button, clip, glyph, ico, legible, segments, spaceFill, tone } from "./ui.js";

const SHOWN = 4;
// Agents put a status mark before their title ("✳ Fix login"); the row has its own.
const titleOf = (a) => (a.title ?? "").replace(/^[^\p{L}\p{N}\p{Ps}"'~/]+/u, "").trim() || a.program?.name || a.address;

export class Side {
  constructor(cx) {
    this.store = new Store(cx); this.width = 300; this.git = new Map();
    cx.timer.every(500, () => this.publish());
    cx.timer.after(300, (cx) => this.look(cx)); cx.timer.every(15000, (cx) => this.look(cx));
  }
  // The folder a space shows first; its git state is read quietly, one space at a time.
  folder(s) { const tab = s.tabs.find((x) => x.active)?.id; return panes().find((p) => p.tab === tab && p.cwd)?.cwd ?? s.folder; }
  // The repo a space is about: its own folder's, or for a folder that holds several, the one its crew is in.
  async state(s) {
    for (const root of [this.folder(s), nowTasks(this.store.job(s.id)).findLast((x) => x.root)?.root]) {
      const r = root && await exec("git", ["--no-optional-locks", "-C", root, "status", "--porcelain", "--branch"], { timeout: 5000 }).catch(() => null);
      if (r?.code === 0) return { ...repoState(r.stdout), root };
    }
    return null;
  }
  look(cx) {
    if (this.looking || !window()?.visible) return;
    this.looking = true;
    cx.spawn(async (cx) => {
      for (const s of spaces()) if (!s.machine) this.git.set(s.id, await this.state(s));
      this.looking = false; cx.notify();
    });
  }

  // For Sidekick's top bar: which spaces wait for an answer, and a colour for each new space. Written only when it changed.
  publish() {
    const all = spaces(), waiting = {}, colors = { ...(shared("space.colors") ?? {}) };
    all.forEach((s, i) => { const job = this.store.job(s.id); if (!job?.finished && (planWaits(job) || openQuestions(job).length || openFindings(job).length)) waiting[s.id] = true; colors[s.id] ??= TOKENS[i % TOKENS.length]; });
    for (const [key, v] of [["crew.waiting", waiting], ["space.colors", colors]]) if (JSON.stringify(v) !== JSON.stringify(shared(key) ?? {})) setShared(key, v);
  }

  // Crew questions and plans, plus any agent stopped at a prompt in its own terminal.
  waiting(all) {
    const list = needs(this.store.states), known = new Map();
    for (const s of all) {
      const job = this.store.job(s.id);
      if (job) for (const x of [job.lead, ...job.tasks]) if (x.terminal) known.set(x.terminal, s.id);
    }
    const asked = new Set(list.map((n) => n.space));
    for (const a of agents()) if (a.status === "blocked" && !(known.has(a.address) && asked.has(a.space))) list.push({ kind: "prompt", space: a.space, at: a.since ?? Date.now(), text: known.has(a.address) ? "Stopped at a prompt" : titleOf(a), role: known.get(a.address) && this.store.job(a.space)?.lead?.terminal === a.address ? "lead" : undefined, terminal: a.address });
    return { list, known };
  }

  // What waits for you. In another space it can be settled right here; for the shown one, the panel has it.
  need(t, n, space) {
    if (n.kind === "prompt") return this.line(t, `need-${n.terminal}`, "terminal", clip(n.text, 70), `${space.name} · Waiting in its terminal`, n.at, () => run("agent.focus", { terminal: n.terminal }));
    const job = this.store.job(n.space), open = (cx) => openLead(cx, n.space, job, n.q ? { question: n.q.id } : n.task ? { task: n.task } : { plan: true }), id = `need-${n.space}-${n.q?.id ?? n.task ?? n.kind}`, plan = n.kind === "plan";
    const pill = (key, label, busyKey, cmd, args, tip) => button(t, `${id}-${key}`, clip(label, 24), (cx) => cx.spawn(async (cx) => { await this.store.act(cx, busyKey, cmd, n.space, args); }), { busy: this.store.busy.has(busyKey), tip });
    return this.line(t, id, plan ? "lead" : n.task ? "reviewer" : "question", clip(n.text, 120), `${space.name} · ${plan ? "Plan to approve" : n.task ? "Decide what to fix" : "Lead asks"}`, n.at, open, space.active || n.task || n.commits ? null : h_flex().flex_wrap().gap(5).pt(5)
      .children(plan ? [pill("yes", "Approve", `plan-${n.space}`, "approve")] : (n.q.options ?? []).slice(0, 3).map((o, i) => pill(`o${i}`, o.label, n.q.id, "answer", { id: n.q.id, text: o.label }, o.note))));
  }

  // Finished while you looked elsewhere, in any space. Herdr's toast goes away; this stays until you open it.
  finished(all, known) {
    return agents().filter((a) => a.status === "done").flatMap((a) => {
      const space = all.find((s) => s.id === a.space), job = known.has(a.address) ? this.store.job(a.space) : null;
      if (!space || (known.has(a.address) && !(job?.report && job.lead.terminal === a.address))) return []; // a lead that waits for its crew is not finished
      return [{ a, space, job, title: job ? jobName(job) : titleOf(a) }];
    }).sort((x, y) => (y.a.since ?? 0) - (x.a.since ?? 0));
  }
  // An inbox line: its mark, what it is, where, and when.
  line(t, id, icon, title, sub, at, onClick, extra) {
    const color = icon === "check" ? t.done : t.blocked;
    return h_flex().id(id).flex_none().p(8).gap(10).items_start().rounded(10).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onClick(cx))
      .child(h_flex().size(26).flex_none().rounded(8).items_center().justify_center().bg(color + "24").child(ico(icon, 14).text_color(color)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(8).items_start().child(div().flex_1().min_w(0).whitespace_normal().text_size(13).line_height("18px").font_medium().text_color(t.foreground).child(title)).child(div().flex_none().text_size(11).line_height("18px").text_color(t.dim).child(at ? age(Date.now() - at) : "")))
        .child(div().truncate().text_size(11.5).line_height("16px").text_color(t.dim).child(sub)).when(Boolean(extra), (el) => el.child(extra)));
  }

  // One agent or task under its space. `now`: what it is doing this moment. `on`: its terminal is the one you are in.
  row(t, id, mark, status, title, meta, onClick, terminal, now, on = false) {
    return h_flex().id(id).relative().h(now ? 44 : 30).px(8).gap(10).items_center().rounded(9).cursor_pointer().when(on, (el) => el.bg(t.accent + "24").child(div().absolute().left(0).top(now ? 12 : 8).bottom(now ? 12 : 8).w(3).rounded(2).bg(t.accent))).when(!on, (el) => el.hover((s) => s.bg(t.hover))).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(mark)
      .child(v_flex().flex_1().min_w(0).child(div().truncate().text_size(12.5).line_height("17px").text_color(on || ["working", "blocked"].includes(status) ? t.foreground : t.muted).child(title))
        .when(Boolean(now), (el) => el.child(div().truncate().text_size(11.5).line_height("16px").text_color(t.dim).child(now))))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(meta))
      .when(Boolean(terminal), (el) => el.child(div().id(`${id}-term`).flex_none().text_color(t.dim).opacity(0.7).hover((s) => s.opacity(1).text_color(t.foreground)).tooltip("Look at its terminal")
        .on_click((_e, cx) => { cx.stop_propagation(); peek(terminal); }).child(ico("terminal", 13))));
  }

  // Agents the person started themselves: the program's own icon, and its state at the end of the line.
  others(t, space, known) {
    const all = panes(), here = this.folder(space), base = (p) => (p ?? "").split("/").filter(Boolean).at(-1), helpers = terminals().filter((x) => x.parent && x.state === "live");
    // Where it works, only when that is not the space's own folder.
    const say = (a) => { const cwd = all.find((p) => p.pane === a.pane)?.cwd, n = helpers.filter((x) => x.parent === a.address).length; return [agentState(a.status, a.since ? Date.now() - a.since : null), cwd && cwd !== here ? base(cwd) : null, n ? plural(n, "helper") : null].filter(Boolean).join(" · "); };
    const tabs = new Set(space.tabs.map((x) => x.id)), mark = (p) => (p?.icon ? (p.tint ? svg(p.icon).size(14).flex_none().text_color(t.muted) : image(p.icon).size(14).flex_none()) : ico("terminal", 14).text_color(t.dim));
    // A dev server, an editor: anything in a pane that is neither an agent nor an empty shell.
    const programs = all.filter((p) => tabs.has(p.tab) && p.terminal && !p.status && !known.has(p.terminal) && p.program && !p.program.shell && !p.program.agent)
      .map((p) => this.row(t, `prog-${p.terminal}`, mark(p.program), "idle", p.name || p.program.name, base(p.cwd), () => { run("space.select", { id: space.id }); run("tab.select", { id: p.tab }); }, null, null, p.terminal === this.here));
    return [...agents().filter((a) => a.space === space.id && !known.has(a.address)).map((a) => {
      const icon = mark(a.program), quiet = a.status === "idle";
      return this.row(t, `agent-${a.address}`, icon, a.status, titleOf(a), "", () => run("agent.focus", { terminal: a.address }), null, say(a), a.address === this.here).when(!quiet, (el) => el.child(glyph(t, a.status, 13)));
    }), ...programs];
  }

  // A space, and under it everything that runs there. The shown one also lists its crew's tasks.
  space(t, s, i, known) {
    const last = this.store.job(s.id), job = last?.finished ? null : last, part = nowTasks(job), now = Date.now(), others = this.others(t, s, known), git = this.git.get(s.id), root = git?.root, base = (p) => p.split("/").filter(Boolean).at(-1);
    const where = git ? [root === this.folder(s) ? null : base(root), git.branch].filter(Boolean).join(" · ") : s.branch ?? this.folder(s)?.replace(home(), "~");
    const menu = () => openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 260, props: { menu: "space", space: s.id } });
    const said = !job ? null : planWaits(job) ? "Plan waiting for you" : job.report || openQuestions(job).length || openFindings(job).length || !s.active ? headline(job) : job.lead.now, waits = planWaits(job) || openQuestions(job).length || openFindings(job).length;
    const crew = !job ? [] : [this.row(t, `lead-${s.id}`, ico("lead", 14).text_color(t.accent), job.report ? "done" : "working", "Lead", part.length ? `${part.filter((x) => x.status === "done").length} of ${part.length}` : "", (cx) => openLead(cx, s.id, job), null, waits && !s.active ? null : said, job.lead.terminal === this.here),
      ...(s.active && !job.report && part.length ? [div().px(8).pt(2).pb(4).child(segments(t, part.map((x) => taskState(job, x)), 3))] : []),
      ...(!s.active || job.report ? [] : part.map((x) => { const st = taskState(job, x);
        return this.row(t, `task-${s.id}-${x.id}`, glyph(t, st, 14), st, x.title, st === "working" ? age(now - x.started) : "", (cx) => openLead(cx, s.id, job, { task: x.id }), st === "working" || st === "blocked" ? x.terminal : null, st === "working" ? stepLine(x.steps?.at(-1), true) : null, Boolean(x.terminal) && x.terminal === this.here); }))];
    const under = [...crew, ...others], fact = (id, text, tip) => div().id(id).flex_none().px(6).rounded(5).bg(t.foreground + "12").text_size(11).line_height("17px").text_color(t.muted).tooltip(tip).child(text);
    // The space you are in is one surface with all that runs in it; the others lie flat.
    return v_flex().flex_none().p(4).gap(1).rounded(13).border(1).border_color(s.active ? t.foreground + "14" : "#00000000").when(s.active, (el) => el.bg(t.foreground + "0a"))
      .child(h_flex().id(`space-${s.id}`).min_h(44).px(6).py(5).gap(10).items_center().rounded(10).cursor_pointer().hover((x) => x.bg(t.hover))
        .on_click((_e, cx) => (s.active ? openLead(cx, s.id, job) : run("space.select", { id: s.id }))).on_mouse_down("right", menu)
        .child(avatar(s.name, spaceFill(s.id, i, shared("space.colors")), 28))
        .child(v_flex().flex_1().min_w(0).gap(1).child(h_flex().gap(6).items_center().child(div().flex_1().min_w(0).truncate().text_size(13.5).line_height("18px").font_semibold().text_color(t.foreground).child(s.name))
            .when(git?.changed > 0, (el) => el.child(fact(`changed-${s.id}`, `±${git.changed}`, `${plural(git.changed, "changed file")} in ${base(root)}`))).when(git?.ahead > 0, (el) => el.child(fact(`ahead-${s.id}`, `↑${git.ahead}`, `${plural(git.ahead, "commit")} to push`)))
            .when(i < 9, (el) => el.child(div().id(`n-${s.id}`).flex_none().text_size(11).line_height("17px").text_color(t.dim).tooltip(`Press ⌘${i + 1} to go there`).child(`⌘${i + 1}`))))
          .when(Boolean(where) && where !== s.name, (el) => el.child(h_flex().gap(5).items_center().when(Boolean(git), (x) => x.child(ico("branch", 11).text_color(t.dim))).child(div().flex_1().min_w(0).truncate().text_size(11.5).line_height("16px").text_color(t.dim).child(where))))))
      // one indent, active or not: nothing shifts when you switch
      .when(under.length > 0, (el) => el.child(v_flex().pl(10).pb(2).gap(1).children(under)));
  }

  rail(t, all, list, known) {
    return v_flex().size_full().items_center().gap(6).pt(4)
      .when(list.length > 0, (el) => el.child(h_flex().id("rail-needs").h(22).min_w(22).px(6).justify_center().items_center().rounded(11).bg(t.blocked + "26").text_color(t.blocked).text_size(11.5).font_bold().tooltip(`${list.length} waiting for you`)
        .on_click((_e, cx) => { const n = list[0]; n.kind === "prompt" ? run("agent.focus", { terminal: n.terminal }) : openLead(cx, n.space, this.store.job(n.space)); }).child(String(list.length))).child(div().w(20).h(1).flex_none().my(2).bg(t.foreground + "1f")))
      .children(all.map((s, i) => { const job = this.store.job(s.id), c = counts(job), has = (w) => agents().some((a) => a.space === s.id && !known.has(a.address) && a.status === w), st = c.blocked || job?.plan === "proposed" || has("blocked") ? "blocked" : job?.report || has("done") ? "done" : c.working ? "working" : s.status;
        return h_flex().id(`rail-${s.id}`).relative().size(36).items_center().justify_center().rounded(9).tooltip(`${s.name}${job ? ` · ${headline(job)}` : ""}`).when(s.active, (el) => el.bg(t.selected)).hover((x) => x.bg(t.hover)).on_click(() => run("space.select", { id: s.id }))
          .child(avatar(s.name, spaceFill(s.id, i, shared("space.colors")), 24)).when(Boolean(st) && st !== "idle", (el) => el.child(div().absolute().right(3).bottom(3).size(9).rounded_full().bg(tone(t, st)).border(1.5).border_color(t.chrome))); }));
  }

  render() {
    this.here = focused()?.terminal ?? null;
    const t = legible(theme()), all = spaces(), { list, known } = this.waiting(all), byId = new Map(all.map((s) => [s.id, s])), shown = list.filter((n) => byId.has(n.space)), done = this.finished(all, known);
    const badge = shown.length ? String(shown.length) : null;
    if (badge !== this.badge) { this.badge = badge; setBadge(badge); }
    setAgentOrder(agents().map((a) => a.address));
    const root = v_flex().id("crew-side").size_full().bg(t.chrome).min_h(0).on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 1) { this.width = size.width; cx.notify(); } });
    if (this.width < 160) return root.child(this.rail(t, all, shown, known));
    const head = (title, extra) => h_flex().flex_none().h(30).pl(10).pr(4).gap(8).items_center().child(div().flex_1().text_size(12).font_semibold().text_color(t.muted).child(title)).when(Boolean(extra), (el) => el.child(extra));
    const count = shown.length > 0 && h_flex().h(18).min_w(18).px(6).items_center().justify_center().rounded(9).bg(t.blocked + "2b").text_size(11).font_semibold().text_color(t.blocked).child(`${shown.length} for you`);
    const inbox = [...shown.slice(0, SHOWN).map((n) => this.need(t, n, byId.get(n.space))), ...done.slice(0, 5).map((d) => this.line(t, `done-${d.a.address}`, "check", clip(d.title, 70), `${d.space.name} · ${d.job ? "Crew finished" : "Finished"}`, d.a.since, (cx) => (d.job ? openLead(cx, d.space.id, d.job) : run("agent.focus", { terminal: d.a.address }))))], more = shown.length + done.length - inbox.length;
    return root.child(v_flex().id("crew-scroll").flex_1().min_h(0).px(8).pb(10).gap(2).overflow_y_scrollbar().mode("hover")
      // What waits for you stands apart from where you work: a line between the two.
      .when(inbox.length > 0, (el) => el.child(head("Inbox", count)).children(inbox).when(more > 0, (x) => x.child(div().pl(44).py(3).text_size(11.5).text_color(t.dim).child(`${more} more`))).child(div().h(1).flex_none().mx(2).mt(10).mb(8).bg(t.foreground + "24")))
      .child(head("Spaces", button(t, "new-space", null, () => run("space.new"), { kind: "ghost", icon: "plus", tip: "New space" })))
      .children(all.map((s, i) => this.space(t, s, i, known))));
  }
}
