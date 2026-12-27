#!/usr/bin/env python3
"""Opens real terminal apps, presses real keys, and checks that `bloodcast rec`, `rec --scrub` and `play` work in each.
Usage: scripts/test-terminals.py <path to bloodcast> <folder for pictures> [terminal...]     all when none is named
Linux needs xvfb, openbox, xdotool, imagemagick, dbus-x11 and the terminals. It shows nothing on your screen.
A Mac needs Xcode's tools and leave to press keys (see mac-keys.swift). Apps open on your screen: don't touch it meanwhile."""
import json, os, plistlib, re, shutil, signal, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

MAC = sys.platform == "darwin"
BIN, SHOTS = str(Path(sys.argv[1]).resolve()), Path(sys.argv[2]).resolve()
# Linux: the command that opens each one, and the one that says its version. `RUN` is the script below.
LINUX = {
    "kitty": (["kitty", "--config", "NONE", "RUN"], ["kitty", "--version"]),
    "ghostty": (["ghostty", "--gtk-single-instance=false", "--confirm-close-surface=false", "-e", "RUN"], ["ghostty", "--version"]),
    "alacritty": (["alacritty", "-e", "RUN"], ["alacritty", "--version"]),
    "wezterm": (["wezterm", "-n", "start", "--always-new-process", "--", "RUN"], ["wezterm", "--version"]),
    "gnome-terminal": (["dbus-run-session", "gnome-terminal", "--wait", "--", "RUN"], ["gnome-terminal", "--version"]),
    "konsole": (["dbus-run-session", "konsole", "-e", "RUN"], ["konsole", "--version"]),
    "xterm": (["xterm", "-e", "RUN"], ["xterm", "-version"]),
    "tmux": (["xterm", "-e", "tmux", "-L", "bloodcast", "-f", "/dev/null", "new-session", "RUN"], ["tmux", "-V"]),
    "screen": (["xterm", "-e", "screen", "-c", "/dev/null", "RUN"], ["screen", "--version"]),
}
# Mac: the app, its program, and what `open` gives it. `DIR` is the folder of the test.
# GitHub's Macs have no OpenGL, so WezTerm draws in another way, and Kitty can only be tested on a real one.
TERMINAL = "/System/Applications/Utilities/Terminal.app"
MACS = {
    "terminal": (TERMINAL, "Terminal", ["DIR/run.command"]),
    "iterm2": ("/Applications/iTerm.app", "iTerm2", []),
    "kitty": ("/Applications/kitty.app", "kitty", ["--args", "--config", "NONE", "DIR/run.command"]),
    "ghostty": ("/Applications/Ghostty.app", "ghostty", ["--args", "--config-default-files=false", "--confirm-close-surface=false", "--auto-update=off", "-e", "DIR/run.command"]),
    "alacritty": ("/Applications/Alacritty.app", "alacritty", ["--args", "-e", "DIR/run.command"]),
    "wezterm": ("/Applications/WezTerm.app", "wezterm-gui", ["--args", "-n", "--config", 'front_end="WebGpu"', "start", "--always-new-process", "--", "DIR/run.command"]),
    "vscode": ("/Applications/Visual Studio Code.app", "Code", ["--args", "--user-data-dir=DIR/user", "--extensions-dir=DIR/ext", "--skip-welcome", "--skip-release-notes", "--disable-telemetry", "DIR/work"]),
    "tmux": (TERMINAL, "Terminal", ["DIR/tmux.command"]),
    "screen": (TERMINAL, "Terminal", ["DIR/screen.command"]),
}
# Not real. In two parts, so that no scanner takes them for real ones here.
SHELL_KEY, BOX_KEY = "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8", "glpat-" + "x9Kd2Lq7Rt4Vw8Zb3NmP"
SCRIPT = f"""#!/bin/sh
cd "$(dirname "$0")"
export PS1='$ ' SHELL=/bin/sh
{BIN} rec r.cast
echo $? > recorded
{BIN} play m.cast
echo $? > played
IFS= read -r line
printf %s "$line" > line
{BIN} rec s.cast --scrub -I
echo $? > scrubbed
sleep 3
"""
# A program that asks for every key as a code and shows stars, as a coding agent or a password box can.
BOX = r"""import os, re, sys, termios, tty
old = termios.tcgetattr(0); tty.setraw(0); os.write(1, b"\x1b[>9uKey: "); got = b""
while not re.search(rb"\r|\x1b\[13(;[\d:]*)*u", got): got += os.read(0, 4096); os.write(1, b"*")
os.write(1, b"\x1b[<u\r\n"); termios.tcsetattr(0, termios.TCSANOW, old); open("got", "wb").write(got); print("box-done")
"""
# It turns on key codes, mouse and focus reports and the second screen, and asks the terminal who it is and what its colors are.
ASK = "\x1b[?1049h\x1b[>9u\x1b[?1000h\x1b[?1006h\x1b[?1004h\x1b[?2004h\x1b]11;?\x07\x1b]10;?\x07\x1b[>0q\x1b[>c\x1b[c"
PLAY = [[0.1, "o", ASK + "\x1b[32mplaying\x1b[0m →é😀 "], [2, "o", "more"], [0.1, "m", "here"], [0.1, "o", "end"]]


def folder(name):
    d = Path(tempfile.mkdtemp(prefix=f"bloodcast-{name}-")).resolve()
    (d / "m.cast").write_text("\n".join(map(json.dumps, [{"version": 3, "term": {"cols": 80, "rows": 24}}, *PLAY])) + "\n")
    (d / "box.py").write_text(BOX)
    for file, text in (("run.command", SCRIPT), ("tmux.command", f"#!/bin/sh\nexec {shutil.which('tmux')} -L bloodcast -f /dev/null new-session {d}/run.command\n"),
                       ("screen.command", f"#!/bin/sh\nexec {shutil.which('screen')} -c /dev/null {d}/run.command\n")):
        (d / file).write_text(text); (d / file).chmod(0o755)
    return d


def tape(file, code="o"):
    try: lines = file.read_text(encoding="utf-8").splitlines()[1:]
    except FileNotFoundError: return ""
    events = []
    for l in lines:
        try: events.append(json.loads(l))
        except json.JSONDecodeError: break  # still being written
    return "".join(e[2] for e in events if e[1] == code)


def leaked(text, key):
    """The longest piece of `key` in `text`, also when it is spelled as key codes."""
    text = re.sub(r"\x1b\[27;\d+;(\d+)~|\x1b\[(\d+)[:;\d]*u", lambda m: chr(c) if (c := int(m[1] or m[2])) < 57344 else "", text)  # shift alone is 57441
    text = re.sub(r"\x1b\[[\d;?]*[A-Za-z~]|\s", "", text).lower()
    return max((key[i:j] for i in range(len(key)) for j in range(i, len(key) + 1) if key[i:j].lower() in text), key=len)


def steps(ui, d, name):
    """What is tried in every terminal. `ui` presses the keys: `ctrl+c`, `space`, or a whole line."""
    def until(what, ok, secs=8):
        end = time.time() + secs
        while not ok():
            assert time.time() < end, f"{what}. {ui.log()}"
            time.sleep(0.05)
    r, s = d / "r.cast", d / "s.cast"
    ui.start(until)
    until("the recording did not start", lambda: "$ " in tape(r), 45)
    time.sleep(1.5)
    ui.line("echo ty''ped"); until("what was typed is not in the recording", lambda: "typed" in tape(r))
    # Pause while a program has asked for key codes.
    ui.line("printf '\\033[>1u'"); time.sleep(0.3); ui.key("ctrl+\\")
    ui.line("echo hid''den"); time.sleep(0.5); ui.key("ctrl+\\")
    ui.line("printf '\\033[<u'"); ui.line("echo af''ter"); until("it did not go on after the pause", lambda: "after" in tape(r))
    ui.picture(f"{name}-rec")
    ui.key("ctrl+d"); until("ctrl+d did not end the recording", (d / "recorded").exists)
    assert "hid" not in tape(r), "the pause was recorded"
    until("rec failed", lambda: (d / "recorded").read_text() == "0\n", 1)

    time.sleep(1); ui.key("space"); time.sleep(2.5)
    ui.picture(f"{name}-play")
    assert not (d / "played").exists(), "space did not pause"
    ui.key("ctrl+c"); until("ctrl+c did not stop it", (d / "played").exists, 3)
    # Now the terminal must be as it was: no codes, and no answers left over.
    time.sleep(0.5); ui.line("plain q] text"); until("the terminal does not take keys any more", lambda: (d / "line").exists() and (d / "line").read_text())
    assert (got := (d / "line").read_text()) == "plain q] text", f"afterwards, typing gave {got!r}"

    # Secrets, on the screen and in the keys.
    until("the second recording did not start", lambda: "$ " in tape(s)); time.sleep(0.5)
    ui.line(f"echo {SHELL_KEY}"); until("the first key is not in the recording", lambda: tape(s).count(SHELL_KEY) >= 1)
    ui.line(f"{sys.executable} box.py"); until("the box did not open", lambda: "Key: " in tape(s)); time.sleep(0.3)
    ui.line(BOX_KEY); until("the box did not close", lambda: "box-done" in tape(s))
    before = tape(s, "i")
    assert leaked(before, BOX_KEY) == BOX_KEY, f"the second key was not recorded: {before[-300:]!r}"
    time.sleep(0.3); ui.key("ctrl+d"); until("scrubbing failed", lambda: (d / "scrubbed").exists() and (d / "scrubbed").read_text() == "0\n")
    ui.picture(f"{name}-scrub")
    for key in (SHELL_KEY, BOX_KEY):
        for code in "oi":
            piece = leaked(tape(s, code), key)
            assert len(piece) < 6, f"--scrub left {piece!r} in the {'keys' if code == 'i' else 'output'}"
        assert key not in s.read_text(encoding="utf-8")
    assert "[REDACTED]" in tape(s) and tape(s, "i").count("REDACTED") == 2, f"nothing was hidden: {tape(s, 'i')!r}"
    head = json.loads(r.read_text().splitlines()[0])["term"]
    sent = "codes" if b"\x1b[" in (d / "got").read_bytes() else "text"
    return f"ok    TERM={head.get('type')} {head['cols']}x{head['rows']}, sends keys as {sent}"


class Linux:
    """A terminal on a screen of its own that nobody sees."""
    def __init__(self, name, d, display):
        self.name, self.d, self.display, self.apps = name, d, display, []
        (d / "run").mkdir(mode=0o700)
        self.env = {**os.environ, "DISPLAY": f":{display}", "HOME": str(d), "XDG_RUNTIME_DIR": str(d / "run"), "LIBGL_ALWAYS_SOFTWARE": "1", "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8"}
        for k in ("WAYLAND_DISPLAY", "TMUX", "STY", "BLOODCAST_REC"): self.env.pop(k, None)
        self.out = open(d / "log", "w")
    def open(self, *a): self.apps.append(subprocess.Popen(a, env=self.env, stdout=self.out, stderr=self.out, stdin=subprocess.DEVNULL))
    def do(self, *a): subprocess.run(a, env=self.env, stdout=self.out, stderr=self.out, timeout=20)
    def start(self, until):
        self.open("Xvfb", f":{self.display}", "-screen", "0", "1000x700x24", "+extension", "GLX")
        until("no display", lambda: Path(f"/tmp/.X11-unix/X{self.display}").exists())
        self.open("openbox"); time.sleep(0.5)
        self.open(*[str(self.d / "run.command") if a == "RUN" else a for a in LINUX[self.name][0]])
    def key(self, k): self.do("xdotool", "key", "--clearmodifiers", k.replace("\\", "backslash")); time.sleep(0.2)
    def line(self, s): self.do("xdotool", "type", "--delay", "15", s); self.key("Return")
    def picture(self, name): self.do("import", "-window", "root", str(SHOTS / f"{name}.png"))
    def log(self): return (self.d / "log").read_text()[-600:]
    def close(self):
        if self.name == "tmux": self.do("tmux", "-L", "bloodcast", "kill-server")
        for p in reversed(self.apps):
            p.terminate()
            try: p.wait(3)
            except subprocess.TimeoutExpired: p.kill()


class Mac:
    """An app on the screen of this Mac. Keys go to that app only."""
    keys = None
    def __init__(self, name, d, _):
        self.name, self.d, self.pid = name, d, None
        self.app, self.exe, self.args = MACS[name]
        if name == "vscode":
            for f, v in (("user/User/settings.json", {"security.workspace.trust.enabled": False, "task.allowAutomaticTasks": "on", "workbench.startupEditor": "none", "telemetry.telemetryLevel": "off", "update.mode": "none", "chat.disableAIFeatures": True}),
                         ("work/.vscode/tasks.json", {"version": "2.0.0", "tasks": [{"label": "t", "type": "shell", "command": f"{d}/run.command", "runOptions": {"runOn": "folderOpen"}, "presentation": {"focus": True, "reveal": "always"}}]})):
                (d / f).parent.mkdir(parents=True); (d / f).write_text(json.dumps(v))
    def pids(self):
        out = subprocess.run(["ps", "-axo", "pid=,comm="], capture_output=True, text=True).stdout
        return {int(l.split(None, 1)[0]) for l in out.splitlines() if l.split(None, 1)[1:] == [f"{self.app}/Contents/MacOS/{self.exe}"]}
    def press(self, *actions):
        out = self.d / "keys"; out.unlink(missing_ok=True)
        subprocess.run([Mac.keys, out, str(self.pid), *actions], timeout=30)
        assert (r := out.read_text() if out.exists() else "no answer") == "ok", f"mac-keys: {r}"
    def fronts(self, pid):
        self.pid = pid
        try: self.press("front")
        except AssertionError as e: self.why = str(e); return False
        return True
    def start(self, until):
        assert not self.pids(), "it is already open, and may hold your work. Quit it first"
        subprocess.run(["open", "-n", "-a", self.app, *[a.replace("DIR", str(self.d)) for a in self.args]], check=True, stdin=subprocess.DEVNULL)
        until("the app did not start", self.pids, 20)
        time.sleep(3)
        # Some start more than one process. The one with the windows is the one that can come to the front.
        until("none of its processes is an app", lambda: any(self.fronts(p) for p in self.pids()), 15)
        # iTerm2 always opens a window of its own, so start there.
        if self.name == "iterm2": time.sleep(2); self.line(f" exec sh {self.d}/run.command")
    def key(self, k): self.press("key:space" if k == "space" else "ctrl:" + k[-1]); time.sleep(0.2)
    def line(self, s): self.press("type:" + s, "key:return"); time.sleep(0.2)
    def picture(self, name): subprocess.run(["screencapture", "-x", str(SHOTS / f"{name}.png")], capture_output=True)
    def log(self): return getattr(self, "why", "")
    def close(self):
        if self.name == "tmux": subprocess.run(["tmux", "-L", "bloodcast", "kill-server"], capture_output=True)
        if not self.pid: return
        try: self.press("quit")
        except Exception: pass
        end = time.time() + 3
        while self.pids() and time.time() < end: time.sleep(0.1)
        for sig in (signal.SIGTERM, signal.SIGKILL):
            for p in self.pids(): os.kill(p, sig)
            if self.pids(): time.sleep(1.5)


def test(name, number):
    d = folder(name); ui = (Mac if MAC else Linux)(name, d, number)
    try: return steps(ui, d, name)
    except Exception as e:
        ui.picture(f"{name}-FAIL")
        return f"FAIL  {type(e).__name__}: {e} | {tape(d / 'r.cast')[-200:]!r}"
    finally: ui.close()


def version(name):
    if MAC and name not in ("tmux", "screen"): return plistlib.loads(Path(MACS[name][0], "Contents/Info.plist").read_bytes())["CFBundleShortVersionString"]
    r = subprocess.run(LINUX[name][1], capture_output=True, text=True, env={**os.environ, "LC_ALL": "C.UTF-8", "QT_QPA_PLATFORM": "offscreen"})
    return m[0] if (m := re.search(r"\d[\w.+-]*", r.stdout + r.stderr)) else "?"


SHOTS.mkdir(parents=True, exist_ok=True)
names = sys.argv[3:] or list(MACS if MAC else LINUX)
missing = [n for n in names if not (shutil.which(n) if not MAC or n in ("tmux", "screen") else Path(MACS[n][0]).exists())]
if MAC:
    Mac.keys = str(Path(tempfile.mkdtemp()) / "mac-keys")
    subprocess.run(["swiftc", "-O", "-o", Mac.keys, Path(__file__).resolve().parent / "mac-keys.swift"], check=True)
elif not (x := Path("/tmp/.X11-unix")).exists(): x.mkdir(); x.chmod(0o1777)  # or displays that start together collide
there, bad = [n for n in names if n not in missing], bool(missing)
# On a Mac the apps share one screen, so they take turns.
with ThreadPoolExecutor(1 if MAC else 3) as pool:
    for name, result in zip(there, pool.map(test, there, range(90, 120))):
        print(f"{name:15} {version(name):25} {result}", flush=True)
        bad |= not result.startswith("ok")
for name in missing: print(f"{name:15} {'':25} FAIL  not installed")
sys.exit(bad)
