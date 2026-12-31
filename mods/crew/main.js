// Crew. One mod, three faces by props().part: "side" (the sidebar list), "board" (the Crew panel), else the roles dialog.
import { View } from "gpui-kit";
import { props } from "herdr";
import { Side } from "./side.js";
import { Board } from "./board.js";
import { Roles } from "./roles.js";

export default class Crew extends View {
  init(_p, cx) { const part = props()?.part; this.face = part === "side" ? new Side(cx) : part === "board" ? new Board(cx) : new Roles(cx); }
  render(cx) { return this.face.render(cx); }
}
