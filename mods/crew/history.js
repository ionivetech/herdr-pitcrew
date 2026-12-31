// What a finished job came to, and all jobs together. Only counted from what Crew already keeps: no agent writes these pages.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { notify } from "herdr";
import { ROLE_INFO, buckets, day, modelName, plural, readable, reportText, short, since, span, spent, total } from "./model.js";
import { addNote } from "./sidekick.js";
import { button, clip, ico } from "./ui.js";

const words = (t, text, size = 12.5) => div().whitespace_normal().text_size(size).line_height("18px").text_color(t.dim).child(text);
const tile = (t, label, value, sub) => v_flex().flex_1().min_w(0).p(12).gap(2).rounded(12).bg(t.foreground + "0a").border(1).border_color(t.foreground + "12")
  .child(div().text_size(12).text_color(t.dim).child(label)).child(div().truncate().text_size(19).line_height("25px").font_semibold().text_color(t.foreground).child(value)).child(div().truncate().text_size(11.5).line_height("16px").text_color(t.dim).child(sub));
const tiles = (list) => v_flex().flex_none().gap(8).children([list.slice(0, 2), list.slice(2, 4), list.slice(4)].filter((x) => x.length).map((row) => h_flex().gap(8).children(row)));
// One measure, one colour: the length says how much, the number beside it says it exactly.
const bars = (t, list, name) => { const most = Math.max(1, ...list.map((x) => x.tokens)); return v_flex().gap(9).children(list.map((x, i) => v_flex().id(`bar-${name(x.key)}-${i}`).gap(4).tooltip(`${short(x.tokens)} new tokens, ${short(x.cached)} read again from the cache${x.redone ? `. Redone: sent back to be fixed, or failed` : ""}`)
  .child(h_flex().gap(8).text_size(12.5).line_height("17px").child(div().min_w(0).truncate().text_color(t.foreground).child(name(x.key))).child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(x.redone ? `${x.redone} of ${x.tasks} tasks redone` : "")).child(div().flex_none().text_color(t.muted).child(short(x.tokens))))
  .child(div().h(5).w_full().rounded(3).bg(t.foreground + "12").child(div().h(5).rounded(3).bg(t.accent).w(`${Math.max(1, Math.round((x.tokens / most) * 100))}%`))))); };
const role = (id) => ROLE_INFO[id]?.name ?? id, model = (id) => (id === "?" ? "Unknown model" : modelName(id));
const usage = (t, list) => { const cached = spent(list, "role").reduce((n, x) => n + x.cached, 0); return v_flex().gap(16)
  .child(v_flex().gap(8).child(div().text_size(12).text_color(t.dim).child("By model")).child(bars(t, spent(list, "model"), model)))
  .child(v_flex().gap(8).child(div().text_size(12).text_color(t.dim).child("By role")).child(bars(t, spent(list, "role"), role)))
  .child(words(t, `Counted are new tokens: what was read for the first time and what was written. Another ${short(cached)} were read again from the cache, which costs a fraction.`, 12)); };
const used = (r) => spent([r], "role").reduce((n, x) => n + x.tokens, 0);

// One job: what it brought, what it took, what is left.
export function summary(b, t, r, actions = []) {
  const now = Date.now(), end = r.ended ?? now, left = [r.left, ...r.later].filter(Boolean);
  return v_flex().gap(16)
    .child(v_flex().gap(6)
      .child(h_flex().gap(7).items_center().text_size(12).line_height("17px").font_medium().child(ico(r.open ? "spinner" : "check", 13).text_color(r.open ? t.working : t.done)).child(div().text_color(r.open ? t.muted : t.done).child(r.open ? "Still open" : r.finished || r.done === r.tasks ? "Finished" : "Ended")).child(div().text_color(t.dim).child(day(end))))
      .child(div().whitespace_normal().text_size(17).line_height("23px").font_semibold().text_color(t.foreground).child(r.name))
      .when(r.repos.length > 0, (el) => el.child(words(t, r.repos.join(", ")))))
    .child(h_flex().flex_wrap().gap(7).children(actions).child(button(t, "copy-report", "Copy report", (cx) => { cx.write_to_clipboard(reportText(r)); notify({ title: "Copied", body: "The report, as Markdown", level: "info", timeout: 1500 }); }, { icon: "note", tip: "As Markdown, for a ticket or a pull request" })))
    .child(tiles([tile(t, "Tasks done", `${r.done} of ${r.tasks}`, `in ${plural(r.rounds.length, "round")}${r.redone ? `, ${r.redone} redone` : ""}`), tile(t, "Files changed", String(r.files), `+${r.add} −${r.del} lines`), tile(t, "Time", span(r.time), r.waited ? `${span(r.waited)} waiting for you` : `agents worked ${span(r.worked)}`), tile(t, "AI used", short(used(r)), "new tokens")]))
    .child(b.section(t, "What was done", null, v_flex().gap(12).children(r.rounds.map((x, i) => h_flex().gap(10).items_start().child(div().pt(2).child(x.done === x.tasks ? ico("check", 14).text_color(t.done) : ico("queued", 14).text_color(t.dim))).child(v_flex().flex_1().min_w(0).gap(1)
      .child(h_flex().gap(8).items_start().child(div().flex_1().min_w(0).whitespace_normal().text_size(13).line_height("19px").font_medium().text_color(t.foreground).child(x.name)).child(div().flex_none().text_size(12).line_height("19px").text_color(t.dim).child(x.done === x.tasks ? plural(x.tasks, "task") : `${x.done} of ${x.tasks} tasks`)))
      .when(Boolean(x.result), (el) => el.child(b.prose(t, `sum-${r.id}-${i}`, x.result, 160, 12.5))))))))
    .when(r.found > 0, (el) => el.child(b.section(t, "Review", null, div().whitespace_normal().text_size(13).line_height("20px").text_color(t.foreground).child(`${plural(r.found, "problem")} found${r.serious ? `, ${r.serious} serious` : ""}.${r.fixed ? ` You had ${r.fixed} fixed.` : ""}`))))
    .when(left.length > 0, (el) => el.child(b.section(t, "Still to do", button(t, "sum-left", null, () => addNote(b.space, left.map(readable).join("\n")), { kind: "ghost", icon: "note", tip: "Add to Notes" }), v_flex().gap(8).when(Boolean(r.left), (y) => y.child(b.prose(t, `sum-left-${r.id}`, r.left, 260))).children(r.later.map((x) => h_flex().gap(10).items_start().child(div().pt(2).child(ico("queued", 14).text_color(t.dim))).child(div().flex_1().min_w(0).whitespace_normal().text_size(13).line_height("19px").text_color(t.muted).child(x)))))))
    .child(b.section(t, "AI usage", null, r.use.length ? usage(t, [r]) : words(t, "No usage was noted.")));
}

const PERIODS = [[7, "7 days"], [30, "30 days"], [0, "All time"]];
export function history(b, t, list) {
  const now = Date.now(), from = since(b.period, now), mine = list.filter((r) => (r.ended ?? now) >= from), timed = mine.filter((r) => r.waited != null), tokens = mine.reduce((n, r) => n + used(r), 0), bins = buckets(mine, b.period, now), most = Math.max(1, ...bins.map((x) => x.tokens)), label = (x) => (b.period ? day(x.at) : new Date(x.at).toDateString().split(" ")[1]);
  const period = h_flex().flex_none().p(2).gap(2).rounded(9).bg(t.foreground + "0a").children(PERIODS.map(([n, text]) => h_flex().id(`period-${n}`).h(24).px(10).items_center().rounded(7).cursor_pointer().text_size(12).font_medium().text_color(b.period === n ? t.foreground : t.dim).when(b.period === n, (el) => el.bg(t.selected)).on_click((_e, cx) => { b.period = n; cx.notify(); }).child(text)));
  const row = (r) => h_flex().id(`job-${r.space}-${r.id}`).mx(-8).px(8).py(8).gap(11).items_start().rounded(10).cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => { b.page = { space: r.space, id: r.id }; cx.notify(); })
    .child(div().pt(2).child(r.open || r.done < r.tasks ? ico("queued", 14).text_color(r.open ? t.working : t.dim) : ico("check", 14).text_color(t.done)))
    .child(v_flex().flex_1().min_w(0).gap(1).child(div().truncate().text_size(13).line_height("19px").font_medium().text_color(t.foreground).child(r.name)).child(div().truncate().text_size(12).line_height("17px").text_color(t.dim).child([r.open ? "Still open" : day(r.ended ?? r.started), `${r.done} of ${r.tasks} tasks`, r.repos.length > 1 ? plural(r.repos.length, "repo") : r.repos[0]].filter(Boolean).join("  ·  "))))
    .child(div().flex_none().text_size(12).line_height("19px").text_color(t.muted).child(short(used(r))));
  return v_flex().gap(16)
    .child(h_flex().flex_wrap().gap(10).items_center().child(div().flex_1().text_size(17).line_height("23px").font_semibold().text_color(t.foreground).child("History")).child(period))
    .when(!mine.length, (el) => el.child(words(t, list.length ? "No jobs in this period." : "No jobs yet. Every job you run with a crew shows up here, with what it did and what it used.", 13)))
    .when(mine.length > 0, (el) => el
      .child(tiles([tile(t, "Jobs", String(mine.length), `${mine.filter((r) => r.open).length} still open`), tile(t, "Tasks done", String(total(mine, "done")), `${total(mine, "files")} files changed`), tile(t, "AI used", short(tokens), "new tokens"), tile(t, "Problems found", String(total(mine, "found")), `${total(mine, "serious")} serious, in reviews`), tile(t, "Waiting for you", timed.length ? span(total(timed, "waited")) : "–", timed.length ? `of ${span(total(timed, "time"))}${timed.length < mine.length ? `, in ${plural(timed.length, "job")}` : ""}` : "counted from the next job on"), tile(t, "Tasks redone", String(total(mine, "redone")), `of ${total(mine, "tasks")}, sent back or failed`)]))
      .child(b.section(t, "Tokens by the day a job ended".replace("day", b.period ? "day" : "month"), div().text_size(12).text_color(t.dim).child(`most ${short(most)}`), v_flex().gap(6)
        .child(h_flex().h(84).gap(b.period === 30 ? 2 : 6).items_end().border_b(1).border_color(t.foreground + "24").children(bins.map((x, i) => h_flex().id(`bin-${i}`).flex_1().h_full().items_end().justify_center().tooltip(`${label(x)}: ${x.tokens ? `${short(x.tokens)} tokens, ${plural(x.jobs, "job")}` : "nothing"}`).hover((h) => h.bg(t.foreground + "0a")).child(div().w_full().max_w(24).h(x.tokens ? Math.max(3, Math.round((x.tokens / most) * 80)) : 0).rounded_t(4).bg(t.accent)))))
        .child(h_flex().justify_between().text_size(11).text_color(t.dim).child(label(bins[0])).child(b.period ? "Today" : "This month"))))
      .child(b.section(t, "Jobs", mine.length > 100 ? div().text_size(12).text_color(t.dim).child("newest 100") : null, v_flex().children(mine.slice(0, 100).map(row))))
      .child(b.section(t, "AI usage", null, usage(t, mine))));
}
