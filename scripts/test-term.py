#!/usr/bin/env python3
"""Drives `bloodcast rec`, `play` and `cat` in a real terminal. Usage: scripts/test-term.py [path to bloodcast] [path to asciinema]"""
import fcntl, json, os, pty, re, select, signal, struct, subprocess, sys, tempfile, termios, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BIN = str(Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "npm/bin" / f"bloodcast-{sys.platform}-{ {'x86_64': 'x64', 'aarch64': 'arm64'}.get(os.uname().machine, os.uname().machine) }").resolve())
ASCIINEMA = str(Path(sys.argv[2]).resolve()) if len(sys.argv) > 2 else None
DIR = Path(tempfile.mkdtemp(prefix="bloodcast-term-"))
ENV = {**os.environ, "SHELL": "/bin/sh", "PS1": "$ ", "TERM": "xterm-256color"}
ENV.pop("BLOODCAST_REC", None)


class Term:
    """A terminal with a program in it. A shell around the program outlives it and notes the terminal's settings before and after."""
    def __init__(self, *args, cols=80, rows=24):
        self.master, self.slave = pty.openpty()
        self.size(cols, rows)
        self.notes = tempfile.mkdtemp(dir=DIR)
        around = 'trap : HUP TERM; stty -g > "$0/before"; "$@"; s=$?; stty -g > "$0/after"; exit $s'
        def own():
            os.setsid(); fcntl.ioctl(0, termios.TIOCSCTTY, 0)
        self.p = subprocess.Popen(["/bin/sh", "-c", around, self.notes, BIN, *args], stdin=self.slave, stdout=self.slave, stderr=self.slave, env=ENV, cwd=DIR, preexec_fn=own)
        self.out = b""
    def size(self, cols, rows): fcntl.ioctl(self.master, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    def read(self, secs):
        end = time.time() + secs
        while (left := end - time.time()) > 0:
            if select.select([self.master], [], [], left)[0]: self.out += os.read(self.master, 65536)
    def until(self, text, secs=8, start=0):
        end = time.time() + secs
        while text.encode() not in self.out[start:]:
            assert time.time() < end, f"never saw {text!r} in {self.out[-300:]!r}"
            self.read(0.02)
    def type(self, s): os.write(self.master, s.encode())
    def wait(self, secs=8):
        end = time.time() + secs
        while self.p.poll() is None:
            assert time.time() < end, f"still running: {self.out[-300:]!r}"
            self.read(0.02)
        self.read(0.1)
        return self.p.returncode
    def kill(self, sig): os.kill(int(subprocess.check_output(["pgrep", "-P", str(self.p.pid)])), sig)
    def restored(self):
        # macOS itself sets PENDIN (0x20000000) after raw mode, until the next read.
        note = lambda n: re.sub(r"lflag=(\w+)", lambda m: f"lflag={int(m[1], 16) & ~0x20000000:x}", Path(self.notes, n).read_text())
        return note("after") == note("before") != ""


def run(*args, **kw): return subprocess.run([BIN, *args], capture_output=True, env=ENV, cwd=DIR, stdin=subprocess.DEVNULL, timeout=30, **kw)
def load(name):
    head, *lines = (DIR / name).read_text(encoding="utf-8").splitlines()
    return json.loads(head), [json.loads(x) for x in lines]
def text(events, code="o"): return "".join(e[2] for e in events if e[1] == code)


def shell_session():
    t = Term("rec", "shell.cast", "-t", "My shell")
    t.until("$ "); t.type("echo one-$((1+1))\r"); t.until("one-2"); t.size(100, 30); t.read(0.6)
    t.type("stty size\r"); t.until("30 100"); t.type("\x04")
    assert t.wait() == 0 and t.restored()
    h, ev = load("shell.cast")
    assert h["version"] == 3 and h["term"] == {"cols": 80, "rows": 24, "type": "xterm-256color"}, h
    assert h["title"] == "My shell" and h["env"] == {"SHELL": "/bin/sh"} and abs(h["timestamp"] - time.time()) < 60
    assert "one-2" in text(ev) and [e[2] for e in ev if e[1] == "r"] == ["100x30"] and ev[-1][1:] == ["x", "0"]
    assert not [e for e in ev if e[1] == "i"]

def pause():
    t = Term("rec", "pause.cast")
    t.until("$ "); t.type("echo before\r"); t.until("before\r\n"); t.read(0.3)
    t.type("\x1c"); t.until("paused"); t.type("echo hid''den\r"); t.until("hidden"); t.read(1.5)
    t.type("\x1c"); t.read(0.2); t.type("echo after\r"); t.until("after\r\n"); t.type("exit\r")
    assert t.wait() == 0
    _, ev = load("pause.cast")
    assert "before" in text(ev) and "after" in text(ev) and "hid" not in text(ev)
    assert max(e[0] for e in ev) < 1.2, "the pause was recorded"

def password():
    t = Term("rec", "pw.cast", "-I", "-c", "printf 'Password: '; stty -echo; read -r p; stty echo; echo; read -r q; echo got $q")
    t.until("Password: "); t.read(0.3); t.type("hunter2\r"); t.read(0.4); t.type("visible\r"); t.until("got visible")
    assert t.wait() == 0
    _, ev = load("pw.cast")
    assert "hunter2" not in (DIR / "pw.cast").read_text() and "visible" in text(ev, "i")

def exit_status():
    assert run("rec", "a.cast", "--return", "-c", "exit 7").returncode == 7
    assert run("rec", "b.cast", "-c", "exit 7").returncode == 0
    assert run("rec", "c.cast", "--return", "-c", "kill -9 $$").returncode == 137
    assert load("a.cast")[1][-1][1:] == ["x", "7"]

def files():
    assert run("rec", "f.cast", "-c", "echo first").returncode == 0
    before = (DIR / "f.cast").read_bytes()
    r = run("rec", "f.cast", "-c", "echo no")
    assert r.returncode == 1 and b"already exists" in r.stderr and (DIR / "f.cast").read_bytes() == before
    assert run("rec", "-a", "f.cast", "-c", "echo second").returncode == 0
    assert (DIR / "f.cast").read_bytes().startswith(before)
    _, ev = load("f.cast"); assert "first" in text(ev) and "second" in text(ev)
    assert run("rec", "--overwrite", "f.cast", "-c", "echo third").returncode == 0
    assert "first" not in text(load("f.cast")[1])
    assert run("rec", "g.cast", "-f", "v2", "-c", "sleep 0.3; echo one").returncode == 0
    assert run("rec", "-a", "g.cast", "-c", "echo two").returncode == 0
    h, ev = load("g.cast"); times = [e[0] for e in ev]
    assert h["version"] == 2 and times == sorted(times) and times[-1] >= 0.3
    r = run("rec", "no/such/folder.cast", "-c", "true"); assert r.returncode == 1 and b"cannot write" in r.stderr
    assert run("rec").returncode == 2 and run("rec", "x.cast", "--window-size", "80").returncode == 2

def output():
    assert run("rec", "u.cast", "--window-size", "x40", "-c", "stty size; i=0; while [ $i -lt 3000 ]; do printf '→é😀'; i=$((i+1)); done").returncode == 0
    h, ev = load("u.cast")
    assert h["term"]["cols"] == 80 and h["term"]["rows"] == 40 and "40 80" in text(ev)
    assert text(ev).count("→é😀") == 3000 and "\ufffd" not in text(ev)
    r = run("rec", "big.cast", "-c", "seq 1 200000"); assert r.returncode == 0
    assert text(load("big.cast")[1]).split() == [str(i) for i in range(1, 200001)]
    # A program left running in the background must not keep the recording open.
    t = time.time(); assert run("rec", "bg.cast", "-c", "(trap '' HUP; sleep 6) & echo done").returncode == 0
    assert time.time() - t < 4 and "done" in text(load("bg.cast")[1])

def scrub():
    key = "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"
    r = run("rec", "s.cast", "--scrub", "--redact", "acme-corp", "-c", f"echo {key}; echo acme-corp; sleep 1.7; echo end")
    body = (DIR / "s.cast").read_text(); _, ev = load("s.cast")
    assert r.returncode == 0 and key not in body and "acme-corp" not in body and "REDACTED" in text(ev), body
    assert sum(e[0] for e in ev) > 1.6, "scrubbing changed the timing"

def crash():
    for sig, name in ((signal.SIGTERM, "t.cast"), (signal.SIGHUP, "h.cast"), (signal.SIGKILL, "k.cast")):
        t = Term("rec", name); t.until("$ "); t.type("echo sa''ved\r"); t.until("saved"); t.read(0.2)
        t.kill(sig); t.wait()
        assert "saved" in text(load(name)[1]), name
        if sig != signal.SIGKILL: assert t.restored(), f"{name}: the terminal was left in raw mode"

def no_size():
    # Serial consoles and some containers report a size of 0x0. The keyboard must still work.
    t = Term("rec", "zero.cast", cols=0, rows=0); t.until("$ "); t.type("echo ty''ped\r"); t.until("typed"); t.type("exit\r")
    assert t.wait() == 0 and t.restored()
    h, ev = load("zero.cast"); assert h["term"]["cols"] == 80 and h["term"]["rows"] == 24 and "typed" in text(ev)

def nested():
    t = Term("rec", "outer.cast"); t.until("$ "); t.type(f"{BIN} rec inner.cast\r"); t.until("already being recorded"); t.type("exit\r")
    assert t.wait() == 0 and not (DIR / "inner.cast").exists()

def playing():
    (DIR / "p.cast").write_text('{"version":3,"term":{"cols":80,"rows":24}}\n[0.1,"o","one "]\n[1,"o","two "]\n[0.2,"m","here"]\n[30,"o","\\u001b[?1049hthree"]\n')
    assert run("cat", "p.cast").stdout == b"one two \x1b[?1049hthree"
    s = time.time(); r = run("play", "p.cast", "-s", "2", "-i", "0.4"); took = time.time() - s
    assert r.returncode == 0 and b"three" in r.stdout and 0.4 < took < 1.2, took
    t = Term("play", "p.cast"); t.until("one"); t.type(" "); t.read(1.6); assert b"two" not in t.out, "space did not pause"
    t.type("."); t.until("two", 1); t.type(" "); t.read(0.4); t.type("q")
    assert t.wait(2) == 0 and t.restored() and b"three" not in t.out
    t = Term("play", "p.cast", "-m", "-i", "0.1"); t.until("two"); t.read(0.8); assert b"three" not in t.out, "did not pause at the marker"
    t.type(" "); t.until("three", 2); assert t.wait() == 0 and t.out.rstrip().endswith(b"\x1b>") and b"\x1b[?1049l" in t.out
    t = Term("play", "p.cast"); t.until("one"); t.type("]"); t.until("two", 0.6); t.type("\x03"); assert t.wait(2) == 0 and t.restored()

def modern():
    # Kitty, Ghostty and others send keys as codes once a program asks for it, and answer questions about themselves.
    ask = "\\u001b[>9u\\u001b[?1004h\\u001b[?2031h\\u001b]11;?\\u0007\\u001b[>0q\\u001b[c"
    (DIR / "m.cast").write_text('{"version":3,"term":{"cols":80,"rows":24}}\n[0.1,"o","one' + ask + '"]\n[1.5,"o","two"]\n[0.1,"m","x"]\n[60,"o","three"]\n')
    replies = "\x1b]11;rgb:1e1e/1e1e/2e2e\x1b\\\x1bP>|kitty(0.38.1)\x1b\\\x1b[?62;c\x1b[I"
    for ctrl_c in ("\x03", "\x1b[99;5u", "\x1b[99;5:1u", "\x1b[27;5;99~", "\x1b[113u"):
        t = Term("play", "m.cast"); t.until("one")
        for part in (replies[:9], replies[9:40], replies[40:]): t.type(part); t.read(0.05)
        t.read(0.5); assert b"two" not in t.out, "an answer from the terminal was taken for a key"
        t.type("\x1b[32u"); t.read(1.6); assert b"two" not in t.out, "space did not pause"
        t.type("\x1b[32;1:3u\x1b[A\x1b[<0;10;10M"); t.read(0.2)
        t.type(ctrl_c); assert t.wait(2) == 0 and t.restored() and b"three" not in t.out
        end = t.out[t.out.rindex(b"c") + 1:]
        for off in (b"\x1b[=0u", b"\x1b[>4;0m", b"\x1b[?1004l", b"\x1b[?2031l"): assert off in end, f"{off} was not sent"
    t = Term("rec", "mp.cast"); t.until("$ "); t.type("\x1b[92;5u"); t.until("paused"); t.type("echo hid''den\r"); t.until("hidden")
    t.type("\x1b[92;5u"); t.read(0.2); t.type("echo after\r"); t.until("after\r\n"); t.type("exit\r")
    assert t.wait() == 0 and "hid" not in (DIR / "mp.cast").read_text() and "after" in text(load("mp.cast")[1])

def stock():
    if not ASCIINEMA: return "skipped, no asciinema given"
    assert run("rec", "st.cast", "-c", "printf '\\033[31mred\\033[0m\\n'").returncode == 0
    r = subprocess.run([ASCIINEMA, "cat", "st.cast", "st.cast"], cwd=DIR, capture_output=True, env=ENV)
    assert r.returncode == 0 and b"red" in r.stdout, r.stderr


TESTS = [shell_session, pause, password, exit_status, files, output, scrub, crash, no_size, nested, playing, modern, stock]
def attempt(f):
    try: return f.__name__, "ok" + (f": {note}" if (note := f()) else "")
    except Exception as e: return f.__name__, f"FAIL {type(e).__name__} line {e.__traceback__.tb_next.tb_lineno}: {e}"
with ThreadPoolExecutor(4) as pool: results = list(pool.map(attempt, TESTS))
for name, result in results: print(f"{name:14} {result}")
sys.exit(any(r.startswith("FAIL") for _, r in results))
