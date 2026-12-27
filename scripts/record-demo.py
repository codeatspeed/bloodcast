#!/usr/bin/env python3
"""Records the demos of the website and README with `bloodcast rec`. Everything that they print is real.
  demo     a small project whose test fails, and the fix. The key in it is invented
  release  the checks and the build of Bloodcast itself, about two minutes, with its waits
  start    installs the npm package and uses it. npm gets it from this folder, through a registry on this computer
  build    a small Rust project gets its dependencies, compiles, and fails a test. Its keys are invented
  agent    Claude Code fixes the same bug. It uses your own account, and sends it only the invented project
Usage: scripts/record-demo.py <out folder> [demo|release|start|build|agent] [path to bloodcast]"""
import base64, hashlib, http.server, threading
import fcntl, json, os, re, pty, random, select, struct, subprocess, sys, tempfile, termios, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(sys.argv[1]).resolve()
WHAT = sys.argv[2] if len(sys.argv) > 2 else "demo"
BIN = str(Path(sys.argv[3] if len(sys.argv) > 3 else ROOT / "npm/bin/bloodcast").resolve())
random.seed(7)

work = Path(tempfile.mkdtemp(prefix="demo-", dir="/tmp")) / "shop"
work.mkdir()
(work / "cart.js").write_text("""export const total = (items) =>
  items.reduce((sum, i) => sum + i.price, 0)

export const ship = (sum) => (sum > 50 ? 0 : 4.99)
""")
(work / "cart.test.js").write_text("""import test from 'node:test'
import assert from 'node:assert/strict'
import { total, ship } from './cart.js'

test('an empty cart costs nothing', () => assert.equal(total([]), 0))
test('shipping is free over 50', () => assert.equal(ship(60), 0))
test('two of the same cost twice as much', () =>
  assert.equal(total([{ price: 12, qty: 2 }]), 24))
""")
(work / "package.json").write_text('{ "type": "module", "scripts": { "test": "node --test --test-reporter=./report.mjs" } }\n')
(work / "report.mjs").write_text("""const paint = (n, s) => `\\x1b[${n}m${s}\\x1b[0m`
export default async function* (events) {
  let ok = 0, bad = 0
  for await (const { type, data } of events) {
    const ms = paint(90, `${data.details?.duration_ms.toFixed(1)} ms`)
    if (type === 'test:pass') { ok++; yield `  ${paint(32, 'pass')}  ${data.name}  ${ms}\\n` }
    if (type === 'test:fail') { bad++; const e = data.details.error.cause; yield `  ${paint(31, 'FAILED')}  ${data.name}\\n          got ${paint(31, e.actual)}, expected ${paint(32, e.expected)}\\n` }
  }
  yield `\\n  ${bad ? paint('1;31', `${bad} failed`) + ', ' : ''}${paint('1;32', `${ok} passed`)}\\n\\n`
}
""")
(work / ".rc").write_text("PS1='\\[\\e[31m\\]❯\\[\\e[0m\\] '\n")

def session(name, title, folder, rows, cols, steps, preset="ci", extra={}):
    """Types each command into a real shell, waits for the next prompt and then a moment to read."""
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    env = {k: os.environ[k] for k in ("PATH", "HOME")} | {"TERM": "xterm-256color", "SHELL": "bash", "LANG": "en_US.UTF-8", "BASH_SILENCE_DEPRECATION_WARNING": "1"} | extra
    def own(): os.setsid(); fcntl.ioctl(0, termios.TIOCSCTTY, 0)
    raw = OUT / f"{name}-raw.cast"
    OUT.mkdir(parents=True, exist_ok=True)
    p = subprocess.Popen([BIN, "rec", str(raw), "--overwrite", "-q", "-t", title, "--capture-env", "", "-c", f"exec bash --noprofile --rcfile {work / '.rc'} -i"], stdin=slave, stdout=slave, stderr=slave, cwd=folder, env=env, preexec_fn=own)
    def watch(secs, until=None, quiet=None):
        """Until `until` is printed, or nothing has been for `quiet` seconds."""
        end, seen, last = time.time() + secs, b"", time.time()
        while (left := end - time.time()) > 0:
            if select.select([master], [], [], min(left, 0.2) if quiet else left)[0]: seen += os.read(master, 65536); last = time.time()
            if until and until in seen: return
            if quiet and time.time() - last > quiet: return
    watch(1.0)
    for line, rest in steps:
        for c in line:
            os.write(master, c.encode()); watch(random.uniform(0.025, 0.075) + (0.05 if c == " " else 0))
        watch(0.35); os.write(master, b"\r")
        if line.startswith("claude"):
            # It has no prompt to wait for: it's done when its spinner stops.
            watch(5); watch(240, quiet=5); os.write(master, b"\x03"); watch(0.4); os.write(master, b"\x03")
        watch(400, "❯".encode()); watch(rest)
    os.write(master, b"\x04"); watch(0.5); p.wait(5)
    # Name the shell, not the folder that this ran in.
    head, rest = raw.read_text().split("\n", 1)
    head = json.loads(head); head["command"] = "bash"
    # Claude Code says which plan you have.
    rest = re.sub(r"· Claude (?:Pro|Max|Team|Enterprise|API)\b", lambda m: " " * len(m[0]), rest)
    rest = re.sub(r"(--resume )[0-9a-f-]{36}", r"\g<1>00000000-0000-0000-0000-000000000000", rest)
    raw.write_text(json.dumps(head) + "\n" + rest)
    who = [str(Path.home()), Path.home().name] + [subprocess.run(["git", "config", k], capture_output=True, text=True).stdout.strip() for k in ("user.name", "user.email")]
    for w in who:
        if w and w.lower() in raw.read_text().lower(): sys.exit(f"{raw} says who you are. Look at it, and don't share it")
    print(subprocess.run([BIN, "patch", str(raw), "--preset", preset, "--scrub", "-o", str(OUT / f"{name}.cast")], capture_output=True, text=True, check=True).stderr.strip())

if WHAT == "demo":
    session("demo", "Fix the cart total", work, 18, 72, [
        ("export GITHUB_TOKEN=ghp_" + "R4kT9vXq2LmZ7wBs" + "Y8nHd3FjPc6UaE1gKo5i", 0.7),
        ("npm test -s", 1.7), ("cat cart.js", 1.6), ("sed -i '' 's/i.price/i.price * i.qty/' cart.js", 0.6), ("npm test -s", 2.0)])
elif WHAT == "start":
    # What `npm install -g bloodcast` does once it's published, from the package as it is now.
    tgz = Path(subprocess.run(["npm", "pack", str(ROOT / "npm"), "--pack-destination", str(work.parent), "--silent"], capture_output=True, text=True, check=True).stdout.strip().splitlines()[-1]).name
    data, meta = (work.parent / tgz).read_bytes(), json.loads((ROOT / "npm/package.json").read_text())
    class Registry(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            v = meta["version"]
            dist = {"tarball": f"http://127.0.0.1:{self.server.server_port}/{tgz}", "integrity": "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()}
            body = data if self.path.endswith(".tgz") else json.dumps({"name": meta["name"], "dist-tags": {"latest": v}, "versions": {v: meta | {"dist": dist}}}).encode()
            self.send_response(200); self.send_header("content-length", str(len(body))); self.end_headers(); self.wfile.write(body)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Registry)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    own = work.parent / "npm"
    # npm itself, not the wrapper of a version manager, which prints lines of its own.
    npm = Path(subprocess.run(["node", "-p", "process.execPath"], capture_output=True, text=True, check=True).stdout.strip()).parent.parent / "lib/node_modules/npm/bin/npm-cli.js"
    (work / ".rc").write_text((work / ".rc").read_text() + "unset ASCIINEMA_REC ASCIINEMA_SESSION BLOODCAST_REC\n" + f"npm() {{ node '{npm}' \"$@\"; }}\n")
    session("start", "Your first recording", work, 22, 84, [
        ("npm install -g bloodcast", 1.2), ("bloodcast rec test.cast --scrub -c 'npm test -s'", 1.5), ("bloodcast search test.cast FAILED", 1.6),
        ("bloodcast patch test.cast --preset ci -o short.cast", 1.4), ("bloodcast bundle short.cast -o short.html", 1.8)], "tutorial",
        {"npm_config_registry": f"http://127.0.0.1:{server.server_port}/", "npm_config_prefix": str(own), "npm_config_cache": str(work.parent / "cache"),
         "npm_config_update_notifier": "false", "npm_config_fund": "false", "npm_config_audit": "false", "PATH": f"{own / 'bin'}:{os.environ['PATH']}"})
elif WHAT == "build":
    (work / "src").mkdir()
    (work / "Cargo.toml").write_text("""[package]
name = "shop"
version = "0.1.0"
edition = "2021"

[dependencies]
regex = "1"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
""")
    (work / "src/lib.rs").write_text("""use serde::Deserialize;

#[derive(Deserialize)]
pub struct Order { pub items: Vec<u32> }

pub fn parse(json: &str) -> Order { serde_json::from_str(json).unwrap() }

pub fn is_sku(s: &str) -> bool { regex::Regex::new("^[A-Z]{3}-[0-9]{4}$").unwrap().is_match(s) }

pub fn last(order: &Order) -> u32 { order.items[order.items.len()] }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_an_order() { assert_eq!(parse(r#"{"items":[3,5]}"#).items.len(), 2); }

    #[test]
    fn knows_a_sku() { assert!(is_sku("CUP-0042")); }

    #[test]
    fn finds_the_last_item() { assert_eq!(last(&parse(r#"{"items":[3,5]}"#)), 5); }
}
""")
    (work / ".env").write_text("DATABASE_URL=postgres://shop:" + "v7Kq-tulip-29" + "@db.internal/shop\nSHOP_API_KEY=" + "shop_4fT9wLx2Rk8Bn5Qe7Zc1" + "\n")
    session("build", "A build that fails", work, 24, 86, [
        ("export AWS_ACCESS_KEY_ID=" + "AKIAIOSFODNN7" + "EXAMPLE", 0.6), ("cat .env", 0.8), ("cargo test", 2.2)], "ci",
        # A cargo folder of its own and one core, so that it downloads and waits as a small build server does.
        {"CARGO_HOME": str(work.parent / "cargo"), "CARGO_BUILD_JOBS": "1"})
elif WHAT == "agent":
    (work / ".env").write_text("DATABASE_URL=postgres://shop:" + "v7Kq-tulip-29" + "@db.internal/shop\nSHOP_API_KEY=" + "shop_4fT9wLx2Rk8Bn5Qe7Zc1" + "\n")
    # Your own settings, plugins and servers stay out. It may edit files here and run the tests.
    (work / ".rc").write_text((work / ".rc").read_text() + """claude() { command claude "$@" --setting-sources project --strict-mcp-config --permission-mode acceptEdits --allowedTools "Bash(npm test:*)"; }\n""")
    session("agent", "Claude Code fixes the cart", work, 30, 92, [
        ("cat .env", 0.9), ("claude 'the cart total ignores qty. fix it and run the tests'", 0.8), ("npm test -s", 1.8)], "agent",
        {k: os.environ[k] for k in ("USER", "LOGNAME") if k in os.environ} | {"IS_DEMO": "1"})
else:
    session("release", "Building bloodcast", ROOT, 24, 84, [
        ("blood check --all-errors", 0.8), ("blood test", 1.0), ("npm/build.sh", 1.5),
        ("node --test --test-reporter=spec npm/test.mjs", 1.5), ("npm pack ./npm --dry-run", 1.5)])
