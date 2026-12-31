// Which agent and model each role runs. Saved in shared state, so the launcher and every panel read the same choice.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, Popover } from "gpui-base";
import { checking, closeOverlay, knownAgents, props, setShared, shared, theme } from "herdr";
import { AT_ONCE, DEFAULT_ROLES, MOST, ROLES, ROLE_INFO, modelName } from "./model.js";
import { loadModels } from "./store.js";
import { button, ico } from "./ui.js";

export class Roles {
  constructor(cx) {
    this.agents = null; this.lists = {}; this.open = null;
    this.find = InputState.new({ placeholder: "Search models…" });
    this.find.on("change", (_e, cx) => cx.notify()); this.find.on("submit", (_e, cx) => { const m = this.open && this.found(this.open)[0]; if (m) this.choose(this.open, m.id, cx); });
    if (!checking()) cx.spawn(async (cx) => { this.agents = (await knownAgents().catch(() => [])).filter((a) => a.installed); cx.notify(); this.lists = await loadModels(); cx.notify(); });
  }
  of(r) { return { ...DEFAULT_ROLES[r], ...(shared("crew.roles") ?? {})[r] }; }
  set(r, v, cx) { setShared("crew.roles", { ...(shared("crew.roles") ?? {}), [r]: { ...this.of(r), ...v } }); cx.notify(); }
  // Another agent does not know this one's model names, so it starts at its own default.
  pick(r, agent, cx) { if (agent === this.of(r).agent) return; const model = agent === DEFAULT_ROLES[r].agent ? DEFAULT_ROLES[r].model : ""; this.set(r, { agent, model }, cx); }

  // What the choice means today: "Newest Opus" alone would not say which one runs.
  label(r) { const { agent, model } = this.of(r), x = this.lists[agent]?.find((m) => m.id === model); return !model ? "Agent's default" : x?.now ? `${x.now} · newest` : x?.name ?? modelName(model); }
  // The list, narrowed by what is typed. A full model name that is not in it can be used as typed.
  found(r) {
    const now = this.of(r), all = this.lists[now.agent] ?? [], q = this.find.value().trim(), hit = (m) => `${m.name} ${m.now ?? ""} ${m.id}`.toLowerCase().includes(q.toLowerCase());
    const list = [...all, ...(now.model && !all.some((m) => m.id === now.model) ? [{ id: now.model, name: modelName(now.model) }] : []), { id: "", name: "Agent's default" }];
    const some = q ? list.filter(hit) : list;
    return some.length || !q ? some : [{ id: q, name: `Use "${q}"`, typed: true }];
  }
  choose(r, model, cx) { this.open = null; this.set(r, { model }, cx); }
  // The height ends in the middle of a line, so it shows that there is more to scroll to.
  // overflow_y_scroll, not ..._scrollbar: with only a max height, the latter never scrolls.
  menu(t, r) {
    const now = this.of(r), list = this.found(r), head = (text) => div().flex_none().px(8).pt(8).pb(3).text_size(11).text_color(t.dim).child(text);
    const row = (m) => h_flex().id(`${r}-m-${m.id || "default"}`).h(28).px(8).gap(6).flex_none().items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.choose(r, m.id, cx))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(m.name)).when(Boolean(m.now), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(m.now)))
      .child(div().w(13).flex_none().when(m.id === now.model, (el) => el.child(ico("check", 13).text_color(t.accent))));
    const newest = list.filter((m) => m.now), exact = list.filter((m) => !m.now);
    return v_flex().w(250).p(5).rounded(10).bg(t.popover).border(1).border_color(t.border).shadow_lg()
      .child(h_flex().h(30).px(8).gap(7).items_center().rounded(7).bg(t.background).border(1).border_color(t.input).child(ico("scout", 13).text_color(t.dim)).child(Input.new(this.find).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
      .child(v_flex().id(`${r}-list`).max_h(326).overflow_y_scroll()
        .when(newest.length > 0, (el) => el.child(head("Follows new releases")).children(newest.map(row)))
        .when(exact.length > 0, (el) => el.child(head(exact[0].typed ? "Not in the list. The agent must know this name" : `${newest.length ? "One exact version" : "Models"} · ${exact.filter((m) => m.id).length}`)).children(exact.map(row))));
  }
  model(t, r) {
    const open = this.open === r;
    return Popover.new(`${r}-model`).anchor("top_right").open(open).on_open_change((v, cx) => { this.open = v ? r : null; if (v) { this.find.set_value(""); this.find.focus(); } cx.notify(); })
      .trigger(h_flex().id(`${r}-model-btn`).w(170).flex_none().h(30).px(9).gap(6).items_center().rounded(8).cursor_pointer().bg(t.background).border(1).border_color(open ? t.accent : t.input).hover((s) => s.bg(t.hover))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(this.label(r))).child(ico("down", 13).text_color(t.dim)))
      .content(div().pt(4).child(this.menu(t, r)));
  }
  row(t, r) {
    const now = this.of(r), list = this.agents?.length ? this.agents : [{ key: now.agent, name: now.agent }];
    return h_flex().py(13).gap(14).items_center().border_t(1).border_color(t.border)
      .child(h_flex().size(32).flex_none().items_center().justify_center().rounded(9).bg(t.hover).child(ico(r, 16).text_color(t.foreground)))
      .child(v_flex().w(190).flex_none().gap(1).child(div().text_size(13.5).font_medium().text_color(t.foreground).child(ROLE_INFO[r].name)).child(div().whitespace_normal().text_size(11.5).line_height("15px").text_color(now.agent === "claude" ? t.dim : t.ansi3).child(now.agent === "claude" ? ROLE_INFO[r].does : "Crew can start Claude Code only, for now")))
      .child(h_flex().flex_1().min_w(0).flex_wrap().gap(4).children(list.map((a) => { const on = a.key === now.agent;
        return h_flex().id(`${r}-${a.key}`).size(30).items_center().justify_center().rounded(8).cursor_pointer().tooltip(a.name).border(1).border_color(on ? t.accent : "#00000000").when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.opacity(0.6)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.pick(r, a.key, cx))
          .child(!a.icon ? div().text_size(12).child(a.name[0].toUpperCase()) : a.tint ? svg(a.icon).size(16).text_color(t.foreground) : image(a.icon).size(16)); })))
      .child(this.model(t, r));
  }
  // More agents finish sooner, and use up your limits sooner.
  many(t) {
    const n = shared("crew.atOnce") ?? AT_ONCE, step = (id, sign, to, tip) => button(t, id, sign, (cx) => { if (to >= 1 && to <= MOST) { setShared("crew.atOnce", to); cx.notify(); } }, { tip });
    return h_flex().py(13).gap(14).items_center().border_t(1).border_color(t.border)
      .child(v_flex().flex_1().min_w(0).gap(1).child(div().text_size(13.5).font_medium().text_color(t.foreground).child("Tasks running at the same time")).child(div().whitespace_normal().text_size(11.5).line_height("15px").text_color(t.dim).child(`With ${n}, up to ${n === 1 ? "1 agent works" : `${n} agents work`} at once, besides the lead, and other tasks wait. More is faster but uses your limits sooner. One repo never has two workers at once.`)))
      .child(h_flex().flex_none().gap(8).items_center().child(step("fewer", "−", n - 1, "Fewer")).child(div().w(18).text_center().text_size(14).font_medium().text_color(t.foreground).child(String(n))).child(step("more", "+", n + 1, "More")));
  }
  render() {
    const t = theme();
    return v_flex().size_full().p(20).overflow_hidden().bg(t.popover)
      .child(h_flex().items_start().pb(14).child(v_flex().flex_1().gap(3).child(div().text_size(16).font_semibold().text_color(t.foreground).child("Agents and models")).child(div().text_size(12.5).text_color(t.dim).child("Used for the next job. Agents already running keep their model.")))
        .child(button(t, "roles-close", null, () => closeOverlay(props().overlay), { kind: "ghost", icon: "x", tip: "Close" })))
      .children(ROLES.map((r) => this.row(t, r))).child(this.many(t));
  }
}
