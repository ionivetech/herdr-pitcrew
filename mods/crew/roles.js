// Which agent and model each role runs. Saved in shared state, so the launcher and every panel read the same choice.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { checking, closeOverlay, knownAgents, props, setShared, shared, theme } from "herdr";
import { AT_ONCE, DEFAULT_ROLES, MOST, ROLES, ROLE_INFO } from "./model.js";
import { button, ico } from "./ui.js";

export class Roles {
  constructor(cx) {
    this.agents = null;
    this.models = Object.fromEntries(ROLES.map((r) => { const f = InputState.new({ placeholder: "Agent's default", value: this.of(r).model }); f.on("change", (_e, cx) => this.set(r, { model: f.value().trim() }, cx)); return [r, f]; }));
    if (!checking()) cx.spawn(async (cx) => { this.agents = (await knownAgents().catch(() => [])).filter((a) => a.installed); cx.notify(); });
  }
  of(r) { return { ...DEFAULT_ROLES[r], ...(shared("crew.roles") ?? {})[r] }; }
  set(r, v, cx) { setShared("crew.roles", { ...(shared("crew.roles") ?? {}), [r]: { ...this.of(r), ...v } }); cx.notify(); }
  // Another agent does not know this one's model names, so it starts at its own default.
  pick(r, agent, cx) { if (agent === this.of(r).agent) return; const model = agent === DEFAULT_ROLES[r].agent ? DEFAULT_ROLES[r].model : ""; this.models[r].set_value(model); this.set(r, { agent, model }, cx); }

  row(t, r) {
    const now = this.of(r), list = this.agents?.length ? this.agents : [{ key: now.agent, name: now.agent }];
    return h_flex().py(13).gap(14).items_center().border_t(1).border_color(t.border)
      .child(h_flex().size(32).flex_none().items_center().justify_center().rounded(9).bg(t.hover).child(ico(r, 16).text_color(t.foreground)))
      .child(v_flex().w(190).flex_none().gap(1).child(div().text_size(13.5).font_medium().text_color(t.foreground).child(ROLE_INFO[r].name)).child(div().whitespace_normal().text_size(11.5).line_height("15px").text_color(t.dim).child(ROLE_INFO[r].does)))
      .child(h_flex().flex_1().min_w(0).flex_wrap().gap(4).children(list.map((a) => { const on = a.key === now.agent;
        return h_flex().id(`${r}-${a.key}`).size(30).items_center().justify_center().rounded(8).cursor_pointer().tooltip(a.name).border(1).border_color(on ? t.accent : "#00000000").when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.opacity(0.6)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.pick(r, a.key, cx))
          .child(!a.icon ? div().text_size(12).child(a.name[0].toUpperCase()) : a.tint ? svg(a.icon).size(16).text_color(t.foreground) : image(a.icon).size(16)); })))
      .child(h_flex().w(130).flex_none().h(30).px(9).items_center().rounded(8).bg(t.background).border(1).border_color(t.input).child(Input.new(this.models[r]).w_full().h_full().text_size(12.5).text_color(t.foreground)));
  }
  // More agents finish sooner, and use up your limits sooner.
  many(t) {
    const n = shared("crew.atOnce") ?? AT_ONCE, step = (id, sign, to, tip) => button(t, id, sign, (cx) => { if (to >= 1 && to <= MOST) { setShared("crew.atOnce", to); cx.notify(); } }, { tip });
    return h_flex().py(13).gap(14).items_center().border_t(1).border_color(t.border)
      .child(v_flex().flex_1().min_w(0).gap(1).child(div().text_size(13.5).font_medium().text_color(t.foreground).child("Agents at once")).child(div().whitespace_normal().text_size(11.5).line_height("15px").text_color(t.dim).child(`1 to ${MOST}. The other tasks wait their turn. Two workers never change the same repo at the same time.`)))
      .child(h_flex().flex_none().gap(8).items_center().child(step("fewer", "−", n - 1, "Fewer")).child(div().w(18).text_center().text_size(14).font_medium().text_color(t.foreground).child(String(n))).child(step("more", "+", n + 1, "More")));
  }
  render() {
    const t = theme();
    return v_flex().size_full().p(20).bg(t.popover)
      .child(h_flex().items_start().pb(14).child(v_flex().flex_1().gap(3).child(div().text_size(16).font_semibold().text_color(t.foreground).child("Agents and models")).child(div().text_size(12.5).text_color(t.dim).child("Used for the next job. Agents already running keep their model.")))
        .child(button(t, "roles-close", null, () => closeOverlay(props().overlay), { kind: "ghost", icon: "x", tip: "Close" })))
      .children(ROLES.map((r) => this.row(t, r))).child(this.many(t));
  }
}
