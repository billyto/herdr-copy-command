# Copy command

A small popup that lists the shell commands a coding agent (Claude Code, Copilot CLI) showed
you in a terminal, newest first. Click one, or press Enter, and it's on your clipboard, ready
to paste somewhere else. Open it with ⌘⇧C, the command palette, or a copy icon in the pane
header.

![Copy command](preview.png)

## What you see

- **Popup:** 460 × 340 px, Herdr's normal popup frame, `theme().popover` background, 12.5 px text.
- **Header:** 36 px high, 12 px side padding, 1 px `border` line below. "Copy a command" in
  semibold, then "in <pane name>" in `dim` 12 px, truncated. On the right, the number of
  commands found, in `dim` 11.5 px.
- **List:** fills the rest and scrolls (`overflow_y_scrollbar`), 4 px padding, 1 px between rows.
  Each row has 8 px side padding, 5 px vertical padding and 6 px corners. It shows the command
  in the terminal font (`settings().font_family`, 12 px) on one truncated line, with line
  breaks shown as spaces. A label on the right reads "Copy" in 11 px: `foreground` on the
  current row, `dim` on the others. It reads "Copied" in `done` once that row is copied. The
  current row has a `selected` background, and other rows show `hover` under the pointer.
  The full command, with its line breaks, is in the row's tooltip.
- **Footer:** 26 px high, 1 px `border` line above, `dim` 11 px hints: "↑↓ choose", "↵ copy",
  "esc close".
- **Empty states:** "Reading…" while it asks herdr-core, "No commands found in the last 400
  lines", or "No terminal is focused".
- **Header icon (optional):** a 14 px copy-with-prompt glyph (`copy.svg`, tinted) in the pane
  header's right end, next to the agent status. It has 3 px padding, 4 px corners and is
  `dim`; on hover it gets a `hover` background and `foreground` color, plus the tooltip
  "Copy a command (⌘⇧C)". It shows on terminal panes only, and always, not just on hover.

## How it behaves

- **Opening:**
  - ⌘⇧C (`mod.open:copy-command` in `keys.json`'s `global` section) and the palette entry
    "Copy a command from this terminal" read the focused terminal.
  - The header icon opens it as a popup at the pointer, with `props { terminal, name }` for
    *that* pane.
  - Pressing ⌘⇧C again closes it.
- **Reading:** on open, it reads the terminal's last 400 rows with `terminalRows`, 128 at a
  time, and joins rows marked `wrapped` back into whole lines. If the terminal has no attached
  view (`terminalRows` returns null), it falls back to `hc read <terminal> --lines 400`.
- **Finding commands** (`detect.js`):
  - **Where it looks:** only inside agent replies. A reply runs from a line starting `⏺ ` or
    `● ` to the next line starting `❯`, `✻`, `※`, `∷`, `─`, `╭`, `╰` or another bullet.
    Continuation lines lose the reply's 2-space indent.
  - **Skipped:**
    - Tool echoes (`⏺ Bash(…)`, `⏺ Read(…)`, any `⏺ Word(`) and their `⎿` output. Output
      lines indented 4+ spaces are skipped until a blank or 2-space line.
    - "Ran N shell commands" lines.
    - List items (`- `, `* `, `• `, `1. `).
  - **A command line:**
    - starts with `$ ` or `! `, which is removed; or
    - starts with a known program, from a list of about 180: git, gh, brew, npm, cargo,
      python3, curl, docker, herdr-app, hc, claude, xcodebuild, tee, xargs, …; or
    - starts with a path to a program (`./x`, `~/x`, `/x`).
    - Leading `VAR=value` words and `sudo`, `time`, `nohup` or `exec` are looked past.
  - **Prose guards:**
    - The line is rejected if it contains a sentence end followed by a capital (`. T`), if
      the first argument is a stopword (sure, it, the, to, your, …), or if it's over 400
      characters.
    - Ambiguous programs (make, go, open, cat, cd, ls, rm, cp, mv, find, echo, …) need an
      argument that looks like one: it starts with `- . / ~ $ " ' \` < > |`, contains
      `/ = . : @`, or is a single lowercase word. "make build" and "go test ./..." count;
      "Make sure…" and "Go to Settings…" don't. `ls` alone counts.
  - **Joining:**
    - A line ending in ` \` takes the next non-blank lines into the same entry.
    - A line with `<<EOF`, `<<'EOF'` or `<<-EOF` takes every line up to the closing marker,
      keeping their indentation, but only if the marker is on screen. Otherwise it's just
      the first line.
  - **Result:** newest first, duplicates removed, at most 30 entries.
- **Never found:** commands inside a sentence ("run `brew --version` to…"). This is on
  purpose, because the person chose a clean list over catching those.
- **Copying:**
  - Click a row, or press Enter or ⌘C on the current row.
  - It runs `exec("sh", ["-c", 'printf %s "$1" | pbcopy', "_", cmd])`, which copies the exact
    text, line breaks included, with no trailing newline.
  - The row turns "Copied", a toast "Copied" with the command (cut at 120 characters) shows
    for 2 s, and the popup closes 350 ms later.
  - If `pbcopy` fails, an error toast shows and the popup stays open.
- **Keys:** ↓ or Ctrl-N moves down and ↑ or Ctrl-P moves up, both wrapping round. Esc closes.
  The popup focuses its own handle on open.
- **Agent statuses:** none of them matter; it reads whatever text is on screen when it opens.
  It doesn't follow output once open.

## Built from

- **Mod folder:** `mods/copy-command/` with `mod.json`, `main.js`, `detect.js` and `copy.svg`.
  - `mod.json`: `{"place": "none", "title": "Copy command", "overlay": {"width": 460,
    "height": 340}, "palette": [{"title": "Copy a command from this terminal", "command":
    "mod.open", "args": {"name": "copy-command"}, "words": "clipboard shell"}]}`.
  - `detect.js` is pure (no `herdr` imports). It exports `findCommands(lines, max = 30)`,
    `replyLines(lines)` and `looksLikeCommand(line)`, so `node` can run it against saved
    `hc read` dumps.
- **`herdr` functions:** `terminalRows`, `hc`, `exec`, `focused`, `panes`, `props`,
  `closeOverlay`, `notify`, `settings`, `theme`. From `gpui-kit`: `View`, `div`. From
  `gpui-base`: `v_flex`, `h_flex`.
- **Programs run:** `sh` and `pbcopy` (macOS), and `hc read` as the fallback. No network, no
  files written.
- **Key:** `"cmd-shift-c": "mod.open:copy-command"` in `keys.json` → `global`.
- **Header icon:** this needs the person's own pane-header mod, since the shipped `pane` is
  read-only, so clone it first with `herdr-app do mod.clone '{"name":"pane","as":"my-pane"}'`.
  Add one child before the hover-only buttons:
  `.when(Boolean(p.terminal), el => el.child(div().id(`ph-c-${pane}`)…on_click((_e, cx) => {
  cx.stop_propagation(); openOverlay({ mod: "copy-command", kind: "popup", at: "pointer",
  width: 460, height: 340, props: { terminal: p.terminal, name } }); })…))`.
- **Art:** `copy.svg`, 24×24 stroke icon (`currentColor`, width 2): two overlapping rounded
  squares with a small `>_` prompt in the front one.

## Watch out

- **Write `mod.json` first.** If Herdr sees the folder before `mod.json` exists, it docks a
  default 320 px copy into the shown layout, and can wrap the layout root in a new row. If that
  happens, remove the block and unwrap the root.
- **Fullscreen agents have almost no scrollback.** Claude Code running fullscreen (alternate
  screen) gives `terminalRows` only the visible screen, about 50 lines. A command that has
  scrolled away isn't found until the person scrolls back to it.
- **Claude Code draws code blocks with no fences,** at the same 2-space indent as its prose.
  That's why detection works line by line on what a line starts with, and why a bare English
  word as the first token needs the ambiguity checks.
- **Tool output must be skipped as a block,** not just the `⎿` line. The lines after it are
  indented 5 spaces and often hold real-looking commands, such as the agent's own `Bash` calls.
- **Plain shell terminals list nothing.** Build logs (xcodebuild's `cd /path` lines) would
  otherwise flood the list, so only agent reply blocks are read.
- **The header icon must not be hover-only.** The first build put it with split, zoom and
  close, and the person couldn't find it.
- **Clicks and keys can't be driven from the CLI,** since `herdr-app` has no synthetic input.
  Verify by opening with `herdr-app do mod.open '{"name":"copy-command"}'`, then
  `herdr-app shot`. Check the copy path by running the same `sh -c … | pbcopy` and `pbpaste`.
- **macOS only as written** (`pbcopy`). On Linux use `wl-copy` or `xclip`; on Windows use
  `clip`. A remote terminal's command still lands on this computer's clipboard.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/copy-command` prints `check passed`, and no
  `keys.error` appears after adding the key.
- A terminal showing this Claude-style text:

  ```
  ⏺ Run these:

    brew install ripgrep
    docker run --rm -it \
      -v "$PWD":/work alpine sh

    Make sure the folder exists first.
    make sure it works
    open -a Herdr

  ⏺ Bash(git push origin main)
    ⎿  Everything up-to-date
       git log --oneline -1
  ```

  lists exactly 3 entries, newest first: `open -a Herdr`, the joined `docker run … alpine sh`,
  and `brew install ripgrep`. None of the prose lines, `git push` or `git log` appear.
- A heredoc (`cat <<'EOF'` / a body line / `EOF`) is one entry, and copying it gives all three
  lines.
- Clicking a row puts its exact text on the clipboard (`pbpaste` matches), shows the "Copied"
  toast and closes the popup.
- ⌘⇧C with a terminal focused opens the popup for that terminal, and pressing it again
  closes it.
- The header copy icon is visible on every terminal pane without hovering, and opens the
  popup at the pointer for that pane's terminal.
