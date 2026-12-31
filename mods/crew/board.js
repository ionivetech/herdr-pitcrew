// The Crew panel follows the shown space. Overview: what needs you, the report, each task. Activity: every step. Changes: every file.
// Opening a task shows its whole story: what it was asked, what it did, what it changed.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run, settings, shared, spaces, theme, window } from "herdr";
import { KINDS, ROLE_INFO, activity, age, changes, clock, counts, firstLine, leadQuestions, modelName, nowTasks, openQuestions, planWaits, plural, short, stepLine, taskOf, repos, taskState, toAccept, tokens } from "./model.js";
import { icon } from "./resolve.js";
import { Composer } from "./compose.js";
import { addNote, draftCommit, endReview, openDiff, openReview, reviewedRoots } from "./sidekick.js";
import { Store, liveStatus, openRoles, peek, resume, startLead } from "./store.js";
import { LABEL, button, card, chip, clip, diffstat, glyph, ico, segments, tone } from "./ui.js";


export class Board {
  constructor(cx) {
    this.store = new Store(cx); this.fresh = false; this.pads = new Map(); this.open = new Set(); this.tab = "overview"; this.view = null; this.past = false; this.seen = shared("crew.focus")?.n;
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
    if (id !== this.was) { this.was = id; this.view = null; this.tab = "overview"; this.fresh = false; cx.notify(); }
    const pad = (key, ...make) => { if (!this.pads.has(key)) { this.pads.set(key, new Composer(...make)); cx.notify(); } };
    pad(`goal ${id}`, "What should the lead do? You can also name a plan file.", (cx, text) => this.start(cx, id, text), [6, 16]);
    pad(`say ${id}`, "Tell the lead…", (cx, text) => this.store.act(cx, "say", "say", id, { to: "lead", text, about: this.view ?? undefined }));
    for (const q of openQuestions(this.job)) pad(q.id, "Or write your own answer…", (cx, text) => this.answer(cx, id, q.id, text), [1, 10]);
    // Everything accepted (or reverted) in Sidekick's review: nothing is left to accept here either.
    const job = this.job, done = job && reviewedRoots(job), ids = done?.length ? toAccept(job).filter((x) => done.includes(x.root)).map((x) => x.id) : [];
    if (ids.length && !this.store.busy.has("accept")) cx.spawn(async (cx) => { await this.store.act(cx, "accept", "accept", id, { ids, on: true }); });
    const f = shared("crew.focus");
    if (!f || f.space !== id || f.n === this.seen) return;
    this.seen = f.n; this.fresh = false; this.show(cx, f.task ?? null);
    if (f.question) this.pads.get(f.question)?.focus();
  }
  async start(cx, id, goal) {
    const space = spaces().find((s) => s.id === id), last = this.store.job(id), old = last?.id;
    if (!space || !(await startLead(space, goal, last))) return false;
    for (let i = 0; i < 20 && this.store.job(id)?.id === old; i++) await new Promise((r) => cx.timer.after(250, r));
    if (this.space === id) { run("layout.select", { stack: "panel-body", child: "crew" }); run("layout.show", { id: "panel" }); } // the plan is what comes next
    this.fresh = false; this.show(cx, null); return true;
  }
  answer(cx, space, id, text) { return this.store.act(cx, id, "answer", space, { id, text }); }
  reread(cx, id) { if (taskOf(this.job, id)?.root) this.store.quiet(cx, "files", this.space, { id }); }
  show(cx, id) { this.view = id; if (id) this.reread(cx, id); cx.notify(); }
  write(cx) { this.pads.get(`say ${this.space}`)?.focus(); cx.notify(); }
  who(job, id) { return id === "you" ? "You" : id === "lead" ? "Lead" : ROLE_INFO[taskOf(job, id)?.role]?.name ?? "Agent"; }

  header(t, job) {
    const c = counts(job), n = job.tasks.reduce((a, x) => a + (x.files?.length ?? 0), 0), whole = this.open.has("goal");
    const tab = (id, label) => { const on = this.tab === id; return h_flex().id(`tab-${id}`).h(28).px(10).items_center().rounded(7).cursor_pointer().text_size(12.5).font_medium().text_color(on ? t.foreground : t.dim).when(on, (el) => el.bg(t.selected)).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.tab = id; cx.notify(); }).child(label); };
    return v_flex().flex_none().px(16).pt(13).pb(9).gap(10).border_b(1).border_color(t.border)
      .child(h_flex().gap(10).items_start()
        .child(v_flex().id("goal-text").flex_1().min_w(0).gap(3).on_click((_e, cx) => { whole ? this.open.delete("goal") : this.open.add("goal"); cx.notify(); }).when(job.goal !== clip(firstLine(job.goal), 120), (el) => el.cursor_pointer().tooltip(whole ? "Show less" : "Show all"))
          .child(div().whitespace_normal().text_size(14.5).line_height("20px").font_semibold().text_color(t.foreground).child(whole ? job.goal : clip(firstLine(job.goal), 120)))
          .child(div().truncate().text_size(12).text_color(t.dim).child(`${job.round > 1 ? `Round ${job.round} · ` : ""}${c.done} of ${c.total} done · ${age((job.ended ?? Date.now()) - job.started)} · ${short(tokens(job))} tokens`)))
        .child(button(t, "roles", null, openRoles, { kind: "ghost", icon: "roles", tip: "Agents and models" })))
      .when(c.total > 0, (el) => el.child(segments(t, nowTasks(job).map((x) => taskState(job, x)), 5)))
      .child(h_flex().ml(-6).gap(3).child(tab("overview", "Overview")).child(tab("activity", "Activity")).child(tab("changes", n ? `Changes · ${n}` : "Changes")));
  }

  question(t, job, q) {
    const about = taskOf(job, q.about ?? q.from), busy = this.store.busy.has(q.id), own = this.pads.get(q.id), space = this.space;
    return v_flex().id(`q-${q.id}`).flex_none().p(14).gap(11).rounded(12).bg(t.blocked + "12").border(1).border_color(t.blocked + "45")
      .child(h_flex().gap(7).items_center().text_size(12).child(ico("question", 14).text_color(t.blocked))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(about ? `Lead asks · ${about.title}` : "Lead asks")).child(div().flex_none().text_color(t.dim).child(age(Date.now() - q.at))))
      .child(div().whitespace_normal().text_size(14).line_height("20px").font_medium().text_color(t.foreground).child(q.text))
      .when(q.options.length > 0, (el) => el.child(v_flex().gap(6).children(q.options.map((o, i) =>
        h_flex().id(`q-${q.id}-${i}`).px(12).py(9).gap(10).items_center().rounded(9).bg(t.background).border(1).border_color(t.border).when(busy, (x) => x.opacity(0.5)).when(!busy, (x) => x.cursor_pointer().hover((s) => s.border_color(t.blocked).bg(t.raised)).on_click((_e, cx) => cx.spawn(async (cx) => { await this.answer(cx, space, q.id, o.label); })))
          .child(v_flex().flex_1().min_w(0).gap(1).child(div().whitespace_normal().text_size(13).font_medium().text_color(t.foreground).child(o.label)).when(Boolean(o.note), (x) => x.child(div().whitespace_normal().text_size(12).line_height("16px").text_color(t.dim).child(o.note))))
          .when(Boolean(o.pick), (x) => x.child(chip(t, "Suggested")))))))
      .when(Boolean(own), (el) => el.child(own.render(t, `own-${q.id}`, "Answer")));
  }

  // Before there is a plan: say what is going on, or what it is stuck on.
  starting(t, job) {
    const stuck = liveStatus(job.lead.terminal) === "blocked";
    return card(t, v_flex().id("starting").flex_none().rounded(11).px(13).py(12).gap(5)).when(stuck, (el) => el.border_color(t.blocked + "55"))
      .child(h_flex().gap(9).items_center().child(glyph(t, stuck ? "blocked" : "working", 14)).child(div().flex_1().text_size(13).font_medium().text_color(t.foreground).child(stuck ? "The lead waits at a prompt" : "The lead is getting to know the project")))
      .child(div().pl(23).whitespace_normal().text_size(12.5).line_height("17px").text_color(t.muted).child(stuck ? "Claude asks something in its own terminal, such as whether you trust this folder. Answer it there." : job.lead.now ?? "The plan shows up here, usually within a minute."));
  }

  plan(t, job) {
    const next = job.tasks.filter((x) => x.status === "queued");
    return v_flex().id("plan").flex_none().p(14).gap(12).rounded(12).bg(t.accent + "0d").border(1).border_color(t.accent + "66")
      .child(h_flex().gap(8).items_center().child(ico("lead", 15).text_color(t.accent)).child(div().flex_1().text_size(14).font_semibold().text_color(t.foreground).child(job.round > 1 ? `Round ${job.round} ready` : "Plan ready")).child(chip(t, plural(next.length, "task"))))
      .child(v_flex().gap(12).children(next.map((x) => h_flex().gap(10).items_start().child(div().w(14).flex_none().text_size(12.5).line_height("18px").text_color(t.dim).child(x.id.slice(1)))
        .child(v_flex().flex_1().min_w(0).gap(3).child(div().whitespace_normal().text_size(13).line_height("18px").font_medium().text_color(t.foreground).child(x.title))
          .when(Boolean(x.brief), (el) => el.child(div().id(`brief-${x.id}`).whitespace_normal().text_size(12.5).line_height("18px").text_color(t.muted).when(x.brief.length > 220, (y) => y.cursor_pointer().tooltip("Show all or less").on_click((_e, cx) => { const k = `brief-${x.id}`; this.open.has(k) ? this.open.delete(k) : this.open.add(k); cx.notify(); })).child(this.open.has(`brief-${x.id}`) ? x.brief : clip(x.brief, 220))))
          .child(h_flex().flex_wrap().gap(5).child(chip(t, ROLE_INFO[x.role].name, x.role)).child(chip(t, modelName(x.ran ?? x.model))).child(chip(t, x.repo)).when(Boolean(x.after?.length), (el) => el.child(chip(t, `after ${x.after.map((id) => id.slice(1)).join(", ")}`))))))))
      .when(Boolean(job.later?.length), (el) => el.child(this.later(t, job)))
      .child(h_flex().flex_wrap().gap(7).child(button(t, "approve", "Approve and start", (cx) => cx.spawn(async (cx) => { await this.store.act(cx, "approve", "approve", this.space); }), { kind: "primary", busy: this.store.busy.has("approve") }))
        .when(Boolean(job.later?.length), (el) => el.child(button(t, "approve-all", "Approve all rounds", (cx) => cx.spawn(async (cx) => { await this.store.act(cx, "approve", "approve", this.space, { all: true }); }), { tip: "Later rounds start without asking. You can take this back" })))
        .child(button(t, "revise", "Ask for changes", (cx) => this.write(cx), { kind: "ghost" })));
  }
  // The way after this round, as the lead sees it now.
  later(t, job) {
    const all = this.open.has("later"), list = all ? job.later : job.later.slice(0, 4), more = job.later.length - list.length;
    return v_flex().id("later").flex_none().gap(3).when(job.later.length > 4, (el) => el.cursor_pointer().on_click((_e, cx) => { all ? this.open.delete("later") : this.open.add("later"); cx.notify(); }))
      .child(div().text_size(12).font_medium().text_color(t.dim).child("After this"))
      .children(list.map((s) => div().whitespace_normal().text_size(12.5).line_height("17px").text_color(t.muted).child(s))).when(more > 0, (el) => el.child(div().text_size(12).text_color(t.dim).child(`${more} more`)));
  }
  // What earlier rounds did, folded: a long plan stays readable.
  rounds(t, job) {
    const now = nowTasks(job), old = job.tasks.filter((x) => !now.includes(x)), open = this.open.has("rounds"), wait = toAccept(job).filter((x) => old.includes(x)).length;
    return !old.length ? [] : [h_flex().id("rounds").flex_none().h(28).gap(6).items_center().cursor_pointer().text_size(12).text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { open ? this.open.delete("rounds") : this.open.add("rounds"); cx.notify(); }).child(ico(open ? "down" : "right", 12)).child(`Earlier rounds · ${plural(old.length, "task")}${wait ? ` · ${wait} to accept` : ""}`), ...(open ? old.map((x) => this.task(t, job, x)) : [])];
  }

  fact(t, label, text) { return h_flex().gap(10).items_start().text_size(12.5).line_height("18px").child(div().w(44).flex_none().text_color(t.dim).child(label)).child(div().flex_1().min_w(0).whitespace_normal().text_color(t.foreground).child(text)); }
  // What is still open can go to Sidekick's Notes, so it is not lost with the job.
  left(t, id, text) { const space = this.space; return h_flex().gap(4).items_start().child(div().flex_1().min_w(0).child(this.fact(t, "Left", text))).child(div().flex_none().mt(-5).child(button(t, id, null, () => addNote(space, text), { kind: "ghost", icon: "note", tip: "Add to Notes" }))); }

  // One card per task: what it is, what it is doing or did, and how much there is to review.
  task(t, job, x) {
    const st = taskState(job, x), prompt = liveStatus(x.terminal) === "blocked" && st !== "blocked", s = x.summary, on = st === "working";
    const line = prompt ? "Waiting at a prompt in its terminal" : st === "blocked" ? "Waiting for your answer" : on && leadQuestions(job).some((q) => q.from === x.id) ? "Asked the lead" : on ? stepLine(x.steps?.at(-1), true) || "Starting" : s?.result ?? (x.brief ? firstLine(x.brief) : LABEL[st]);
    const waits = st === "queued" && (x.after ?? []).filter((id) => taskOf(job, id)?.status !== "done").map((id) => taskOf(job, id)?.title);
    const meta = [ROLE_INFO[x.role].name, waits?.length ? `starts after ${plural(waits.length, "task")}` : null, x.steps?.length ? plural(x.steps.length + (x.dropped ?? 0), "step") : null, x.files?.length ? plural(x.files.length, "file") : null, x.started ? age((x.ended ?? Date.now()) - x.started) : null].filter(Boolean).join(" · ");
    return card(t, v_flex().id(`task-${x.id}`).flex_none().rounded(11).px(13).py(11).gap(5)).when(st === "blocked" || prompt, (el) => el.border_color(t.blocked + "55")).cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => this.show(cx, x.id))
      .child(h_flex().gap(9).items_center().child(glyph(t, prompt ? "blocked" : st, 14))
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().text_color(st === "queued" ? t.muted : t.foreground).child(x.title))
        .when(Boolean(x.add || x.del), (el) => el.child(diffstat(t, x.add ?? 0, x.del ?? 0))).child(ico("right", 13).text_color(t.dim)))
      .child(div().pl(23).whitespace_normal().text_size(12.5).line_height("17px").text_color(prompt || st === "blocked" ? tone(t, "blocked") : st === "queued" ? t.dim : t.muted).child(clip(line, 150)))
      .child(h_flex().pl(23).gap(8).text_size(11.5).child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(meta))
        .when(st === "done" && x.role === "worker", (el) => el.child(div().flex_none().text_color(x.accepted ? t.dim : t.accent).child(x.accepted ? "Accepted" : "Not accepted yet"))));
  }

  // `on` false takes it back. Once a repo has nothing left to accept, Sidekick's review of it ends too.
  async accept(cx, job, ids, on = true) {
    if (!(await this.store.act(cx, "accept", "accept", this.space, { ids, on })) || !on) return;
    const now = this.job;
    for (const r of repos(now)) if (r.tasks.every((x) => x.accepted)) endReview(now, r.root);
  }

  report(t, job) {
    const r = job.report, d = changes(job), wait = toAccept(job), space = spaces().find((s) => s.active), all = repos(job), message = r.commit ?? clip(firstLine(job.goal), 72);
    const commit = (x, label) => button(t, `commit-${x.root}`, label, (cx) => draftCommit(cx, space, x, message), { kind: wait.length ? "soft" : "primary", icon: "commit", tip: `Opens the Git panel on ${x.repo} with a message ready. You stage and commit there` });
    return v_flex().id("report").flex_none().p(14).gap(10).rounded(12).bg(t.done + "12").border(1).border_color(t.done + "45")
      .child(h_flex().gap(8).items_center().child(ico("check", 15).text_color(t.done)).child(div().flex_1().text_size(14).font_semibold().text_color(t.foreground).child(wait.length ? `Finished · ${plural(wait.length, "task")} to accept` : "Finished")).when(d.add + d.del > 0, (el) => el.child(diffstat(t, d.add, d.del))))
      .child(div().whitespace_normal().text_size(13).line_height("19px").text_color(t.foreground).child(r.result))
      .when(Boolean(r.tests), (el) => el.child(this.fact(t, "Tests", r.tests))).when(Boolean(r.left), (el) => el.child(this.left(t, "report-left", r.left)))
      .when(all.length > 1, (el) => el.child(v_flex().gap(5).child(div().text_size(12).text_color(t.dim).child(`Changes in ${all.length} repos, each with its own commit`)).children(all.map((x) => h_flex().gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(x.repo)).child(diffstat(t, x.add, x.del)).child(commit(x, "Commit…"))))))
      .child(h_flex().flex_wrap().gap(7).items_center()
        .when(wait.length > 0, (el) => el.child(button(t, "next-task", "Check next task", (cx) => this.show(cx, wait[0].id), { kind: "primary" })))
        .when(all.length === 1, (el) => el.child(commit(all[0], "Commit…")))
        .child(button(t, "new-job", "New job", (cx) => { this.fresh = true; this.pads.get(`goal ${space.id}`)?.focus(); cx.notify(); }, { kind: "ghost", icon: "plus" })));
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

  // One line of history. Output is folded to one line (a command's last: that is its outcome); a failure is always in full.
  step(t, key, s, { who, onOpen } = {}) {
    const k = KINDS[s.kind], bad = s.ok === false || s.kind === "failed", open = bad || this.open.has(key), lines = (s.out ?? "").split("\n"), more = lines.length > 1 && !bad;
    const icon = bad ? "x" : k?.icon ?? { say: "reply", plan: "lead", yes: "check", ask: "question", done: "check" }[s.kind] ?? "queued", color = bad ? t.ansi1 : s.kind === "ask" ? t.blocked : s.kind === "done" || s.kind === "yes" ? t.done : s.ok ? t.ansi2 : t.dim;
    return h_flex().id(`step-${key}`).flex_none().gap(9).py(5).px(7).items_start().rounded(8)
      .when(more || Boolean(onOpen), (el) => el.cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => { if (onOpen) return onOpen(cx); open ? this.open.delete(key) : this.open.add(key); cx.notify(); }))
      .child(div().w(34).flex_none().text_size(11).line_height("18px").text_color(t.dim).child(clock(s.at)))
      .child(div().pt(2.5).child(ico(icon, 13).text_color(color)))
      .child(v_flex().flex_1().min_w(0).gap(4)
        .when(Boolean(who), (el) => el.child(div().truncate().text_size(11.5).text_color(t.dim).child(who)))
        .child(div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.foreground).child(clip(k ? stepLine(s, s.live) : s.text, 400)))
        .when(Boolean(s.out), (el) => el.child(v_flex().px(9).py(6).rounded(7).bg(t.foreground + "0a").font_family(settings().font_family).text_size(11.5).line_height("16px").text_color(bad ? t.foreground : t.muted)
          .children((open ? lines : s.kind === "run" ? lines.slice(-1) : lines.slice(0, 1)).map((l) => div().whitespace_normal().child(l || " "))).when(more && !open, (x) => x.child(div().text_color(t.dim).child(plural(lines.length - 1, "more line")))))));
  }

  section(t, title, right, body) { return v_flex().flex_none().gap(7).child(h_flex().h(28).items_center().gap(8).child(div().flex_1().text_size(12.5).font_semibold().text_color(t.foreground).child(title)).when(Boolean(right), (el) => el.child(right))).child(body); }

  detail(t, job, x) {
    const st = taskState(job, x), s = x.summary, asked = job.questions.filter((q) => q.from === x.id || q.about === x.id), space = this.space, quiet = (text) => div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.dim).child(text);
    // Its questions, your answers and messages belong in the same story as its steps.
    const story = [...(x.steps ?? []).map((y, i, a) => (st === "working" && (y.key ? !y.end : i === a.length - 1 && y.ok == null) ? { ...y, live: true } : y)), ...asked.flatMap((q) => [{ at: q.at, kind: "ask", text: `${q.from === "lead" ? "The lead asked you" : "Asked the lead"}: ${q.text}` }, ...(q.answer ? [{ at: q.answered, kind: "say", text: `${q.by === "lead" ? "The lead" : "You"} answered: ${q.answer}` }] : [])]), ...(job.talk ?? []).filter((m) => m.from === x.id || m.to === x.id || m.about === x.id).map((m) => ({ at: m.at, kind: "say", text: `${this.who(job, m.from)}: ${m.text}` }))].sort((a, b) => a.at - b.at);
    const nextUp = toAccept(job).find((y) => y.id !== x.id);
    return v_flex().gap(16)
      .child(v_flex().gap(10)
        .child(h_flex().gap(9).items_start().child(div().pt(3).child(glyph(t, st, 15))).child(div().flex_1().min_w(0).whitespace_normal().text_size(14.5).line_height("20px").font_semibold().text_color(t.foreground).child(x.title)))
        .child(h_flex().flex_wrap().gap(5).child(chip(t, LABEL[st])).child(chip(t, ROLE_INFO[x.role].name, x.role)).child(chip(t, modelName(x.ran ?? x.model))).child(chip(t, x.repo)).when(Boolean(x.branch), (e) => e.child(chip(t, x.branch))).when(Boolean(x.started), (e) => e.child(chip(t, age((x.ended ?? Date.now()) - x.started)))).when(Boolean(x.tokens), (e) => e.child(chip(t, `${short(x.tokens)} tokens`))))
        .child(h_flex().flex_wrap().gap(6)
          .when(st === "done" && x.role === "worker", (e) => e.child(button(t, "accept", x.accepted ? "Accepted" : "Accept", (cx) => cx.spawn(async (cx) => { const on = !x.accepted; await this.accept(cx, job, [x.id], on); if (on && nextUp) this.show(cx, nextUp.id); }), { kind: x.accepted ? "soft" : "primary", icon: "check", busy: this.store.busy.has("accept"), tip: x.accepted ? "Click to undo" : nextUp ? "Then opens the next one" : undefined })))
          .when(Boolean(x.terminal), (e) => e.child(button(t, "ask-fix", st === "done" ? "Ask for a fix" : "Message", (cx) => this.write(cx), { icon: "reply", tip: "Goes to the lead, which passes it on" })).child(liveStatus(x.terminal) || !x.session ? button(t, "term", "Terminal", () => peek(x.terminal), { kind: "ghost", icon: "terminal" }) : button(t, "resume", "Resume session", () => resume(spaces().find((y) => y.id === space), x.id, clip(x.title, 24)), { kind: "ghost", icon: "terminal", tip: "Opens its Claude session again, with everything it knew" })))))
      .children(openQuestions(job).filter((q) => q.from === x.id || q.about === x.id).map((q) => this.question(t, job, q)))
      .when(Boolean(s), (el) => el.child(this.section(t, "Result", null, v_flex().gap(6).child(div().whitespace_normal().text_size(13).line_height("19px").text_color(t.foreground).child(s?.result)).when(Boolean(s?.why), (y) => y.child(this.fact(t, "Why", s.why))).when(Boolean(s?.tests), (y) => y.child(this.fact(t, "Tests", s.tests))).when(Boolean(s?.left), (y) => y.child(this.left(t, "task-left", s.left))))))
      .when(x.role === "worker", (el) => el.child(this.section(t, x.files?.length ? `Files changed · ${x.files.length}` : "Files changed", x.files?.length ? button(t, "review", "Review changes", (cx) => cx.spawn(async () => { await openReview(job, x.root); }), { icon: "diff", tip: `Every change in ${x.repo}, to accept or revert one by one` }) : null, x.files?.length ? this.files(t, x) : quiet(st === "queued" ? "This task has not started." : "Nothing yet."))))
      .when(Boolean(x.brief), (el) => el.child(this.section(t, "What the lead asked for", null, div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.muted).child(x.brief))))
      .child(this.section(t, story.length ? `What it did · ${plural((x.steps?.length ?? 0) + (x.dropped ?? 0), "step")}` : "What it did", null, story.length ? v_flex().mx(-7).when(Boolean(x.dropped), (e) => e.child(div().px(7).child(quiet(`The first ${plural(x.dropped, "step")} are only in its terminal.`)))).children(story.map((y, i) => this.step(t, `${x.id}-${y.at}-${i}`, y))) : quiet(st === "queued" ? "It starts when the tasks before it are done." : "No steps yet.")));
  }

  feed(t, job) { return v_flex().children(activity(job).slice(0, 150).map((s, i) => { const x = taskOf(job, s.who), to = s.to ? ` → ${this.who(job, s.to)}` : ""; return this.step(t, `all-${i}`, s, { who: `${this.who(job, s.who)}${to}${x ? ` · ${x.title}` : ""}`, onOpen: x ? (cx) => this.show(cx, x.id) : null }); })); }

  changed(t, job) {
    const list = job.tasks.filter((x) => x.files?.length);
    if (!list.length) return div().whitespace_normal().text_size(12.5).text_color(t.dim).child("No files changed yet. They show up here while the workers are busy.");
    return v_flex().gap(14).children(list.map((x) => card(t, v_flex().id(`ch-${x.id}`).rounded(11).p(12).gap(7))
      .child(h_flex().gap(8).items_center().child(glyph(t, taskState(job, x), 14)).child(v_flex().id(`ch-${x.id}-t`).flex_1().min_w(0).cursor_pointer().on_click((_e, cx) => this.show(cx, x.id)).child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(x.title)).child(div().truncate().text_size(11.5).text_color(t.dim).child(`${x.repo}${x.branch ? ` · ${x.branch}` : ""}${x.accepted ? " · Accepted" : ""}`)))
        .child(button(t, `review-${x.id}`, "Review changes", (cx) => cx.spawn(async () => { await openReview(job, x.root); }), { icon: "diff", tip: `Every change in ${x.repo}, to accept or revert one by one` })))
      .child(this.files(t, x))));
  }

  // You talk to the lead only. On a task's page the message says which task it is about.
  composer(t, job) {
    const pad = this.pads.get(`say ${this.space}`), x = taskOf(job, this.view), mine = (m) => (x ? m.about === x.id : true);
    const last = (job.talk ?? []).filter((m) => (m.from === "you" || m.to === "you") && mine(m)).at(-1); // the newest word between you
    return v_flex().flex_none().px(12).pt(9).pb(12).gap(8).border_t(1).border_color(t.border)
      .child(h_flex().px(3).gap(6).items_center().text_size(12).text_color(t.dim).child(ico("lead", 12).text_color(t.accent)).child(div().flex_1().min_w(0).truncate().child(x ? `To the lead, about "${x.title}"` : "To the lead")))
      .when(Boolean(last), (el) => el.child(h_flex().id("last-word").px(3).gap(6).items_start().text_size(12).line_height("17px").child(div().flex_none().text_color(t.dim).child(`${this.who(job, last.from)}:`)).child(div().flex_1().min_w(0).whitespace_normal().text_color(last.from === "you" ? t.dim : t.foreground).child(clip(last.text, 180))).child(div().flex_none().text_color(t.dim).child(last.from === "you" ? "Sent" : age(Date.now() - last.at)))))
      .when(Boolean(pad), (el) => el.child(pad.render(t, "say")));
  }

  earlier(t) {
    const old = (this.store.states[this.space]?.jobs ?? []).slice(0, -1).reverse();
    if (!old.length) return null;
    return v_flex().flex_none().gap(2).pt(4)
      .child(h_flex().id("earlier").h(28).gap(6).items_center().cursor_pointer().text_size(12).text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.past = !this.past; cx.notify(); }).child(ico(this.past ? "down" : "right", 12)).child(`Earlier jobs · ${old.length}`))
      .when(this.past, (el) => el.children(old.map((j) => v_flex().px(18).py(6).gap(2).child(h_flex().gap(8).child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(firstLine(j.goal))).child(div().flex_none().text_size(11.5).text_color(t.dim).child(`${age(Date.now() - (j.ended ?? j.started))} ago`))).when(Boolean(j.report), (x) => x.child(div().whitespace_normal().text_size(12).line_height("17px").text_color(t.dim).child(j.report.result))).when(Boolean(j.lead?.session), (x) => x.child(h_flex().pt(2).child(button(t, `old-${j.id}`, "Resume session", () => resume(spaces().find((y) => y.active), { job: j.id }, "Earlier lead"), { icon: "terminal", tip: "Opens this job's Claude session again" })))))));
  }

  // A lead starts only when asked: opening a space costs nothing.
  begin(t, job) {
    const machine = spaces().find((s) => s.active)?.machine;
    const step = (icon, title, text) => h_flex().gap(11).items_start().child(h_flex().size(28).flex_none().items_center().justify_center().rounded(8).bg(t.hover).child(ico(icon, 14).text_color(t.muted)))
      .child(v_flex().flex_1().min_w(0).gap(1).child(div().text_size(13).font_medium().text_color(t.foreground).child(title)).child(div().whitespace_normal().text_size(12).line_height("17px").text_color(t.dim).child(text)));
    if (machine) return v_flex().p(20).child(div().whitespace_normal().text_size(13).text_color(t.muted).child("Crew works in spaces on this computer only."));
    return v_flex().size_full().p(20).gap(18)
      .child(h_flex().items_start().child(v_flex().flex_1().min_w(0).gap(3).child(div().text_size(16).font_semibold().text_color(t.foreground).child(job ? "New job" : "Start a crew")).child(div().whitespace_normal().text_size(12.5).line_height("18px").text_color(t.dim).child("Describe the outcome in any language, or name a plan you already have. The lead waits for your approval.")))
        .child(button(t, "roles-begin", null, openRoles, { kind: "ghost", icon: "roles", tip: "Agents and models" })))
      .when(Boolean(this.pads.get(`goal ${this.space}`)), (el) => el.child(this.pads.get(`goal ${this.space}`).render(t, "goal", "Start")))
      .child(v_flex().gap(13).child(step("lead", "The lead plans", "It splits the job into rounds, or follows your own plan file, and picks who does what.")).child(step("worker", "Workers do the tasks", "You see every step, file and test result, and review each change.")).child(step("question", "You only talk to the lead", "Workers report to it and ask it. It brings you the decisions that are yours, here or in the sidebar.")))
      .when(Boolean(job), (el) => el.child(h_flex().child(button(t, "back", "Back to the last job", (cx) => { this.fresh = false; cx.notify(); }, { kind: "ghost" }))));
  }

  render() {
    const t = theme(), job = this.job;
    const root = v_flex().id("crew-board").size_full().min_h(0).bg(t.background);
    if (!job || this.fresh) return root.child(this.begin(t, job));
    const x = taskOf(job, this.view), past = this.earlier(t);
    const body = (id) => v_flex().id(id).flex_1().min_h(0).p(14).gap(9).overflow_y_scrollbar().mode("hover");
    if (x) return root.child(h_flex().flex_none().h(44).px(8).gap(4).items_center().border_b(1).border_color(t.border).child(button(t, "back-all", "All tasks", (cx) => this.show(cx, null), { kind: "ghost", icon: "back" })).child(div().flex_1()).child(div().px(8).text_size(12).text_color(t.dim).child(`${job.tasks.indexOf(x) + 1} of ${job.tasks.length}`)))
      .child(body(`task-body-${x.id}`).px(16).child(this.detail(t, job, x))).child(this.composer(t, job));
    root.child(this.header(t, job));
    if (this.tab === "activity") root.child(body("feed").px(8).child(this.feed(t, job)));
    else if (this.tab === "changes") root.child(body("changed").child(this.changed(t, job)));
    else root.child(body("crew-body")
      .children(openQuestions(job).map((q) => this.question(t, job, q)))
      .when(Boolean(job.report), (el) => el.child(this.report(t, job)))
      .when(!job.tasks.length && !job.report && !openQuestions(job).length, (el) => el.child(this.starting(t, job)))
      .when(planWaits(job), (el) => el.child(this.plan(t, job)))
      .children(nowTasks(job).filter((y) => !planWaits(job) || y.status !== "queued").map((y) => this.task(t, job, y)))
      .when(!planWaits(job) && !job.report && Boolean(job.later?.length), (el) => el.child(div().flex_none().px(13).py(6).child(this.later(t, job))))
      .when(Boolean(job.auto) && !job.report, (el) => el.child(h_flex().flex_none().px(13).gap(8).items_center().child(div().flex_1().text_size(12).text_color(t.dim).child("Later rounds start without asking.")).child(button(t, "ask-again", "Ask me each round", (cx) => cx.spawn(async (cx) => { await this.store.act(cx, "auto", "auto", this.space, { on: false }); }), { kind: "ghost" }))))
      .children(this.rounds(t, job))
      .when(Boolean(past), (el) => el.child(past)));
    // The lead's terminal is gone, so nothing moves the job on until its session is open again.
    if (job.lead.session && !liveStatus(job.lead.terminal) && Date.now() - job.started > 15000) return root.child(h_flex().flex_none().px(14).py(12).gap(10).items_center().border_t(1).border_color(t.border).child(div().flex_1().min_w(0).whitespace_normal().text_size(12.5).line_height("17px").text_color(t.muted).child(job.report ? "The lead's session is closed." : "The lead's session is closed, so this job is paused.")).child(button(t, "resume-lead", "Resume lead", () => resume(spaces().find((y) => y.active), "lead", "Lead"), { icon: "terminal" })));
    return root.child(this.composer(t, job));
  }
}
