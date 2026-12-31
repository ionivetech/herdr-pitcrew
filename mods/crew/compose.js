// Where the person writes: many lines, pasted or dropped images, attached files. Like an agent's terminal: Enter sends, Shift+Enter is a new line.
import { div, image } from "gpui-kit";
import { h_flex, v_flex, Textarea, TextareaState } from "gpui-base";
import { appHome, exec, notify, pickFiles } from "herdr";
import { button, ico } from "./ui.js";

const DIR = "data/crew-images", IMAGE = /\.(png|jpe?g|gif|webp)$/i, name = (p) => p.slice(p.lastIndexOf("/") + 1);
// Keeps an image where agents can read it and Herdr can show it (it draws only from its own folder): the clipboard's, or a copy
// of $3. Images older than the jobs that used them go.
const SAVE = `umask 077; d="$1"; f="$2"; mkdir -p "$d" && find "$d" -type f -mtime +14 -delete
if [ -n "$3" ]; then cp "$3" "$f"
elif command -v osascript >/dev/null; then osascript -e 'on run a' -e 'set d to (the clipboard as «class PNGf»)' -e 'set f to open for access (POSIX file (item 1 of a)) with write permission' -e 'write d to f' -e 'close access f' -e 'end run' "$f"
elif command -v wl-paste >/dev/null; then wl-paste -t image/png > "$f"; else xclip -selection clipboard -t image/png -o > "$f"; fi && [ -s "$f" ] || { rm -f "$f"; exit 1; }`;
let n = 0;
export async function keepImage(from) {
  const dir = `${appHome()}/${DIR}`, file = `${dir}/${Date.now()}-${n++}${from ? `-${name(from)}` : ".png"}`;
  const r = await exec("sh", ["-c", SAVE, "_", dir, file, from ?? ""]).catch(() => null);
  return r?.code === 0 ? file : null;
}

// The text area has its own Enter, bound at its own depth. "> !none" matches that same depth whatever its context is called,
// and there the newer binding wins. Call once per view, never in render.
export const bindEnter = (cx) => cx.bind_keys([["enter", "crew_send"], ["shift-enter", "crew_newline"], ["alt-enter", "crew_newline"]].map(([keystroke, action]) => ({ keystroke, action, context: "CrewWrite > !none" })));

export class Composer {
  // Made in a task or a handler, never in render: it owns a text state. `onSend(cx, text)` resolves true once it was delivered.
  constructor(placeholder, onSend, [min, max] = [2, 12]) {
    this.files = []; this.big = false; this.rows = [min, max]; this.onSend = onSend; this.busy = false;
    this.state = TextareaState.new({ placeholder, rows: min }); this.state.set_auto_grow(min, max);
    this.state.on("change", (_e, cx) => cx.notify()); this.state.on("submit", (e, cx) => { if (!e?.shift) this.send(cx); });
    this.state.on("focus", (_e, cx) => { this.on = true; cx.notify(); }); this.state.on("blur", (_e, cx) => { this.on = false; cx.notify(); });
    this.state.on("paste_other", (_e, cx) => cx.spawn(async (cx) => { const f = await keepImage(); if (f) this.put([f], cx); else notify({ title: "Nothing to paste", body: "The clipboard holds no text or image", level: "info", timeout: 3000 }); }));
  }
  put(paths, cx) { this.files = [...new Set([...this.files, ...paths])]; cx.notify(); }
  add(paths, cx) { cx.spawn(async (cx) => { for (const p of paths) this.put([(IMAGE.test(p) && (await keepImage(p))) || p], cx); }); }
  focus() { this.state.focus(); }
  // Agents open a path themselves, whichever agent it is, so files travel as paths.
  text() { const s = this.state.value().trim(); return [s, ...this.files.map((f) => (IMAGE.test(f) ? `[image] ${f}` : `[file] ${f}`))].filter(Boolean).join("\n"); }
  send(cx) {
    const text = this.text();
    if (!text || this.busy) return;
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => { const ok = await this.onSend(cx, text).catch(() => false); this.busy = false; if (ok) { this.state.set_value(""); this.files = []; if (this.big) this.grow(); } cx.notify(); });
  }
  grow() { this.big = !this.big; this.state.set_auto_grow(...(this.big ? [18, 30] : this.rows)); }

  // `label` gives the tall form with its own button (a new job). Without it: one line that grows as you write.
  render(t, id, label) {
    const empty = !this.state.value().trim() && !this.files.length, tall = Boolean(label) || this.big;
    const attach = button(t, `${id}-clip`, null, (cx) => cx.spawn(async (cx) => { const p = await pickFiles({ prompt: "Attach", multiple: true }).catch(() => null); if (p) this.add(p, cx); }), { kind: "ghost", icon: "clip", tip: "Attach files. You can also paste (⌘V) or drop an image" });
    const grow = button(t, `${id}-big`, null, (cx) => { this.grow(); this.focus(); cx.notify(); }, { kind: "ghost", icon: "expand", tip: this.big ? "Smaller" : "More room to write" });
    const send = button(t, `${id}-send`, label ?? null, (cx) => this.send(cx), { kind: empty && !label ? "ghost" : "primary", icon: "send", busy: this.busy, off: empty, tip: "Enter sends · Shift+Enter for a new line" });
    const field = Textarea.new(this.state).w_full().px(6).py(4).text_size(13).line_height("20px").text_color(t.foreground);
    return v_flex().id(id).key_context("CrewWrite").on_action("crew_send", (_e, cx) => this.send(cx)).on_action("crew_newline", (_e, cx) => { this.state.replace("\n"); cx.notify(); }).flex_none().gap(4).p(5).rounded(12).bg(t.foreground + "0a").border(1).border_color(this.on ? t.foreground + "40" : t.foreground + "14").on_drop((e, cx) => this.add(e.paths, cx))
      .when(tall, (el) => el.child(field))
      .when(this.files.length > 0, (el) => el.child(h_flex().flex_wrap().gap(6).px(4).children(this.files.map((f, i) =>
        h_flex().h(38).pl(5).pr(3).gap(7).items_center().rounded(8).bg(t.hover).text_size(12).text_color(t.muted).tooltip(f).id(`${id}-f${i}`)
          .child(f.includes(`/${DIR}/`) ? image(`${DIR}/${name(f)}`).size(28).rounded(5).flex_none() : ico("file", 14)).child(div().max_w(150).truncate().child(f.includes(`/${DIR}/`) ? name(f).replace(/^\d+-\d+-?/, "").replace(/^\.png$/, "Pasted image") : name(f)))
          .child(button(t, `${id}-x${i}`, null, (cx) => { this.files = this.files.filter((x) => x !== f); cx.notify(); }, { kind: "ghost", icon: "x", tip: "Remove" }))))))
      .child(tall ? h_flex().gap(2).items_center().child(attach).child(grow).child(div().flex_1()).child(send)
        : h_flex().gap(2).items_end().child(attach).child(div().flex_1().min_w(0).child(field)).when(this.on || !empty, (el) => el.child(grow)).child(send));
  }
}
