// Copy command: a popup listing shell commands an agent showed in a terminal, newest first.
// Click one (or Enter) to put it on the clipboard. Opened by the pane header's copy button
// (props { terminal, name }) or by cmd-shift-c (mod.open, no props: the focused terminal).

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { closeOverlay, exec, focused, hc, notify, panes, props, settings, terminalRows, theme } from "herdr";
import { findCommands } from "./detect.js";

const ROWS = 400;

/** The terminal's last ROWS rows as text lines, with soft-wrapped rows joined. */
function readLines(terminal) {
  const head = terminalRows(terminal, 0, 1);
  if (!head) return null;
  const lines = [];
  let current = "";
  for (let from = Math.max(0, head.total - ROWS); from < head.total; from += 128) {
    const part = terminalRows(terminal, from, Math.min(128, head.total - from));
    if (!part) return null;
    for (const row of part.rows) {
      current += row.cells.map((c) => c.text || " ").join("");
      if (row.wrapped) continue;
      lines.push(current.replace(/\s+$/, ""));
      current = "";
    }
  }
  if (current) lines.push(current.replace(/\s+$/, ""));
  return lines;
}

export default class CopyCommand extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.terminal = p.terminal ?? focused()?.terminal ?? null;
    const pane = panes().find((x) => x.terminal === this.terminal);
    this.name = p.name ?? pane?.name ?? pane?.program?.name ?? pane?.title ?? this.terminal ?? "";
    this.commands = null;
    this.index = 0;
    this.copied = null;
    this.h = cx.focus_handle();
    try { this.h.focus(); } catch { /* takes the keyboard on first click instead */ }
    if (!this.terminal) { this.commands = []; return; }
    const lines = readLines(this.terminal);
    if (lines) { this.commands = findCommands(lines); return; }
    // No attached view (a terminal not on screen): ask herdr-core for its text instead.
    cx.spawn(async (cx) => {
      const r = await hc(["read", this.terminal, "--lines", String(ROWS)]).catch(() => null);
      this.commands = r?.code === 0 ? findCommands(r.stdout.split("\n")) : [];
      cx.notify();
    });
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  copy(i, cx) {
    const cmd = this.commands?.[i];
    if (!cmd) return;
    this.index = i;
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", 'printf %s "$1" | pbcopy', "_", cmd]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) {
        notify({ title: "Couldn't copy the command", body: r.stderr?.trim() || "pbcopy failed", level: "error" });
        return;
      }
      this.copied = i;
      cx.notify();
      notify({ title: "Copied", body: cmd.length > 120 ? `${cmd.slice(0, 117)}…` : cmd, level: "success", timeout: 2000 });
      cx.timer.after(350, () => this.close());
    });
  }

  onKey(e, cx) {
    const n = this.commands?.length ?? 0;
    if (e.keystroke === "escape") { cx.stop_propagation(); this.close(); return; }
    if (!n) return;
    if (e.keystroke === "down" || e.keystroke === "ctrl-n") this.index = (this.index + 1) % n;
    else if (e.keystroke === "up" || e.keystroke === "ctrl-p") this.index = (this.index - 1 + n) % n;
    else if (e.keystroke === "enter" || e.keystroke === "cmd-c") { this.copy(this.index, cx); return; }
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  render() {
    const t = theme();
    const mono = settings().font_family;
    const list = this.commands;
    return v_flex().id("copy-command").size_full().min_h(0).bg(t.popover).text_color(t.foreground).text_size(12.5)
      .track_focus(this.h).on_key_down((e, cx) => this.onKey(e, cx))
      .child(h_flex().h(36).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Copy a command"))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(this.name ? `in ${this.name}` : ""))
        .when(Boolean(list?.length), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(String(list.length)))))
      .child(list === null
        ? div().p(12).text_color(t.dim).child("Reading…")
        : !list.length
          ? div().p(12).text_color(t.dim).child(this.terminal ? `No commands found in the last ${ROWS} lines` : "No terminal is focused")
          : v_flex().id("copy-command-list").flex_1().min_h(0).overflow_y_scrollbar().p(4).gap(1).children(list.map((cmd, i) => {
              const on = i === this.index, done = i === this.copied;
              return h_flex().id(`cmd-${i}`).px(8).py(5).gap(8).items_center().rounded(6)
                .bg(on ? t.selected : t.popover).hover((s) => s.bg(on ? t.selected : t.hover))
                .tooltip(cmd)
                .on_click((_e, cx) => this.copy(i, cx))
                .child(div().flex_1().min_w(0).truncate().font_family(mono).text_size(12).child(cmd.replace(/\n\s*/g, " ")))
                .child(div().flex_none().text_size(11).text_color(done ? t.done : on ? t.foreground : t.dim).child(done ? "Copied" : "Copy"));
            })))
      .child(h_flex().h(26).flex_none().px(12).gap(12).items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
        .child("↑↓ choose").child("↵ copy").child("esc close"));
  }
}
