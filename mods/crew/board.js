// The Crew panel follows the shown space. Overview: what needs you, the report, each task. Activity: every step. Changes: every file.
// Opening a task shows its whole story: what it was asked, what it did, what it changed.
import { div, image } from "gpui-kit";
import { TextView, h_flex, v_flex } from "gpui-base";
import { panes, run, settings, shared, spaces, theme, window } from "herdr";
import { AT_ONCE, KINDS, ROLE_INFO, activity, age, chapterTitle, chapters, changes, clock, counts, decisions, firstLine, foundLine, gist, jobName, lasting, leadQuestions, modelName, nextName, nowTasks, openFindings, opening, openQuestions, plain, planWaits, plural, readable, record, short, stepLine, taskOf, repos, reviewers, roundName, roundShort, stages, taskState, toAccept, tokens, waitsFor } from "./model.js";
import { icon } from "./resolve.js";
import { Composer, bindEnter } from "./compose.js";
import { addNote, draftCommit, endReview, openDiff, openReview, reviewedRoots } from "./sidekick.js";
import { Store, liveStatus, openRoles, peek, resume, startLead } from "./store.js";
import { history, summary } from "./history.js";
import { LABEL, button, card, clip, diffstat, facts, glyph, ico, legible, segments, tone } from "./ui.js";

export class Board {
  constructor(cx) {
    this.store = new Store(cx); this.fresh = false; this.pads = new Map(); this.open = new Set(); this.drop = new Map(); this.tab = "overview"; this.view = null; this.page = null; this.period = 30; this.seen = shared("crew.focus")?.n;
    bindEnter(cx);
    cx.timer.every(150, (cx) => this.tick(cx));
    // Files change under a running worker, and in your own hands: the task on screen is read again from git.
    cx.timer.every(4000, (cx) => { if (window()?.visible && this.view) this.reread(cx, this.view); });
  }
  get space() { return spaces().find((s) => s.active)?.id; }
  get job() { return this.store.job(this.space); }

  // Text fields can only be made outside render, and focus may only move from a task: both happen here.
  tick(cx) {
    const id = this.space;
    if (!id) return;
    if (id !== this.was) { this.was = id; this.view = null; this.tab = "overview"; this.fresh = false; this.page = null; cx.notify(); }
    const pad = (key, ...make) => { if (!this.pads.has(key)) { this.pads.set(key, new Composer(...make)); cx.notify(); } };
    pad(`goal ${id}`, "What should the lead do? You can also name a plan file.", (cx, text) => this.start(cx, id, text), [6, 16]);
    pad(`say ${id}`, "Tell the lead…", (cx, text) => this.store.act(cx, "say", "say", id, { to: "lead", text, about: this.view ?? undefined }), [1, 10]);
    for (const q of openQuestions(this.job)) pad(q.id, "Or write your own answer…", (cx, text) => this.answer(cx, id, q.id, text), [1, 10]);
    // Everything accepted (or reverted) in Sidekick's review: nothing is left to accept here either.
    const job = this.job, done = job && reviewedRoots(job), ids = done?.length ? toAccept(job).filter((x) => done.includes(x.root)).map((x) => x.id) : [];
    if (ids.length && !this.store.busy.has("accept")) cx.spawn(async (cx) => { await this.store.act(cx, "accept", "accept", id, { ids, on: true }); });
    const f = shared("crew.focus");
    if (!f || f.space !== id || f.n === this.seen) return;
    this.seen = f.n; this.fresh = false; this.page = null; this.show(cx, f.task ?? null);
    if (f.question) this.pads.get(f.question)?.focus();
  }
  async start(cx, id, goal) {
    const space = spaces().find((s) => s.id === id), last = this.store.job(id), old = last?.id;
    if (!space || !(await startLead(space, goal, last))) return false;
    for (let i = 0; i < 20 && this.store.job(id)?.id === old; i++) await new Promise((r) => cx.timer.after(250, r));
    if (this.space === id) { run("layout.select", { stack: "panel-body", child: "crew" }); run("layout.show", { id: "panel" }); } // the plan is what comes next
    this.fresh = false; this.page = null; this.show(cx, null); return true;
  }
  answer(cx, space, id, text) { return this.store.act(cx, id, "answer", space, { id, text }); }
  reread(cx, id) { if (taskOf(this.job, id)?.root) this.store.quiet(cx, "files", this.space, { id }); }
  show(cx, id) { this.view = id; if (id) this.reread(cx, id); cx.notify(); }
  write(cx) { this.pads.get(`say ${this.space}`)?.focus(); cx.notify(); }
  who(job, id) { return id === "you" ? "You" : id === "lead" ? "Lead" : ROLE_INFO[taskOf(job, id)?.role]?.name ?? "Agent"; }

  header(t, job) {
    const now = nowTasks(job), done = now.filter((x) => x.status === "done").length, n = job.tasks.reduce((a, x) => a + (x.files?.length ?? 0), 0), whole = this.open.has("goal"), name = clip(jobName(job), 120);
    const tab = (id, label) => { const on = this.tab === id; return h_flex().id(`tab-${id}`).h(26).px(10).items_center().rounded(8).cursor_pointer().text_size(12.5).font_medium().text_color(on ? t.foreground : t.dim).when(on, (el) => el.bg(t.selected)).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.tab = id; cx.notify(); }).child(label); };
    return v_flex().flex_none().px(18).pt(16).pb(6).gap(13)
      .child(h_flex().gap(10).items_start()
        .child(v_flex().id("goal-text").flex_1().min_w(0).gap(3).on_click((_e, cx) => { whole ? this.open.delete("goal") : this.open.add("goal"); cx.notify(); }).when(job.goal !== name, (el) => el.cursor_pointer().tooltip(whole ? "Show less" : "Show what you asked for"))
          .child(div().whitespace_normal().text_size(16).line_height("22px").font_semibold().text_color(t.foreground).child(name))
          .when(whole, (el) => el.child(div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.muted).child(job.goal)))
          .child(div().truncate().text_size(12).text_color(t.dim).child(`${now.length ? `${roundShort(job) ? `${roundShort(job)} · ` : ""}${done} of ${now.length} done · ` : ""}${age((job.ended ?? Date.now()) - job.started)} · ${short(tokens(job))} tokens`)))
        .child(this.toHistory(t)).child(button(t, "roles", null, openRoles, { kind: "ghost", icon: "roles", tip: "Agents and models" })))
      .when(now.length > 0, (el) => el.child(segments(t, now.map((x) => taskState(job, x)), 3)))
      .child(h_flex().ml(-10).gap(2).child(tab("overview", "Overview")).child(tab("activity", "Activity")).child(tab("changes", n ? `Changes · ${n}` : "Changes")));
  }

  // The one thing on screen that needs you: a raised card, its answers as one list.
  question(t, job, q, many = 1) {
    const about = taskOf(job, q.about ?? q.from), busy = this.store.busy.has(q.id), own = this.pads.get(q.id), space = this.space;
    return card(t, v_flex().id(`q-${q.id}`).p(16).gap(12).mb(6))
      .child(this.turn(t, true, many > 1 ? `1 of ${many} questions` : `asked ${age(Date.now() - q.at)}${age(Date.now() - q.at) === "now" ? "" : " ago"}`))
      .when(Boolean(about), (el) => el.child(div().mb(-8).truncate().text_size(12).text_color(t.dim).child(`About "${about.title}"`)))
      .child(div().whitespace_normal().text_size(15).line_height("21px").font_medium().text_color(t.foreground).child(q.text))
      .when(q.options.length > 0, (el) => el.child(v_flex().mx(-8).gap(1).children(q.options.map((o, i) =>
        h_flex().id(`q-${q.id}-${i}`).px(8).py(8).gap(11).items_start().rounded(9).when(busy, (x) => x.opacity(0.5)).when(!busy, (x) => x.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => cx.spawn(async (cx) => { await this.answer(cx, space, q.id, o.label); })))
          .child(div().mt(2).size(15).flex_none().rounded_full().border(1.5).border_color(t.dim))
          .child(v_flex().flex_1().min_w(0).gap(1).child(h_flex().gap(8).items_center().child(div().min_w(0).whitespace_normal().text_size(13).line_height("19px").font_medium().text_color(t.foreground).child(o.label)).when(Boolean(o.pick), (x) => x.child(div().flex_none().text_size(11.5).text_color(t.accent).child("Suggested"))))
            .when(Boolean(o.note), (x) => x.child(div().whitespace_normal().text_size(12).line_height("17px").text_color(t.dim).child(o.note))))))))
      .when(Boolean(own), (el) => el.child(own.render(t, `own-${q.id}`)));
  }


  plan(t, job) {
    const next = job.tasks.filter((x) => x.status === "queued");
    const line = stages(next).every((s) => s.length === 1); // one after another needs no "after 1"
    const place = (id) => next.findIndex((y) => y.id === id) + 1 || id.slice(1);
    return card(t, v_flex().id("plan").p(16).gap(14).mb(6))
      .child(v_flex().gap(6).child(this.turn(t, true)).child(h_flex().gap(8).items_center().child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).whitespace_normal().child(job.names?.[job.round ?? 1] ?? (job.round > 1 ? "The next tasks are ready" : "The plan is ready"))).child(div().flex_none().text_size(12).text_color(t.dim).child([plural(next.length, "task"), this.order(next)].filter(Boolean).join("  ·  ")))))
      .child(v_flex().gap(14).children(this.flow(t, next, (x) => { const i = next.indexOf(x), k = `brief-${x.id}`, all = this.open.has(k), brief = x.brief ?? "";
        return h_flex().id(k).gap(11).items_start().when(brief.length > 0, (el) => el.cursor_pointer().on_click((_e, cx) => { all ? this.open.delete(k) : this.open.add(k); cx.notify(); }))
          .child(div().w(15).flex_none().text_size(12).line_height("19px").text_color(t.dim).child(String(i + 1)))
          .child(v_flex().flex_1().min_w(0).gap(2).child(div().whitespace_normal().text_size(13.5).line_height("19px").font_medium().text_color(t.foreground).child(x.title))
            .child(facts(t, [ROLE_INFO[x.role].name, modelName(x.ran ?? x.model), x.repo, !line && x.after?.length && `after ${x.after.map(place).join(", ")}`]))
            .when(Boolean(x.commit), (el) => el.child(h_flex().gap(6).items_center().text_size(12.5).line_height("18px").text_color(t.accent).child(ico("commit", 13)).child("Commits when its checks pass. Never pushes")))
            .when(all, (el) => el.child(div().pt(3).whitespace_normal().text_size(12.5).line_height("18px").text_color(t.muted).child(this.rich(k, brief)))))
          .when(brief.length > 0, (el) => el.child(div().flex_none().pt(3).child(ico(all ? "down" : "right", 13).text_color(t.dim)))); }, 14)))
      .when(next.some((x) => x.role === "worker"), (el) => el.child(this.guard(t, next.some((x) => x.role === "reviewer") ? "A reviewer checks this round, security included" : null, "No review in this round", "Add a review")))
      .when(Boolean(job.later?.length), (el) => el.child(this.later(t, job)))
      .child(div().whitespace_normal().text_size(12).line_height("17px").text_color(t.dim).child("Nothing runs until you start it. It can wait as long as you like."))
      .child(h_flex().flex_wrap().gap(7).child(button(t, "approve", "Approve and start", (cx) => cx.spawn(async (cx) => { await this.store.act(cx, "approve", "approve", this.space); }), { kind: "primary", busy: this.store.busy.has("approve") }))
        .when(Boolean(job.later?.length), (el) => el.child(button(t, "approve-all", "Start everything", (cx) => cx.spawn(async (cx) => { await this.store.act(cx, "approve", "approve", this.space, { all: true }); }), { tip: "Later rounds start without asking. You can take this back" })))
        .child(button(t, "revise", "Ask for changes", (cx) => this.write(cx), { kind: "ghost" })));
  }
  // The way after this round, as the lead sees it now.
  later(t, job) {
    const all = this.open.has("later"), list = all ? job.later : job.later.slice(0, 4), more = job.later.length - list.length;
    return v_flex().id("later").flex_none().gap(3).when(job.later.length > 4, (el) => el.cursor_pointer().on_click((_e, cx) => { all ? this.open.delete("later") : this.open.add("later"); cx.notify(); }))
      .child(div().text_size(12).font_medium().text_color(t.dim).child("After this"))
      .children(list.map((s) => div().whitespace_normal().text_size(12.5).line_height("17px").text_color(t.muted).child(s))).when(more > 0, (el) => el.child(div().text_size(12).text_color(t.dim).child(`${more} more`)));
  }
  // Tasks in the order they run. Those that run at the same time stand together in a frame; the rest follow each other on one line.
  flow(t, tasks, row, gap = 0) {
    const all = stages(tasks), cap = this.job.atOnce || AT_ONCE;
    return all.map((s, i) => (s.length === 1 ? row(s[0], i === all.length - 1 || all[i + 1].length > 1)
      : v_flex().id(`same-${s[0].id}`).flex_none().my(gap ? 0 : 5).p(gap ? 12 : 0).pt(9).gap(gap).rounded(12).border(1).border_color(t.foreground + "1f")
        .child(h_flex().px(gap ? 0 : 8).gap(8).items_center().text_size(11.5).line_height("16px").text_color(t.dim).child(ico("parallel", 14)).child(s.length > cap && s.some((x) => !x.started) ? `${s.length} side by side, ${cap} at a time` : `${s.length} at the same time`)).children(s.map((x) => row(x, true)))));
  }
  order(tasks) { const all = stages(tasks), most = Math.max(...all.map((s) => s.length)); return tasks.length < 2 ? null : most > 1 ? `Up to ${Math.min(most, this.job.atOnce || AT_ONCE)} at the same time` : "One after another"; }
  // A round on the way: a line you can open. `mark` is its state.
  stop(t, id, mark, name, sub, onClick) {
    return h_flex().id(id).flex_none().min_h(30).px(8).py(5).gap(12).items_start().rounded(10).when(Boolean(onClick), (el) => el.cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => onClick(cx)))
      .child(div().pt(2).child(mark)).child(div().flex_1().min_w(0).whitespace_normal().text_size(13).line_height("19px").text_color(t.muted).child(name)).when(Boolean(sub), (el) => el.child(div().flex_none().text_size(11.5).line_height("19px").text_color(t.dim).child(sub)));
  }
  flip(key) { return (cx) => { this.open.has(key) ? this.open.delete(key) : this.open.add(key); cx.notify(); }; }
  // The rounds before this one, one line each; the two newest are always in sight.
  // Everything finished earlier is one line; open, it lists the rounds, and each round its tasks.
  before(t, job) {
    const now = nowTasks(job), old = job.tasks.filter((x) => !now.includes(x)), all = [...new Set(old.map((x) => x.round ?? 1))], shown = this.open.has("old"), wait = toAccept(job).filter((x) => old.includes(x)).length;
    if (!all.length) return [];
    return [this.stop(t, "old", ico(shown ? "down" : "right", 14).text_color(t.dim), all.length === 1 ? `Done before: ${roundName(job, all[0])}` : `Done before: ${all.length} rounds`, wait ? `${wait} to check` : plural(old.length, "task"), this.flip("old")), ...(!shown ? [] : all.flatMap((r) => {
      const list = old.filter((x) => (x.round ?? 1) === r), key = `round-${r}`, open = this.open.has(key) || all.length === 1, bad = list.some((x) => x.status === "failed");
      return [...(all.length === 1 ? [] : [v_flex().flex_none().pl(18).child(this.stop(t, key, glyph(t, bad ? "failed" : "done", 15), roundName(job, r), plural(list.length, "task"), this.flip(key)))]), ...(open ? [v_flex().flex_none().pl(all.length === 1 ? 18 : 36).children(list.map((x, i) => this.task(t, job, x, i === list.length - 1)))] : [])];
    }))];
  }
  // What comes after this round, and whether it asks you first.
  // What comes after this round, and whether it asks you first.
  after(t, job) {
    if (!job.later?.length) return null;
    const open = this.open.has("later"), auto = Boolean(job.auto), busy = this.store.busy.has("auto");
    return v_flex().flex_none()
      .child(this.stop(t, "after", ico(open ? "down" : "right", 14).text_color(t.dim), `Still in the plan: ${job.later.length === 1 || open ? plural(job.later.length, "part") : `${clip(job.later[0], 60)}, and ${job.later.length - 1} more`}`, null, this.flip("later")))
      .when(open, (el) => el.child(v_flex().pl(18).children(job.later.map((s, i) => this.stop(t, `after-${i}`, ico("queued", 15).text_color(t.dim), s)))))
      .child(h_flex().id("auto").px(8).py(6).gap(10).items_center().rounded(10).when(!busy, (el) => el.cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => cx.spawn(async (cx) => { await this.store.act(cx, "auto", "auto", this.space, { on: !auto }); })))
        .child(div().flex_1().min_w(0).whitespace_normal().text_size(12.5).line_height("18px").text_color(t.muted).child(auto ? "The next ones start without asking you" : "Ask me before the next one starts"))
        .child(h_flex().w(28).h(16).p(2).flex_none().rounded(8).bg(auto ? t.selected : t.accent).when(!auto, (el) => el.justify_end()).child(div().size(12).rounded_full().bg(auto ? t.muted : t.background))));
  }

  // Whether someone checks the change: said either way, with a way to get it.
  guard(t, yes, no, label) {
    const space = this.space;
    return h_flex().gap(9).items_center().child(ico("reviewer", 14).text_color(yes ? t.ansi2 : t.dim)).child(div().flex_1().min_w(0).whitespace_normal().text_size(12.5).line_height("18px").text_color(yes ? t.muted : t.dim).child(yes ?? no))
      .when(!yes, (el) => el.child(button(t, "add-review", label, (cx) => cx.spawn(async (cx) => { await this.store.act(cx, "review", "review", space); }), { busy: this.store.busy.has("review"), tip: "The lead adds an agent that reads the change, security included" })));
  }
  // While the person has to decide, each problem has a tick: on means it gets fixed. Small ones start off. Afterwards it says what was decided.
  chosen(x) { return x.summary.findings.flatMap((f, i) => (this.drop.get(`${x.id}-${x.ended}-${i}`) ?? f.level !== "low" ? [i] : [])); }
  findings(t, job, x) {
    const wait = openFindings(job).includes(x), on = wait ? this.chosen(x) : x.decided?.fix ?? [];
    return v_flex().mx(-8).children(x.summary.findings.map((f, i) => { const yes = on.includes(i), key = `${x.id}-${x.ended}-${i}`, open = this.open.has(`find-${key}`), short = opening(f.text, 170), level = f.level === "high" ? t.ansi1 : f.level === "medium" ? t.ansi3 : t.dim;
      return h_flex().id(`find-${key}`).px(8).py(7).gap(11).items_start().rounded(9).when(wait, (el) => el.cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => { this.drop.set(key, !yes); cx.notify(); }))
        .when(wait, (el) => el.child(h_flex().mt(1).size(16).flex_none().rounded(5).items_center().justify_center().when(yes, (y) => y.bg(t.solid).child(ico("check", 11).text_color(t.solid_foreground))).when(!yes, (y) => y.border(1.5).border_color(t.dim))))
        .child(v_flex().flex_1().min_w(0).gap(1).child(div().whitespace_normal().text_size(13).line_height("19px").text_color(t.foreground).child(short && !open ? short : plain(readable(f.text))))
          .when(open && Boolean(f.detail), (el) => el.child(div().py(4).whitespace_normal().text_size(12.5).line_height("19px").text_color(t.muted).child(this.rich(`f-${key}`, f.detail))))
          .child(h_flex().gap(7).text_size(12).line_height("17px").child(div().flex_none().font_medium().text_color(level).child({ high: "High", medium: "Medium" }[f.level] ?? "Low")).child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(f.where ? f.where.split("/").slice(-2).join("/") : "")).when(Boolean(x.decided), (el) => el.child(div().flex_none().text_color(yes ? t.ansi2 : t.dim).child(yes ? "To be fixed" : "Left as it is"))).when(Boolean(short || f.detail), (el) => el.child(div().flex_none().child(this.more(t, `find-${key}`, open))))));
    }));
  }
  problems(t, job, x) {
    return card(t, v_flex().id(`problems-${x.id}`).p(16).gap(8).mb(6))
      .child(this.turn(t, true)).child(h_flex().gap(8).items_start().child(v_flex().flex_1().min_w(0).gap(4).child(div().whitespace_normal().text_size(15).line_height("21px").font_semibold().text_color(t.foreground).child(`The review found ${foundLine(x.summary.findings)}`)).child(div().whitespace_normal().text_size(13).line_height("19px").text_color(t.muted).child("Tick what should be fixed, then confirm below. Nothing goes on until you decide."))))
      .child(this.findings(t, job, x));
  }
  // The decision itself stays in sight however long the list is.
  verdict(t, job, x) {
    const pick = this.chosen(x), all = x.summary.findings, id = this.space, busy = this.store.busy.has("decide"), bad = all.filter((f, i) => f.level === "high" && !pick.includes(i)).length;
    const go = (fix) => (cx) => cx.spawn(async (cx) => { const closed = !liveStatus(job.lead.terminal); if ((await this.store.act(cx, "decide", "decide", id, { id: x.id, fix, closed })) && closed && fix.length) resume(spaces().find((y) => y.id === id), "lead", "Lead"); });
    return v_flex().id("verdict").flex_none().mx(8).mt(6).px(14).py(11).gap(9).rounded(14).bg(t.foreground + "0a").border(1).border_color(t.foreground + "12")
      .child(div().whitespace_normal().text_size(12.5).line_height("18px").text_color(bad ? t.ansi1 : t.muted).child(bad ? `${plural(bad, "serious problem")} would stay in the code` : "The fixes are reviewed again before the plan goes on"))
      .child(h_flex().flex_wrap().gap(7).child(button(t, "fix-them", pick.length === all.length ? `Fix all ${all.length}` : `Fix ${pick.length} of ${all.length}`, go(pick), { kind: "primary", icon: "pencil", busy, off: !pick.length }))
        .child(button(t, "leave-them", "Leave them all", go([]), { kind: "ghost", off: busy, tip: "Goes on without fixing. They stay listed on the review's page" })));
  }

  // A question and its answer are one thing. Only one that waits for you is marked.
  exchange(t, job, q) {
    const mine = q.to !== "lead", own = q.by === "lead" && q.basis !== "person", from = q.source || ({ goal: "from your goal", plan: "from the plan", code: "from the code", person: "as you decided" }[q.basis] ?? "");
    return this.talked(t, `qa-${q.id}`, [{ who: this.who(job, q.from), note: mine ? "asked you" : "asked the lead", text: q.text }, ...(q.answer ? [{ who: q.by === "lead" ? "Lead" : "You", note: q.by === "lead" ? `answered${from ? `, ${from}` : ""}` : "answered", text: q.answer }] : [{ who: mine ? "You" : "Lead", note: "", text: mine ? "Waiting for your answer" : "Is on it" }])], q.at,
      { hot: mine && !q.answer, foot: own ? h_flex().ml(-11).child(button(t, `change-${q.id}`, "Decide differently", (cx) => { this.show(cx, taskOf(job, q.from) ? q.from : null); this.write(cx); }, { kind: "ghost", tip: "Tell the lead what it should be; it passes that on" })) : null });
  }
  // Settled without you. Usually fine, but you should not have to find out from the code.
  decided(t, job) {
    const list = decisions(job), open = this.open.has("decided");
    return !list.length ? [] : [this.stop(t, "decided", ico("bulb", 15).text_color(t.dim), `The lead answered ${plural(list.length, "question")} without asking you`, open ? "Hide" : "Look", this.flip("decided")),
      ...(open ? list.map((q) => v_flex().id(`dec-${q.id}`).flex_none().ml(27).px(8).py(7).gap(2).rounded(10).cursor_pointer().hover((h) => h.bg(t.hover)).tooltip("Open the task, to read it all or decide differently").on_click((_e, cx) => this.show(cx, q.from))
        .child(div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.dim).child(clip(q.text, 160))).child(div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.foreground).child(clip(q.answer, 200)))) : [])];
  }
  // First thing to read: does it need you, and what is going on.
  // The top of the overview says one thing: whose turn it is, what is going on, and the one thing to do about it.
  now(t, job) {
    const asks = openQuestions(job), found = openFindings(job), now = nowTasks(job), id = this.space, lead = liveStatus(job.lead.terminal);
    if (asks.length) return [this.question(t, job, asks[0], asks.length)];
    if (found.length) return [this.problems(t, job, found[0])];
    if (planWaits(job)) return [this.plan(t, job)];
    const held = [job.lead, ...now.filter((x) => !x.ended)].find((x) => liveStatus(x.terminal) === "blocked");
    if (held) return [this.notice(t, { hot: true, title: held === job.lead ? "The lead waits at a prompt" : `"${held.title}" waits at a prompt`, text: "Claude asks something in its own terminal, such as a permission or whether you trust this folder. Answer it there.", acts: [button(t, "held", "Open its terminal", () => peek(held.terminal), { kind: "primary", icon: "terminal" })] })];
    if (job.report) return [this.report(t, job)];
    const on = now.filter((x) => x.status === "working").length, next = now.filter((x) => x.status === "queued").length, broken = now.filter((x) => x.status === "failed").length;
    if (now.length && !on && !next && !leadQuestions(job).length && lead !== "working") return [this.notice(t, { hot: true, title: broken ? `${plural(broken, "task")} did not finish` : "The tasks are done, without a report", text: `The lead stopped here. Let it ${broken ? "finish what is missing" : "check the work and report"}, or tell it below what you want instead.`,
      acts: [button(t, "go-on", broken ? "Finish what is missing" : "Check and report", (cx) => cx.spawn(async (cx) => { await this.store.act(cx, "goon", "goon", id); }), { kind: "primary", busy: this.store.busy.has("goon"), tip: "The lead looks at where the job stands, finishes it and reports" }), ...(broken ? [] : this.commits(t, job, clip(firstLine(job.goal), 72))), button(t, "finish", "Finish job", (cx) => this.finish(cx, job), { kind: "ghost", icon: "check", busy: this.store.busy.has("finish"), tip: "Closes the crew and shows the summary. You can reopen it" })] })];
    return [this.notice(t, { title: !now.length ? "The lead is getting to know the project" : on ? `${plural(on, "agent")} at work${next ? `, ${plural(next, "task")} to go` : ""}` : "The lead looks at the results", text: !now.length ? "The plan shows up here, usually within a minute." : leadQuestions(job).length ? "The lead is answering a question from one of them." : "You don't have to do anything. The lead reports here, or asks you." })];
  }
  notice(t, { hot, title, text, acts = [] }) {
    return card(t, v_flex().id("now").p(16).gap(12).mb(8)).child(v_flex().gap(6).child(this.turn(t, hot))
      .child(div().whitespace_normal().text_size(15).line_height("21px").font_semibold().text_color(t.foreground).child(title)).child(div().whitespace_normal().text_size(13).line_height("19px").text_color(t.muted).child(text)))
      .when(acts.length > 0, (el) => el.child(h_flex().flex_wrap().gap(7).children(acts)));
  }
  // Every card at the top starts with whose turn it is.
  turn(t, hot, right) { return h_flex().gap(7).items_center().text_size(12).line_height("17px").child(hot ? ico("question", 13).text_color(t.blocked) : ico("spinner", 13).text_color(t.working).spin(1100)).child(div().flex_1().font_medium().text_color(hot ? t.blocked : t.muted).child(hot ? "Your turn" : "The crew is working")).when(Boolean(right), (el) => el.child(div().flex_none().text_color(t.dim).child(right))); }
  commits(t, job, message) { const id = this.space; return repos(job).map((x, _i, a) => button(t, `commit-${x.root}`, a.length > 1 ? `Commit ${x.repo}…` : "Commit…", (cx) => draftCommit(cx, spaces().find((y) => y.id === id), x, message), { icon: "commit", tip: `Opens the Git panel on ${x.repo} with a message ready. To let an agent do it, ask the lead` })); }

  // Agents write long. Two or three lines are enough at first; a click shows the rest.
  prose(t, key, text, most, size = 13) {
    const all = this.open.has(key), short = opening(text, most);
    return v_flex().gap(3).child(div().whitespace_normal().text_size(size).line_height(size > 12.5 ? "20px" : "18px").text_color(t.foreground).child(short && !all ? short : this.rich(key, text))).when(Boolean(short), (el) => el.child(this.more(t, key, all)));
  }
  // What agents write is Markdown: lists and bold text are shown as such.
  rich(key, text) { return TextView.markdown(`md-${key}`, readable(text)).raw_html(false).selectable(true); }
  more(t, key, all) { return h_flex().child(div().id(`${key}-more`).cursor_pointer().text_size(12).line_height("17px").text_color(t.accent).on_click((_e, cx) => { cx.stop_propagation(); this.flip(key)(cx); }).child(all ? "Show less" : "Show more")); }
  fact(t, label, text) { return h_flex().gap(10).items_start().text_size(12.5).line_height("18px").child(div().w(56).flex_none().text_color(t.dim).child(label)).child(div().flex_1().min_w(0).child(this.prose(t, `fact-${label}-${this.view ?? "job"}`, text, this.view ? 240 : 130))); }
  // What is still open can go to Sidekick's Notes, so it is not lost with the job.
  left(t, id, text) { const space = this.space; return h_flex().gap(4).items_start().child(div().flex_1().min_w(0).child(this.fact(t, "Left", text))).child(div().flex_none().mt(-5).child(button(t, id, null, () => addNote(space, text), { kind: "ghost", icon: "note", tip: "Add to Notes" }))); }

  // One line of the timeline per task: what it is, what it is doing or did. `last` ends the hairline.
  // A task in the list: its name and state. Only one that is busy or in trouble says more; the rest is on its own page.
  task(t, job, x, last = true) {
    const st = taskState(job, x), prompt = liveStatus(x.terminal) === "blocked" && !x.ended, on = st === "working", many = new Set(job.tasks.map((y) => y.repo)).size > 1;
    const line = prompt ? "Waiting at a prompt in its terminal" : openFindings(job).includes(x) ? null : st === "blocked" ? "Waiting for your answer" : on && leadQuestions(job).some((q) => q.from === x.id) ? "Asked the lead" : on ? clip(stepLine(x.steps?.at(-1), true), 90) + lasting(x.steps?.at(-1), Date.now()) || "Starting" : st === "failed" ? gist(x.summary?.result) : st === "queued" ? waitsFor(job, x) : null;
    const side = st === "done" && x.role === "worker" ? (x.accepted ? "Accepted" : "To check") : x.summary?.findings?.length ? plural(x.summary.findings.length, "problem") : on && x.started ? age(Date.now() - x.started) : null;
    return h_flex().id(`task-${x.id}`).relative().flex_none().px(8).py(7).gap(12).items_start().rounded(10).cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => this.show(cx, x.id))
      .when(!last, (el) => el.child(div().absolute().left(15).top(28).bottom(-7).w(1).bg(t.foreground + "14")))
      .child(div().pt(2).child(glyph(t, prompt ? "blocked" : st, 15)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().whitespace_normal().text_size(13).line_height("19px").text_color(st === "queued" ? t.muted : t.foreground).when(on || st === "failed", (el) => el.font_medium()).child(x.title))
        .when(Boolean(line || many), (el) => el.child(div().truncate().text_size(12).line_height("17px").text_color(st === "failed" ? t.muted : t.dim).child([many && x.repo, line].filter(Boolean).join("  ·  ")))))
      .when(Boolean(side), (el) => el.child(div().flex_none().text_size(12).line_height("19px").text_color(side === "To check" ? t.accent : t.dim).child(side)));
  }

  // `on` false takes it back. Once a repo has nothing left to accept, Sidekick's review of it ends too.
  async accept(cx, job, ids, on = true) {
    if (!(await this.store.act(cx, "accept", "accept", this.space, { ids, on })) || !on) return;
    const now = this.job;
    for (const r of repos(now)) if (r.tasks.every((x) => x.accepted)) endReview(now, r.root);
  }

  // The report: what is true now, and one way on. What backs it up is folded.
  report(t, job) {
    const r = job.report, d = changes(job), wait = toAccept(job), id = this.space, more = job.later?.length ?? 0, busy = this.store.busy.has("next"), found = reviewers(job).filter((x) => x.summary), fold = (key, title, hint, body) => this.fold(t, `report-${key}`, title, hint, body);
    const go = (all) => (cx) => cx.spawn(async (cx) => { const closed = !liveStatus(job.lead.terminal); if ((await this.store.act(cx, "next", "next", id, { all, closed })) && closed) resume(spaces().find((y) => y.id === id), "lead", "Lead"); });
    return card(t, v_flex().id("report").p(16).pb(6).gap(12).mb(8))
      .child(v_flex().gap(6).child(this.turn(t, true, d.add + d.del ? `+${d.add} −${d.del}` : null)).child(div().whitespace_normal().text_size(15).line_height("21px").font_semibold().text_color(t.foreground).child(more ? `${roundShort(job) || "This part"} is done` : "Everything planned is done")).child(this.prose(t, `result-${job.id}`, r.result, 220, 13)))
      .when(more > 0, (el) => el.child(div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.muted).child(`Next: ${job.later[0]}`)))
      .child(h_flex().flex_wrap().gap(7).items_center()
        .when(more > 0, (el) => el.child(button(t, "next", `Continue to ${nextName(job) === "Next round" ? "the next part" : nextName(job)}`, go(false), { kind: "primary", busy, tip: "The same lead plans it, and shows you the tasks before anything starts" })))
        .when(wait.length > 0, (el) => el.child(button(t, "next-task", `Check ${plural(wait.length, "change")}`, (cx) => this.show(cx, wait[0].id), { kind: more ? "soft" : "primary", icon: "diff", tip: "Opens the first one. Accepting it opens the next" })))
        .children(this.commits(t, job, r.commit ?? clip(firstLine(job.goal), 72)))
        .when(more > 1, (el) => el.child(button(t, "next-all", "Run everything left", go(true), { kind: "ghost", off: busy, tip: "Every part starts without asking. You can take this back" })))
        .child(button(t, "finish", "Finish job", (cx) => this.finish(cx, job), { kind: more || wait.length ? "ghost" : "primary", icon: "check", busy: this.store.busy.has("finish"), tip: "Closes the crew and shows the summary: results, time and AI used. You can reopen it" })))
      .child(v_flex()
        .when(Boolean(r.left), (el) => el.child(fold("left", "Still to do", gist(r.left), () => v_flex().gap(6).child(this.prose(t, "report-left-text", r.left, 400)).child(h_flex().child(button(t, "report-left", "Add to Notes", () => addNote(id, r.left), { icon: "note" }))))))
        .when(Boolean(r.tests), (el) => el.child(fold("tests", "How it was checked", gist(r.tests), () => this.prose(t, "report-tests-text", r.tests, 400))))
        .when(repos(job).length > 0, (el) => el.child(found.length ? fold("review", "Review", found.some((x) => x.summary.findings?.length) ? foundLine(found.flatMap((x) => x.summary.findings ?? [])) : "No problems found", () => v_flex().gap(6).children(found.map((x) => h_flex().child(button(t, `open-${x.id}`, clip(x.title, 48), (cx) => this.show(cx, x.id), { icon: "reviewer" }))))) : div().py(8).border_t(1).border_color(t.foreground + "14").child(this.guard(t, null, "Nobody reviewed this part", "Ask for a review")))));
  }

  // The same rows as Sidekick's Git panel: file icon, name, folder, and the letter git uses. A click opens its diff.
  files(t, x) {
    return v_flex().mx(-7).children((x.files ?? []).map((f, i) => { const at = f.path.lastIndexOf("/") + 1, color = f.st === "A" ? t.ansi2 : f.st === "D" ? t.ansi1 : t.ansi3;
      return h_flex().id(`file-${x.id}-${i}`).h(28).px(7).gap(8).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(`${f.path}\nClick to see the diff`).on_click(() => openDiff(x, f))
        .child(image(icon(f.path)).size(16).flex_none())
        .child(div().flex_shrink_0().max_w("55%").truncate().text_size(12.5).text_color(f.st === "D" ? t.dim : t.foreground).child(f.path.slice(at)))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(f.path.slice(0, at).replace(/\/$/, "")))
        .child(diffstat(t, f.add, f.del))
        .child(div().flex_none().w(14).text_center().text_size(11).font_medium().text_color(color).child(f.st)); }))
      .when(x.hidden > 0, (el) => el.child(div().px(7).py(4).whitespace_normal().text_size(12).text_color(t.dim).child(`${plural(x.hidden, "changed file")} left out: the name looks like a secret`)));
  }

  // One line of history: mark, words, time. The command and its output open with a click; a failure is marked, not spelled out:
  // agents try things, and the result says what counts.
  step(t, key, s) {
    const k = KINDS[s.kind], bad = s.ok === false || s.kind === "failed", open = this.open.has(key), output = [s.cmd && `$ ${s.cmd}`, s.out].filter(Boolean).join("\n"), more = Boolean(output), words = clip(k ? stepLine(s, s.live) : gist(s.text), s.live ? 90 : 400) + (s.live ? lasting(s, Date.now()) : "");
    const icon = bad ? "x" : s.live ? "spinner" : k?.icon ?? { plan: "lead", yes: "check", done: "check" }[s.kind] ?? "queued", color = bad ? t.ansi1 : s.live ? t.working : s.kind === "done" || s.kind === "yes" ? t.done : t.dim, mark = ico(icon, 14).text_color(color);
    return this.row(t, key, s.live ? mark.spin(1100) : mark, words, s.at, { loud: !k || s.live || bad, wrap: !k || open || s.live || Boolean(s.cmd), more: more && bad ? (open ? "down" : "right") : null, onClick: more ? this.flip(key) : null, body: open && more ? v_flex().px(10).py(7).rounded(8).bg(t.foreground + "0a").font_family(settings().font_family).text_size(11.5).line_height("16px").text_color(bad ? t.foreground : t.muted).children(output.split("\n").map((l) => div().whitespace_normal().child(l || " "))) : null });
  }
  row(t, key, mark, words, at, { loud, wrap, onClick, body, more } = {}) {
    return h_flex().id(`step-${key}`).flex_none().gap(11).py(5).px(7).items_start().rounded(8).when(Boolean(onClick), (el) => el.cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => onClick(cx)))
      .child(div().pt(2).child(mark))
      .child(v_flex().flex_1().min_w(0).gap(5).child(h_flex().gap(6).items_center().child(((el) => (wrap ? el.whitespace_normal() : el.truncate()))(div().min_w(0).text_size(12.5).line_height("18px").text_color(loud ? t.foreground : t.muted)).child(words)).when(Boolean(more), (el) => el.child(ico(more, 11).text_color(t.dim)))).when(Boolean(body), (el) => el.child(body)))
      .child(div().flex_none().text_size(11).line_height("18px").text_color(t.dim).child(clock(at)));
  }
  // Whatever a story holds: folded steps, a question with its answer, a message, or one step.
  entry(t, job, key, y) {
    if (y.q) return this.exchange(t, job, y.q);
    if (y.kind === "say") return this.talked(t, `m-${key}`, [{ who: this.who(job, y.who), to: y.to && this.who(job, y.to), text: y.text }, ...(y.reply ? [{ who: "Lead", note: "answered", text: y.reply }] : [])], y.at);
    if (!y.sort) return this.step(t, key, y);
    const open = this.open.has(key);
    return this.row(t, key, ico({ look: "file", edit: "pencil", run: "terminal" }[y.sort], 14).text_color(t.dim), chapterTitle(y), y.at, { more: open ? "down" : "right", onClick: this.flip(key), body: open ? v_flex().ml(-7).children(y.steps.map((s, i) => this.step(t, `${key}-${i}`, s))) : null });
  }
  // People and agents talking stand out from the work around them: who, then their words, on one quiet surface.
  talked(t, id, parts, at, { hot, foot } = {}) {
    return v_flex().id(id).flex_none().my(6).px(13).py(11).gap(11).rounded(12).bg(t.foreground + "0a").border(1).border_color(hot ? t.blocked : t.foreground + "12")
      .children(parts.map((p, i) =>  v_flex().gap(3).when(i > 0, (el) => el.pt(11).border_t(1).border_color(t.foreground + "12"))
          .child(h_flex().gap(6).items_center().text_size(12).line_height("17px").child(div().font_semibold().text_color(t.foreground).child(p.who)).child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(p.to ? `to ${p.to.toLowerCase()}` : p.note ?? "")).when(!i, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(clock(at)))))
          .child(this.prose(t, `${id}-${i}`, p.text, 320))))
      .when(Boolean(foot), (el) => el.child(foot));
  }

  // A task's page is a few titled parts under a line each, so you can tell at a glance where you are.
  section(t, title, right, body) { return v_flex().flex_none().pt(14).gap(8).border_t(1).border_color(t.foreground + "14").child(h_flex().min_h(24).items_center().gap(8).child(div().flex_1().text_size(13).font_semibold().text_color(t.foreground).child(title)).when(Boolean(right), (el) => el.child(right))).child(body); }
  // A part you rarely need: closed, with its gist beside the title.
  fold(t, key, title, hint, body) {
    const open = this.open.has(key);
    return v_flex().flex_none().border_t(1).border_color(t.foreground + "14")
      .child(h_flex().id(key).min_h(40).gap(10).items_center().cursor_pointer().on_click((_e, cx) => this.flip(key)(cx)).child(div().flex_none().text_size(13).font_semibold().text_color(t.foreground).child(title)).child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.dim).child(open ? "" : hint ?? "")).child(ico(open ? "down" : "right", 13).text_color(t.dim)))
      .when(open, (el) => el.child(div().pb(14).child(body())));
  }

  detail(t, job, x) {
    const st = taskState(job, x), s = x.summary, asked = job.questions.filter((q) => q.from === x.id || q.about === x.id), space = this.space, quiet = (text) => div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.dim).child(text);
    // Its questions, your answers and messages belong in the same story as its steps.
    const story = [...(x.steps ?? []).map((y, i, a) => (st === "working" && (y.key ? !y.end : i === a.length - 1 && y.ok == null) ? { ...y, live: true } : y)), ...asked.map((q) => ({ at: q.at, q })), ...(job.talk ?? []).filter((m) => m.from === x.id || m.to === x.id || m.about === x.id).filter((m) => m.at !== this.newest(job)?.at).map((m) => ({ ...m, kind: "say", who: m.from }))].sort((a, b) => a.at - b.at);
    const nextUp = toAccept(job).find((y) => y.id !== x.id);
    // While it works you want to see what it does; afterwards, what came out.
    const count = (x.steps?.length ?? 0) + (x.dropped ?? 0), going = st === "working", failed = st === "failed";
    const files = x.role !== "worker" || !x.files?.length ? null : this.section(t, `Files changed · ${x.files.length}`, button(t, "review", "Review changes", (cx) => cx.spawn(async () => { await openReview(job, x.root); }), { icon: "diff", tip: `Every change in ${x.repo}, to accept or revert one by one` }), this.files(t, x));
    const steps = () => v_flex().mx(-7).when(Boolean(x.dropped), (e) => e.child(div().px(7).child(quiet(`The first ${plural(x.dropped, "step")} are only in its terminal.`)))).children(chapters(story).map((y, i) => this.entry(t, job, `${x.id}-${y.at}-${i}`, y)));
    const said = (label, text) => v_flex().gap(2).child(div().text_size(12).text_color(t.dim).child(label)).child(this.prose(t, `said-${label}-${x.id}`, text, 260, 12.5));
    const checks = [["Tests", s?.tests], ["Security", s?.security]].filter(([, y]) => y);
    return v_flex().gap(16)
      .child(v_flex().gap(10)
        .child(h_flex().gap(9).items_start().child(div().pt(3).child(glyph(t, st, 15))).child(div().flex_1().min_w(0).whitespace_normal().text_size(16).line_height("22px").font_semibold().text_color(t.foreground).child(x.title)))
        .child(div().pl(24).mt(-6).child(facts(t, [LABEL[st], ROLE_INFO[x.role].name, modelName(x.ran ?? x.model), x.repo, x.branch, x.started && age((x.ended ?? Date.now()) - x.started), x.tokens && `${short(x.tokens)} tokens`])))
        .child(h_flex().flex_wrap().gap(6)
          .when(st === "done" && x.role === "worker", (e) => e.child(button(t, "accept", x.accepted ? "Accepted" : "Accept", (cx) => cx.spawn(async (cx) => { const on = !x.accepted; await this.accept(cx, job, [x.id], on); if (on && nextUp) this.show(cx, nextUp.id); }), { kind: x.accepted ? "soft" : "primary", icon: "check", busy: this.store.busy.has("accept"), tip: x.accepted ? "Click to undo" : nextUp ? "Then opens the next one" : undefined })))
          .when(Boolean(x.terminal), (e) => e.child(button(t, "ask-fix", st === "done" ? "Ask for a fix" : "Message", (cx) => this.write(cx), { icon: "reply", tip: "Goes to the lead, which passes it on" })).child(liveStatus(x.terminal) || !x.session ? button(t, "term", "Terminal", () => peek(x.terminal), { kind: "ghost", icon: "terminal" }) : button(t, "resume", "Resume session", () => resume(spaces().find((y) => y.id === space), x.id, clip(x.title, 24)), { kind: "ghost", icon: "terminal", tip: "Opens its Claude session again, with everything it knew" })))))
      .children(openQuestions(job).filter((q) => q.from === x.id || q.about === x.id).map((q) => this.question(t, job, q)))
      // What came of it first, then what is yours to do, then the files. How it got there is one click away.
      .when(Boolean(s?.result), (el) => el.child(this.section(t, failed ? "What went wrong" : "Result", null, this.prose(t, `result-${x.id}`, s?.result ?? "", 220, 13.5))))
      .when(Boolean(s?.findings?.length), (el) => el.child(this.section(t, `Problems found · ${s?.findings.length}`, null, this.findings(t, job, x))))
      .when(Boolean(s?.left), (el) => el.child(this.section(t, "Still to do", button(t, "task-left", null, () => addNote(space, s.left), { kind: "ghost", icon: "note", tip: "Add to Notes" }), this.prose(t, `left-${x.id}`, s?.left ?? "", 220))))
      .when(going, (el) => el.child(this.section(t, "What it is doing", count ? div().text_size(12).text_color(t.dim).child(plural(count, "step")) : null, story.length ? steps() : quiet("Reading its instructions."))))
      .when(st === "queued", (el) => el.child(quiet("It starts when the tasks before it are done.")))
      .when(Boolean(files), (el) => el.child(files))
      .child(v_flex()
        .when(checks.length > 0, (el) => el.child(this.fold(t, `checks-${x.id}`, "How it was checked", gist(checks[0]?.[1]), () => v_flex().gap(10).children(checks.map(([k, y]) => said(k, y))))))
        .when(Boolean(s?.why), (el) => el.child(this.fold(t, `why-${x.id}`, "Why this way", gist(s?.why), () => this.prose(t, `why-text-${x.id}`, s.why, 400))))
        .when(!going && story.length > 0, (el) => el.child(this.fold(t, `steps-${x.id}`, "What it did", plural(count, "step"), steps)))
        .when(Boolean(x.brief), (el) => el.child(this.fold(t, `b-${x.id}`, "Instructions from the lead", null, () => div().whitespace_normal().text_size(12.5).line_height("19px").text_color(t.muted).child(this.rich(`b-${x.id}`, x.brief))))));
  }

  // Newest first. Each agent's name stands once above what it did in one go.
  feed(t, job) {
    let last = null;
    return v_flex().children(chapters(activity(job).filter((s) => !s.of && !(s.kind === "say" && s.to && s.at === this.newest(job)?.at)).slice(0, 200)).flatMap((s, i) => {
      const x = taskOf(job, s.who), talk = s.q || (s.kind === "say" && s.to), head = !talk && s.who !== last;
      last = talk ? null : s.who;
      return [...(head ? [h_flex().id(`who-${i}`).flex_none().px(7).pt(i ? 14 : 2).pb(3).gap(7).items_center().when(Boolean(x), (el) => el.cursor_pointer().on_click((_e, cx) => this.show(cx, x.id))).child(div().flex_none().text_size(12).font_semibold().text_color(t.foreground).child(this.who(job, s.who))).child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(x?.title ?? ""))] : []), !talk && s.kind === "say" ? this.step(t, `all-${s.at}`, s) : this.entry(t, job, `all-${s.who}-${s.at}`, s)];
    }));
  }

  changed(t, job) {
    const list = job.tasks.filter((x) => x.files?.length);
    if (!list.length) return div().whitespace_normal().text_size(12.5).text_color(t.dim).child("No files changed yet. They show up here while the workers are busy.");
    return v_flex().gap(20).px(4).children(list.map((x) => v_flex().id(`ch-${x.id}`).gap(6)
      .child(h_flex().gap(8).items_center().child(glyph(t, taskState(job, x), 14)).child(v_flex().id(`ch-${x.id}-t`).flex_1().min_w(0).cursor_pointer().on_click((_e, cx) => this.show(cx, x.id)).child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(x.title)).child(div().truncate().text_size(11.5).text_color(t.dim).child(`${x.repo}${x.branch ? ` · ${x.branch}` : ""}${x.accepted ? " · Accepted" : ""}`)))
        .child(button(t, `review-${x.id}`, "Review changes", (cx) => cx.spawn(async () => { await openReview(job, x.root); }), { icon: "diff", tip: `Every change in ${x.repo}, to accept or revert one by one` })))
      .child(this.files(t, x))));
  }

  // The newest word between you and the lead. It stands above the input box, so the lists above leave it out.
  newest(job) {
    const x = taskOf(job, this.view);
    const last = (job.talk ?? []).filter((m) => (m.from === "you" || m.to === "you") && (!x || m.about === x.id) && !m.settled && (m.unread || m.at > (job.ended ?? job.reports?.at(-1)?.at ?? 0)) && (m.reply || m.unread || m.from !== "you" || m.at > (job.planned ?? 0))).at(-1);
    return last?.seen ? undefined : last; // cleared: an older one does not take its place
  }
  // You talk to the lead only. On a task's page the message says which task it is about.
  composer(t, job) {
    const pad = this.pads.get(`say ${this.space}`), x = taskOf(job, this.view), last = this.newest(job);
    return v_flex().flex_none().px(14).pt(8).pb(14).gap(8)
      .when(Boolean(x), (el) => el.child(div().px(6).truncate().text_size(11.5).text_color(t.dim).child(`To the lead, about "${x?.title}"`)))
      .when(Boolean(last), (el) => el.child(this.lastWord(t, job, last)))
      .when(Boolean(pad), (el) => el.child(pad.render(t, "say")));
  }

  // What you last wrote and what became of it, or the lead's newest word to you.
  lastWord(t, job, m) {
    const you = m.from === "you", to = (m.passed ?? []).map((id) => taskOf(job, id)?.title).filter(Boolean), all = this.open.has("last-word"), said = (you ? m.reply : m.text) ?? "";
    const late = Date.now() - m.at > 180000, waits = you && !m.reply && !late;
    const fate = !you ? null : m.unread ? "Not read yet: the lead looks when it is done with its current step" : !m.reply ? (late ? "The lead read it and did not answer here. Its terminal may say more" : "The lead is reading it. Its answer shows up here") : to.length ? `Passed on to ${to.length === 1 ? `"${clip(to[0], 44)}"` : plural(to.length, "task")}` : null;
    const name = (who, at) => h_flex().gap(8).items_center().text_size(12).line_height("17px").child(div().flex_1().font_semibold().text_color(t.foreground).child(who)).when(Boolean(at), (el) => el.child(div().flex_none().text_color(t.dim).child(`${age(Date.now() - at)}${age(Date.now() - at) === "now" ? "" : " ago"}`))).when(Boolean(at) && !m.unread && !waits, (el) => el.child(div().id("clear-word").flex_none().p(3).mr(-5).rounded(6).cursor_pointer().text_color(t.dim).hover((h) => h.bg(t.hover).text_color(t.foreground)).tooltip("Clear. It stays in Activity").on_click((_e, cx) => cx.spawn(async (cx) => { this.open.delete("last-word"); await this.store.act(cx, "seen", "seen", this.space, { at: m.at }); })).child(ico("x", 12))));
    const short = opening(said, 200), body = (text) => div().whitespace_normal().text_size(13).line_height("20px").text_color(t.foreground).child(text);
    // Your words stay small once there is an answer: the answer is what you look for here. A long one scrolls inside its box.
    return v_flex().id("last-word").px(13).py(11).gap(8).rounded(12).bg(t.foreground + "0a").border(1).border_color(t.foreground + "12")
      .when(you, (el) => el.child(v_flex().gap(1).child(name("You", m.at)).child(said ? div().truncate().text_size(12.5).line_height("18px").text_color(t.muted).child(m.text.replace(/\s+/g, " ")) : body(clip(m.text.replace(/\s+/g, " "), 200)))))
      .when(Boolean(said), (el) => el.child(v_flex().gap(3).child(name("Lead", you ? null : m.at)).child(all || !short ? v_flex().id("last-word-text").max_h(260).overflow_y_scroll().child(body(this.rich("last-word", said))) : body(short)).when(Boolean(short), (y) => y.child(this.more(t, "last-word", all)))))
      .when(Boolean(fate), (el) => el.child(h_flex().gap(7).items_start().text_size(12).line_height("17px").text_color(m.reply ? t.ansi2 : t.muted).child(div().pt(2).child(m.reply ? ico("check", 13) : waits ? ico("spinner", 13).spin(1100) : ico("queued", 13))).child(div().flex_1().min_w(0).whitespace_normal().child(fate))));
  }

  // The job is over when you say so. Its sessions close, and this panel turns into its summary.
  finish(cx, job) {
    const tab = panes().find((p) => p.terminal && p.terminal === job.lead.terminal)?.tab, id = this.space;
    cx.spawn(async (cx) => { if ((await this.store.act(cx, "finish", "finish", id)) && tab) run("tab.close", { id: tab, confirmed: true }); });
  }
  reopen(cx, job) { const id = this.space; cx.spawn(async (cx) => { if (await this.store.act(cx, "reopen", "reopen", id)) resume(spaces().find((y) => y.id === id), "lead", "Lead"); }); }
  toHistory(t) { return button(t, "history", null, (cx) => { this.page = "history"; cx.notify(); }, { kind: "ghost", icon: "history", tip: "History: every job, and what it used" }); }


  // A lead starts only when asked: opening a space costs nothing.
  begin(t, job) {
    const machine = spaces().find((s) => s.active)?.machine;
    const step = (icon, title, text) => h_flex().gap(11).items_start().child(div().pt(2).child(ico(icon, 15).text_color(t.dim)))
      .child(v_flex().flex_1().min_w(0).gap(1).child(div().text_size(13).font_medium().text_color(t.foreground).child(title)).child(div().whitespace_normal().text_size(12).line_height("17px").text_color(t.dim).child(text)));
    if (machine) return v_flex().p(20).child(div().whitespace_normal().text_size(13).text_color(t.muted).child("Crew works in spaces on this computer only."));
    return v_flex().size_full().p(20).gap(18)
      .child(h_flex().items_start().child(v_flex().flex_1().min_w(0).gap(3).child(div().text_size(18).line_height("24px").font_semibold().text_color(t.foreground).child(job ? "New job" : "Start a crew")).child(div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.dim).child("Describe the outcome in any language, or name a plan you already have. The lead waits for your approval.")))
        .child(this.toHistory(t)).child(button(t, "roles-begin", null, openRoles, { kind: "ghost", icon: "roles", tip: "Agents and models" })))
      .when(Boolean(this.pads.get(`goal ${this.space}`)), (el) => el.child(this.pads.get(`goal ${this.space}`).render(t, "goal", "Start")))
      .when(this.store.history().length > 0, (el) => { const all = this.store.history(); return el.child(h_flex().id("to-history").px(13).py(11).gap(11).items_center().rounded(12).bg(t.foreground + "0a").border(1).border_color(t.foreground + "12").cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => { this.page = "history"; cx.notify(); }).child(ico("history", 15).text_color(t.accent)).child(v_flex().flex_1().min_w(0).child(div().text_size(13).font_medium().text_color(t.foreground).child("History")).child(div().truncate().text_size(12).text_color(t.dim).child(`${plural(all.length, "job")} · last: ${all[0].name}`))).child(ico("right", 13).text_color(t.dim))); })
      .child(v_flex().gap(13).child(step("lead", "The lead plans", "It splits the job into rounds, or follows your own plan file, and picks who does what.")).child(step("worker", "Workers do the tasks", "You see every step, file and test result, and review each change.")).child(step("question", "You only talk to the lead", "Workers report to it and ask it. It brings you the decisions that are yours, here or in the sidebar.")))
      .when(Boolean(job), (el) => el.child(h_flex().child(button(t, "back", "Back to the last job", (cx) => { this.fresh = false; cx.notify(); }, { kind: "ghost" }))));
  }

  render() {
    const t = legible(theme()), job = this.job;
    const root = v_flex().id("crew-board").size_full().min_h(0).bg(t.background);
    const body = (id) => v_flex().id(id).flex_1().min_h(0).px(10).pt(10).pb(14).gap(4).overflow_y_scrollbar().mode("hover");
    const bar = (label, to, right) => h_flex().flex_none().h(44).px(8).gap(4).items_center().child(button(t, "back-all", label, (cx) => { to(cx); cx.notify(); }, { kind: "ghost", icon: "back" })).child(div().flex_1()).when(Boolean(right), (el) => el.child(right));
    if (this.page) {
      const list = this.store.history(), r = list.find((y) => y.space === this.page.space && y.id === this.page.id), kept = r && this.store.states[r.space]?.jobs.find((j) => j.id === r.id), here = r && r.space === this.space;
      if (r) return root.child(bar("History", () => { this.page = "history"; })).child(body("job-body").px(18).child(summary(this, t, r, [...(r.open && spaces().some((y) => y.id === r.space) ? [button(t, "go-there", "Open this job", (cx) => { this.page = null; if (!here) run("space.select", { id: r.space }); cx.notify(); }, { kind: "primary" })] : []), ...(!r.open && here && kept?.lead?.session ? [button(t, "old-lead", "Open the lead's session", () => resume(spaces().find((y) => y.active), { job: r.id }, "Earlier lead"), { icon: "terminal", tip: "To read it, or ask it something" })] : [])])));
      return root.child(bar(job ? "Back to the job" : "Back", () => { this.page = null; })).child(body("history-body").px(18).child(history(this, t, list)));
    }
    if (!job || this.fresh) return root.child(this.begin(t, job));
    if (job.finished) return root.child(h_flex().flex_none().h(44).px(8).items_center().child(div().flex_1()).child(this.toHistory(t))).child(body("finished-body").px(18).child(summary(this, t, record(job, this.space), [button(t, "new-job", "New job", (cx) => { this.fresh = true; this.pads.get(`goal ${this.space}`)?.focus(); cx.notify(); }, { kind: "primary", icon: "plus" }), ...this.commits(t, job, job.report?.commit ?? clip(firstLine(job.goal), 72)), button(t, "reopen", "Reopen", (cx) => this.reopen(cx, job), { kind: "ghost", busy: this.store.busy.has("reopen"), tip: "Opens the lead again, with everything it knew" })])));
    const x = taskOf(job, this.view);
    if (x) return root.child(h_flex().flex_none().h(44).px(8).gap(4).items_center().child(button(t, "back-all", "All tasks", (cx) => this.show(cx, null), { kind: "ghost", icon: "back" })).child(div().flex_1()).child(div().px(8).text_size(12).text_color(t.dim).child(`${job.tasks.indexOf(x) + 1} of ${job.tasks.length}`)))
      .child(body(`task-body-${x.id}`).px(18).child(this.detail(t, job, x))).when(openFindings(job).includes(x), (el) => el.child(this.verdict(t, job, x))).child(this.composer(t, job));
    root.child(this.header(t, job));
    if (this.tab === "activity") root.child(body("feed").child(this.feed(t, job)));
    else if (this.tab === "changes") root.child(body("changed").child(this.changed(t, job)));
    else {
      const list = nowTasks(job).filter((y) => !planWaits(job) || y.status !== "queued"), title = (text) => div().flex_none().px(8).pt(10).pb(3).whitespace_normal().text_size(12).line_height("17px").font_medium().text_color(t.dim).child(text);
      root.child(body("crew-body").children(this.now(t, job))
        .when(list.length > 0, (el) => el.child(title(roundName(job)))).children(this.flow(t, list, (y, last) => this.task(t, job, y, last)))
        .when(job.tasks.length > 0, (el) => el.child(title("The whole job"))).children(this.before(t, job)).children(this.decided(t, job))
        .when(!planWaits(job) && Boolean(job.later?.length), (el) => el.child(this.after(t, job))));
      if (!openQuestions(job).length && openFindings(job).length) root.child(this.verdict(t, job, openFindings(job)[0]));
    }
    // The lead's terminal is gone, so nothing moves the job on until its session is open again.
    if (job.lead.session && !liveStatus(job.lead.terminal) && Date.now() - job.started > 15000) return root.child(h_flex().flex_none().px(14).py(12).gap(10).items_center().border_t(1).border_color(t.border).child(div().flex_1().min_w(0).whitespace_normal().text_size(12.5).line_height("17px").text_color(t.muted).child(job.report ? "The lead's session is closed." : "The lead's session is closed, so this job is paused.")).child(button(t, "resume-lead", "Resume lead", () => resume(spaces().find((y) => y.active), "lead", "Lead"), { icon: "terminal" })));
    return root.child(this.composer(t, job));
  }
}
