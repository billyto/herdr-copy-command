// Finds shell commands an agent showed you, in a terminal's text lines (oldest first).
//
// Claude Code draws a reply as "⏺ text" with continuation lines indented 2 spaces, and its
// code blocks with the same indent and no ``` fences. So only reply blocks are read (from a
// "⏺ "/"● " line to the next prompt, status line or bullet), tool echoes like "⏺ Bash(...)"
// and their "⎿" output are skipped, and a line counts when it starts like a command.
// Pure functions: no herdr imports, so `node` can run it against saved `hc read` dumps.

const PROGRAMS = new Set(`git gh brew npm pnpm yarn npx bun bunx deno node cargo rustup go python python3 pip pip3
uv uvx pipx make cmake docker podman kubectl helm terraform curl wget ssh scp rsync cd ls cat rm cp mv mkdir rmdir
touch chmod chown ln export source sudo herdr-app hc claude rtk swift swiftc xcodebuild xcrun xcode-select open
defaults launchctl killall kill pkill ps lsof tail head grep rg fd find sed awk jq tar unzip zip echo printf env
which brew mas gem bundle rails ruby php composer java mvn gradle dotnet code cursor zed vim nvim nano tmux
pod fastlane gcloud aws az fly vercel netlify heroku supabase psql mysql redis-cli sqlite3 ffmpeg say diskutil
softwareupdate networksetup sysctl codesign security tccutil plutil mdfind pbcopy pbpaste
tee xargs wc sort uniq cut tr diff patch less man du df watch nc dig ping base64 shasum openssl gpg`.split(/\s+/));

// Words that also start English sentences: these need an argument that looks like one.
const AMBIGUOUS = new Set(["make", "go", "open", "cat", "cd", "ls", "rm", "cp", "mv", "find", "head", "tail",
  "touch", "kill", "echo", "source", "export", "code", "say", "env", "which", "grep", "ps", "head", "sort"]);
const ARGLIKE = /^(-|\.|\/|~|\$|"|'|`|<|>|\||[\w.-]*[/=.:@]|[a-z][\w-]*$)/;
const STOPWORDS = new Set(["sure", "it", "the", "a", "an", "sense", "them", "this", "that", "to", "your", "my",
  "up", "back", "through", "into", "and", "or", "in", "on", "for", "with", "is", "are", "was", "of", "out", "some"]);

const BULLET = /^(⏺|●) /;
const TOOL = /^(⏺|●) [A-Z][\w-]*(\(|$)/; // "⏺ Bash(...)", "⏺ Read(...)", "⏺ Update(...)"
const END = /^(❯|✻|※|∷|─|╭|╰|>|\$ $)/;

function stripPrompt(s) {
  return s.replace(/^(\$|!|❯|%)\s+/, "");
}

/** Whether one (already de-indented) line reads as a shell command. */
export function looksLikeCommand(line) {
  const s = line.trim();
  if (!s || s.length > 400) return false;
  if (/^(\$|!)\s+\S/.test(s)) return true; // "$ cmd" or "! cmd" (Claude's shell prefix)
  const words = s.split(/\s+/);
  let i = 0;
  while (i < words.length && /^[A-Z_][A-Z0-9_]*=\S*$/.test(words[i])) i++; // FOO=bar cmd
  const first = words[i];
  if (!first) return false;
  const prog = first.replace(/^(sudo|time|nohup|exec)$/, "");
  const name = prog || words[i + 1];
  if (!name) return false;
  const isPath = /^(\.{1,2}\/|~\/|\/)[\w./-]+$/.test(name);
  if (!isPath && !PROGRAMS.has(name)) return false;
  // Prose guards: sentence-like endings with more words, or a stopword as the first argument.
  const arg = words[i + (prog ? 1 : 2)];
  if (/[.!?]\s+[A-Z]/.test(s)) return false;
  if (arg && STOPWORDS.has(arg.toLowerCase())) return false;
  if (AMBIGUOUS.has(name)) {
    if (!arg) return name === "ls"; // "ls" alone is fine, "make" alone too ambiguous
    if (!ARGLIKE.test(arg)) return false;
    if (words.length > 3 && /^[a-z]+$/.test(arg) && words.slice(i + 2).every((w) => /^[a-z,]+$/.test(w))) return false; // "go to the store"
  }
  return true;
}

/** The lines inside agent replies, de-indented, with tool echoes and their output removed. */
export function replyLines(lines) {
  const out = [];
  let inReply = false;
  let inTool = false;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (BULLET.test(line)) {
      inTool = TOOL.test(line);
      inReply = !inTool;
      if (inReply) out.push(line.replace(BULLET, ""));
      continue;
    }
    if (END.test(line)) { inReply = false; inTool = false; continue; }
    if (!inReply && !inTool) continue;
    if (/^\s*⎿/.test(line)) { inTool = true; continue; }
    // Tool output is indented past the reply's 2 spaces; a blank or 2-space line ends it.
    if (inTool) {
      if (/^ {4,}\S/.test(line)) continue;
      inTool = false;
      if (!line.trim()) continue;
    }
    if (!inReply) continue;
    if (/^ {2}Ran \d+ (shell )?command/.test(line)) continue;
    out.push(line.startsWith("  ") ? line.slice(2) : line);
  }
  return out;
}

/** Commands in the given text lines, newest first, without duplicates, at most `max`. */
export function findCommands(lines, max = 30) {
  const body = replyLines(lines);
  const found = [];
  for (let i = 0; i < body.length; i++) {
    let line = body[i];
    if (/^\s*(\d+\.|[-*•])\s/.test(line)) continue; // list items are prose
    if (!looksLikeCommand(line)) continue;
    let cmd = stripPrompt(line.trim());
    // Explicit continuations: "foo \" then the next line.
    while (/\s\\$/.test(cmd) && i + 1 < body.length && body[i + 1].trim()) {
      i++;
      cmd = `${cmd}\n  ${body[i].trim()}`;
    }
    // Heredocs: "cat <<'EOF'" takes the lines up to the closing marker, as they are.
    const here = cmd.match(/<<-?\s*(['"]?)([A-Za-z_][\w-]*)\1/);
    if (here) {
      const marker = here[2];
      let j = i + 1;
      while (j < body.length && body[j].trim() !== marker) j++;
      if (j < body.length) { // only when the marker closes it on screen
        cmd = [cmd, ...body.slice(i + 1, j + 1).map((l) => l.replace(/\s+$/, ""))].join("\n");
        i = j;
      }
    }
    found.push(cmd);
  }
  const seen = new Set();
  const result = [];
  for (let i = found.length - 1; i >= 0 && result.length < max; i--) {
    if (seen.has(found[i])) continue;
    seen.add(found[i]);
    result.push(found[i]);
  }
  return result;
}
