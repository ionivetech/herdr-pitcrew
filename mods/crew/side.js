// The sidebar: what needs the person first (answerable in place), then every space with its crew.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, openOverlay, run, setAgentOrder, setBadge, setShared, shared, spaces, theme } from "herdr";
import { ROLE_INFO, age, agentLine, changes, counts, firstLine, headline, needs, nowTasks, planWaits, openQuestions, stepLine, taskState } from "./model.js";
import { Store, openLead, peek } from "./store.js";
import { TOKENS, avatar, button, card, clip, diffstat, glyph, ico, segments, spaceFill, tone } from "./ui.js";

const SHOWN = 3;
// Agents put a status mark before their title ("✳ Fix login"); the row has its own.
const titleOf = (a) => (a.title ?? "").replace(/^[^\p{L}\p{N}\p{Ps}"'~/]+/u, "").trim() || a.program?.name || a.address;

export class Side {
  constructor(cx) { this.store = new Store(cx); this.width = 300; cx.timer.every(500, () => this.publish()); }

  // For Sidekick's top bar: which spaces wait for an answer, and a colour for each new space. Written only when it changed.
  publish() {
    const all = spaces(), waiting = {}, colors = { ...(shared("space.colors") ?? {}) };
    all.forEach((s, i) => { const job = this.store.job(s.id); if (planWaits(job) || openQuestions(job).length) waiting[s.id] = true; colors[s.id] ??= TOKENS[i % TOKENS.length]; });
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

  need(t, n, space) {
    if (n.kind === "prompt") return this.slim(t, `need-${n.terminal}`, "blocked", n.text, `${space.name} · ${n.role ? "Lead" : "Waits in its terminal"}`, n.at, () => run("agent.focus", { terminal: n.terminal }));
    const job = this.store.job(n.space), open = (_e, cx) => openLead(cx, n.space, job, n.q ? { question: n.q.id } : { plan: true });
    const id = `need-${n.space}-${n.q?.id ?? n.kind}`, quick = (n.q?.options ?? []).slice(0, 3);
    return v_flex().id(id).flex_none().p(11).gap(8).rounded(10).bg(t.blocked + "14").border(1).border_color(t.blocked + "40").cursor_pointer().hover((s) => s.bg(t.blocked + "20")).on_click(open)
      .child(h_flex().gap(7).items_center().text_size(11.5)
        .child(ico(n.kind === "plan" ? "lead" : "question", 13).text_color(t.blocked))
        .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.muted).child(`${space.name} · ${n.role ? ROLE_INFO[n.role].name : "Agent"}`))
        .child(div().flex_none().text_color(t.dim).child(age(Date.now() - n.at))))
      .child(div().whitespace_normal().text_size(13).line_height("18px").text_color(t.foreground).child(clip(n.text, 130)))
      .child(h_flex().flex_wrap().gap(6)
        .children(quick.map((o, i) => button(t, `${id}-o${i}`, clip(o.label, 26), (cx) => cx.spawn(async (cx) => { await this.store.act(cx, n.q.id, "answer", n.space, { id: n.q.id, text: o.label }); }), { busy: this.store.busy.has(n.q.id), tip: o.note })))
        .when(n.kind === "plan", (el) => el.child(button(t, `${id}-yes`, "Approve", (cx) => cx.spawn(async (cx) => { await this.store.act(cx, `plan-${n.space}`, "approve", n.space); }), { busy: this.store.busy.has(`plan-${n.space}`) })))
        .child(button(t, `${id}-open`, n.kind === "plan" ? "See the plan" : quick.length ? "Something else…" : "Reply", (cx) => open(null, cx), { kind: "ghost" })));
  }

  // Finished while you looked elsewhere, in any space. Herdr's toast goes away; this stays until you open it.
  finished(all, known) {
    return agents().filter((a) => a.status === "done").flatMap((a) => {
      const space = all.find((s) => s.id === a.space), job = known.has(a.address) ? this.store.job(a.space) : null;
      if (!space || (known.has(a.address) && !(job?.report && job.lead.terminal === a.address))) return []; // a lead that waits for its crew is not finished
      return [{ a, space, job, title: job ? firstLine(job.goal) : titleOf(a) }];
    }).sort((x, y) => (y.a.since ?? 0) - (x.a.since ?? 0));
  }
  // One line to click: an agent that finished, or one that waits in its own terminal.
  slim(t, id, status, title, sub, at, onClick) {
    const c = t[status];
    return h_flex().id(id).flex_none().px(10).py(7).gap(9).items_center().rounded(9).bg(c + "14").border(1).border_color(c + "33").cursor_pointer().hover((s) => s.bg(c + "22")).on_click((_e, cx) => onClick(cx))
      .child(glyph(t, status, 14))
      .child(v_flex().flex_1().min_w(0).child(div().truncate().text_size(12.5).line_height("17px").font_medium().text_color(t.foreground).child(title))
        .child(div().truncate().text_size(11.5).line_height("15px").text_color(t.muted).child(sub)))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(at ? age(Date.now() - at) : ""));
  }

  // `now`: what it is doing this moment, as a second line.
  row(t, id, status, title, meta, onClick, terminal, now) {
    return h_flex().id(id).h(now ? 42 : 28).px(8).gap(9).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(glyph(t, status, 13))
      .child(v_flex().flex_1().min_w(0).child(div().truncate().text_size(12.5).line_height("17px").text_color(status === "queued" || status === "idle" ? t.dim : status === "done" ? t.muted : t.foreground).child(title))
        .when(Boolean(now), (el) => el.child(div().truncate().text_size(11.5).line_height("16px").text_color(t.dim).child(now))))
      .child(div().flex_none().text_size(11).text_color(status === "blocked" ? t.blocked : t.dim).child(meta))
      .when(Boolean(terminal), (el) => el.child(div().id(`${id}-term`).flex_none().text_color(t.dim).hover((s) => s.text_color(t.foreground)).tooltip("Look at its terminal")
        .on_click((_e, cx) => { cx.stop_propagation(); peek(terminal); }).child(ico("terminal", 13))));
  }

  // Agents the person started themselves stay visible next to the crew.
  others(t, space, known) {
    return agents().filter((a) => a.space === space.id && !known.has(a.address)).map((a) => {
      const fresh = a.status === "done", p = a.program, icon = p?.icon ? (p.tint ? svg(p.icon).size(13).flex_none().text_color(t.muted) : image(p.icon).size(13).flex_none()) : null;
      return this.row(t, `agent-${a.address}`, a.status, titleOf(a), fresh ? "Finished" : a.status === "blocked" ? "Needs you" : a.since ? age(Date.now() - a.since) : "", () => run("agent.focus", { terminal: a.address })).when(fresh, (el) => el.bg(t.done + "14")).when(Boolean(icon), (el) => el.child(icon));
    });
  }

  space(t, s, i, known) {
    const job = this.store.job(s.id), c = counts(job), fill = spaceFill(s.id, i, shared("space.colors")), now = Date.now(), d = changes(job);
    const mine = agents().filter((a) => a.space === s.id && !known.has(a.address)), others = this.others(t, s, known), states = nowTasks(job).map((x) => taskState(job, x)), line = headline(job);
    const waiting = c.blocked || job?.plan === "proposed", ready = Boolean(job?.report);
    const menu = () => openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 260, props: { menu: "space", space: s.id } });
    const select = (_e, cx) => (s.active ? openLead(cx, s.id, job) : run("space.select", { id: s.id }));
    return v_flex().id(`space-${s.id}`).flex_none().rounded(10).p(s.active ? 9 : 0).gap(8).cursor_pointer().on_click(select).on_mouse_down("right", menu)
      .when(s.active, (el) => card(t, el).my(2)).when(!s.active, (el) => el.px(10).py(8).hover((x) => x.bg(t.hover)))
      .child(h_flex().gap(9).items_center()
        .child(avatar(s.name, fill, s.active ? 24 : 22))
        .child(v_flex().flex_1().min_w(0)
          .child(div().truncate().text_size(13).line_height("17px").font_medium().text_color(s.active ? t.foreground : t.muted).child(s.name))
          .child(h_flex().gap(5).items_center().text_size(11).line_height("15px")
            .child(div().min_w(0).truncate().text_color(waiting || (!job && mine.some((a) => a.status === "blocked")) ? t.blocked : ready || (!job && mine.some((a) => a.status === "done")) ? t.done : t.dim).child(line ?? agentLine(mine) ?? s.branch ?? "No agents"))))
        .when(d.add + d.del > 0, (el) => el.child(diffstat(t, d.add, d.del)))
        .when(!s.active && i < 9, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`${i + 1}`))))
      .when(Boolean(job) && states.length > 0, (el) => el.child(div().when(s.active, (x) => x.px(1)).when(!s.active, (x) => x.pl(31)).child(segments(t, states, s.active ? 4 : 3))))
      .when(s.active && Boolean(job), (el) => el
        .child(div().px(1).whitespace_normal().text_size(12.5).line_height("17px").text_color(t.muted).child(clip(firstLine(job.goal), 110)))
        .child(v_flex().mx(-5).gap(1)
          .child(h_flex().id(`lead-${s.id}`).h(28).px(8).gap(9).items_center().rounded(7).hover((x) => x.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); openLead(cx, s.id, job); })
            .child(ico("lead", 13).text_color(t.accent)).child(div().flex_none().text_size(12.5).font_medium().text_color(t.foreground).child("Lead"))
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(job.report ? "Finished" : job.plan === "proposed" ? "Waiting for your approval" : job.lead.now ?? "")))
          .children(nowTasks(job).map((x) => { const st = taskState(job, x);
            return this.row(t, `task-${s.id}-${x.id}`, st, x.title, st === "blocked" ? "asks you" : st === "working" ? age(now - x.started) : ROLE_INFO[x.role].name, (cx) => openLead(cx, s.id, job, { task: x.id }), st === "queued" ? null : x.terminal, st === "working" ? stepLine(x.steps?.at(-1), true) : null); }))))
      .when(others.length > 0, (el) => el.child(v_flex().mx(-5).when(!s.active, (x) => x.ml(22)).gap(1).children(others)));
  }

  rail(t, all, list, known) {
    return v_flex().size_full().items_center().gap(6).pt(4)
      .when(list.length > 0, (el) => el.child(h_flex().id("rail-needs").h(22).min_w(22).px(6).justify_center().items_center().rounded(11).bg(t.blocked + "26").text_color(t.blocked).text_size(11.5).font_bold().tooltip(`${list.length} waiting for you`)
        .on_click((_e, cx) => { const n = list[0]; n.kind === "prompt" ? run("agent.focus", { terminal: n.terminal }) : openLead(cx, n.space, this.store.job(n.space)); }).child(String(list.length))))
      .children(all.map((s, i) => { const job = this.store.job(s.id), c = counts(job), has = (w) => agents().some((a) => a.space === s.id && !known.has(a.address) && a.status === w), st = c.blocked || job?.plan === "proposed" || has("blocked") ? "blocked" : job?.report || has("done") ? "done" : c.working ? "working" : s.status;
        return h_flex().id(`rail-${s.id}`).relative().size(36).items_center().justify_center().rounded(9).tooltip(`${s.name}${job ? ` · ${headline(job)}` : ""}`).when(s.active, (el) => el.bg(t.selected)).hover((x) => x.bg(t.hover)).on_click(() => run("space.select", { id: s.id }))
          .child(avatar(s.name, spaceFill(s.id, i, shared("space.colors")), 24)).when(Boolean(st) && st !== "idle", (el) => el.child(div().absolute().right(3).bottom(3).size(9).rounded_full().bg(tone(t, st)).border(1.5).border_color(t.chrome))); }));
  }

  render() {
    const t = theme(), all = spaces(), { list, known } = this.waiting(all), byId = new Map(all.map((s) => [s.id, s])), shown = list.filter((n) => byId.has(n.space)), done = this.finished(all, known);
    const badge = shown.length ? String(shown.length) : null;
    if (badge !== this.badge) { this.badge = badge; setBadge(badge); }
    setAgentOrder(agents().map((a) => a.address));
    const root = v_flex().id("crew-side").size_full().bg(t.chrome).min_h(0).on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 1) { this.width = size.width; cx.notify(); } });
    if (this.width < 160) return root.child(this.rail(t, all, shown, known));
    const head = (title, n, color) => h_flex().flex_none().h(26).px(8).gap(6).items_center().text_size(11.5).font_medium().text_color(color ?? t.dim).child(title).when(n > 0, (el) => el.child(div().opacity(0.8).child(String(n))));
    return root.child(v_flex().id("crew-scroll").flex_1().min_h(0).px(8).pb(8).gap(3).overflow_y_scrollbar().mode("hover")
      .when(shown.length > 0, (el) => el.child(head("Needs you", shown.length, t.blocked)).child(v_flex().flex_none().gap(6).pb(8).children(shown.slice(0, SHOWN).map((n) => this.need(t, n, byId.get(n.space)))))
        .when(shown.length > SHOWN, (x) => x.child(div().px(8).pb(8).text_size(11.5).text_color(t.dim).child(`${shown.length - SHOWN} more below`))))
      .when(done.length > 0, (el) => el.child(head("Finished", done.length, t.done)).child(v_flex().flex_none().gap(5).pb(8).children(done.slice(0, 5).map((d) => this.slim(t, `done-${d.a.address}`, "done", d.title, `${d.space.name} · ${d.job ? "Crew" : d.a.program?.name ?? "Agent"}`, d.a.since, (cx) => (d.job ? openLead(cx, d.space.id, d.job) : run("agent.focus", { terminal: d.a.address })))))))
      .child(h_flex().flex_none().items_center().justify_between().child(head("Spaces", all.length)).child(button(t, "new-space", null, () => run("space.new"), { kind: "ghost", icon: "plus", tip: "New space" })))
      .children(all.map((s, i) => this.space(t, s, i, known))));
  }
}
