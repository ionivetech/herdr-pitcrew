// Look: flat lists on one background. A surface only where you decide something, one main action on it,
// and colour only in the small mark that says the state.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";

export const ico = (name, size = 14) => svg(`mods/crew/icons/${name}.svg`).size(size).flex_none();
export const FILL = ["#22a99a", "#e3814f", "#5b8def", "#8b7cf6", "#3fae6a", "#d9649a"]; // the same as Sidekick's top bar
export const TOKENS = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"]; // Herdr's names for the same hues, set in the space menu
export function spaceFill(id, index, colors) {
  const at = TOKENS.indexOf(colors?.[id]);
  return FILL[at >= 0 ? at : index % FILL.length];
}
export const avatar = (name, fill, size = 20) => h_flex().size(size).flex_none().rounded(size * 0.3).bg(fill).items_center().justify_center()
  .text_size(size * 0.55).font_bold().text_color("#ffffff").child([...(name || "?")][0].toUpperCase());

// The crew's text is read, not glanced at: its quiet greys are a step clearer than the theme's own.
export const legible = (t) => ({ ...t, muted: `${t.foreground}d0`, dim: `${t.foreground}9c` });
export const tone = (t, status) => ({ working: t.working, blocked: t.blocked, done: t.done, failed: t.ansi1 })[status] ?? t.dim;
export const glyph = (t, status, size = 14) => {
  const el = ico({ working: "spinner", blocked: "question", done: "check", failed: "x" }[status] ?? "queued", size).text_color(tone(t, status));
  return status === "working" ? el.spin(1100) : el;
};
// The one raised surface: a breath above whatever is behind it, in light and dark themes alike.
export const card = (t, el) => el.flex_none().rounded(14).bg(t.foreground + "0a").border(1).border_color(t.foreground + "12");
// Small facts as one quiet line, "Worker · Sonnet 5.6 · api".
export const facts = (t, list) => div().min_w(0).truncate().text_size(11.5).line_height("16px").text_color(t.dim).child(list.filter(Boolean).join("  ·  "));
export const LABEL = { working: "Working", blocked: "Needs you", done: "Done", failed: "Failed", queued: "Queued" };

// One segment per task, so the bar says how many as well as how far.
const ORDER = { done: 0, failed: 1, blocked: 2, working: 3, queued: 4 };
export const segments = (t, states, h = 4) => h_flex().w_full().gap(2).children([...states].sort((a, b) => ORDER[a] - ORDER[b]).map((s) => {
  const el = div().flex_1().h(h).rounded(h / 2).bg(s === "queued" ? t.selected : tone(t, s));
  return s === "working" ? el.loop("opacity", { from: 0.45, to: 1, period: 1400 }) : el;
}));

export function button(t, id, label, onClick, { kind = "soft", icon, busy = false, off = false, tip, full = false } = {}) {
  const main = kind === "primary", still = busy || off;
  return h_flex().id(id).h(28).px(label ? 11 : 0).gap(6).flex_none().items_center().justify_center().rounded(8).text_size(12.5).font_medium()
    .when(!label, (el) => el.w(28)).when(full, (el) => el.w_full())
    .bg(main ? t.solid : kind === "ghost" ? "#00000000" : t.hover).text_color(main ? t.solid_foreground : kind === "ghost" ? t.muted : t.foreground)
    .when(still, (el) => el.opacity(0.5)).when(Boolean(tip), (el) => el.tooltip(tip))
    .when(!still, (el) => el.cursor_pointer().hover((s) => (main ? s.opacity(0.88) : s.bg(t.selected).text_color(t.foreground))).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }))
    .when(busy, (el) => el.child(ico("spinner", 13).spin(900))).when(Boolean(icon) && !busy, (el) => el.child(ico(icon, 14)))
    .when(Boolean(label), (el) => el.child(div().min_w(0).truncate().child(label)));
}
export const diffstat = (t, add, del) => h_flex().flex_none().gap(5).text_size(11).font_medium()
  .when(add > 0 || !del, (el) => el.child(div().text_color(t.ansi2).child(`+${add}`))).when(del > 0, (el) => el.child(div().text_color(t.ansi1).child(`−${del}`)));
export const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
