#!/usr/bin/env python3
"""Writes core/secret_rules.blood from the rules of Betterleaks (MIT), the successor of Gitleaks.
A rule is reduced to how its key starts, which characters follow and how many: a recording needs no
more, because hiding too much costs little there. Rules without a start of their own give the names
of their services instead.
Usage: scripts/secret-rules.py [betterleaks.toml]   without a file, it downloads the pinned version"""
import re, sys, tomllib, urllib.request, warnings
from pathlib import Path

warnings.filterwarnings("ignore")
from re import _constants as C, _parser as P

PIN = "ad6fbf3065fe824a2bf626480bb28a1cffc3161e"
URL = f"https://raw.githubusercontent.com/betterleaks/betterleaks/{PIN}/config/betterleaks.toml"
OUT = Path(__file__).resolve().parent.parent / "core/secret_rules.blood"
WORD = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
# Starts that ordinary text has too. core/scrub.blood looks for JWTs and private keys itself.
COMMON = {"eyJ", "ey", "http", "https", "api_", "key-", "-----BEGIN", "secret_", "test_", "live_", "prod_"}
# Services whose names are ordinary words in a terminal.
WORDS = {"access", "account", "api", "app", "auth", "aws", "azure", "beamer", "client", "cloud", "code", "conn", "default", "dev", "email",
         "file", "generic", "git", "github", "gitlab", "google", "host", "id", "key", "linear", "local", "looker", "node", "npm", "org",
         "checkout", "crates", "cursor", "docker", "hunter", "instantly", "monday", "paradigm", "stability", "upstage", "sharedaccesskey",
         "password", "prod", "project", "render", "secret", "server", "service", "sha", "sonar", "test", "token", "travis", "url", "user"}


# Starts without a separator that still mark a key.
BARE = {"ops_eyJ", "sntrys_eyJpYXQiO", "sha256~", "dapi", "wrka", "cnvca", "xoxe", "xoxp", "HRKU-AA", "WPL_AP", "tskey-k", "tskey-api-k", "tskey-auth-k", "tskey-client-k", "tskey-webhook-k", "sl.u.A"}

# Rules whose regular expression starts with something that varies, and two that only go by the service's
# name there: (start, fewest characters, kind).
BY_HAND = {"ya29.": (30, 1, "google-oauth-access-token"), "NRAK-": (20, 0, "new-relic-user-api-key"), "xapp-": (30, 0, "slack-app-token"), "hooks.slack.com/": (30, 2, "slack-webhook-url"), "webhookb2/": (30, 0, "microsoft-teams-webhook"),
           "discord.com/api/webhooks/": (40, 2, "discord-webhook-url"), "discordapp.com/api/webhooks/": (40, 2, "discord-webhook-url")}


def marks_a_key(pre, rid):
    if pre in BARE: return True
    if pre in COMMON or not re.match(r"[A-Za-z0-9$]", pre) or re.search(r"[\s\"'<>=]|://|:$", pre.replace("AstraCS:", "")): return False
    plain = lambda x: re.sub(r"[^a-z0-9]", "", x.lower())
    if plain(pre) == plain(pre).strip("0123456789") and pre[-1].isalnum() and plain(pre) in plain(rid): return False
    if pre[-1] in "-_.+/": return len(pre) >= 3
    # Letters in both cases or with digits: AKIA, AIza, Iv23. A lower-case word is a name.
    return len(pre) >= 4 and pre != pre.lower() and "_" not in pre


def python_regex(rx):
    """Go's syntax to Python's. Case is handled by accepting both."""
    rx = re.sub(r"\(\?[xi]+\)", "", rx)
    rx = rx.replace("[[:alnum:]]", "[a-zA-Z0-9]").replace("[:alnum:]", "a-zA-Z0-9").replace(r"\z", r"\Z")
    return re.sub(r"\(\?[-xism]+:", "(?:", re.sub(r"\(\?[msU]+\)", "", rx))


def chars_of(items):
    out = set()
    for op, v in items:
        if op is C.LITERAL: out.add(chr(v))
        elif op is C.RANGE: out |= {chr(c) for c in range(v[0], min(v[1], 126) + 1)}
        elif op is C.CATEGORY and v is C.CATEGORY_WORD: out |= WORD | {"_"}
        elif op is C.CATEGORY and v is C.CATEGORY_DIGIT: out |= set("0123456789")
    return out


def starts(nodes, limit=40):
    """Every literal start of a pattern, with what is left after it."""
    done, open_ = [], [("", list(nodes))]
    while open_:
        pre, rest = open_.pop()
        if len(done) + len(open_) > limit: return []
        if not rest: done.append((pre, [])); continue
        (op, v), tail = rest[0], rest[1:]
        if op is C.LITERAL: open_.append((pre + chr(v), tail))
        elif op is C.AT or op in (C.ASSERT, C.ASSERT_NOT): open_.append((pre, tail))
        elif op is C.SUBPATTERN: open_.append((pre, list(v[3]) + tail))
        elif op is C.BRANCH: open_ += [(pre, list(b) + tail) for b in v[1]]
        elif op is C.IN and len(v) <= 4 and all(o is C.LITERAL for o, _ in v): open_ += [(pre + chr(c), tail) for _, c in v]
        elif op in (C.MAX_REPEAT, C.MIN_REPEAT) and v[1] == 1 and v[0] == 0: open_ += [(pre, tail), (pre, list(v[2]) + tail)]
        else: done.append((pre, rest))
    return done


def shape_of(rest):
    """The characters after the start, and the fewest there can be."""
    chars, least = set(), 0
    def walk(nodes, times=1):
        nonlocal least
        for op, v in nodes:
            if op is C.LITERAL: chars.add(chr(v)); least += times
            elif op is C.IN: chars.update(chars_of(v)); least += times
            elif op is C.SUBPATTERN: walk(v[3], times)
            elif op is C.BRANCH:
                base, low = least, []
                for b in v[1]: least = base; walk(b, times); low.append(least)
                least = min(low)
            elif op in (C.MAX_REPEAT, C.MIN_REPEAT): walk(v[2], times * min(v[0], 400))
    walk(rest)
    return chars, least


# What may follow a key in the source text. The end of a line ends it for us.
AFTER = [r"""(?:\\?['"\x60]|[\s;)]|\\[nr]|$|[&@#,|\]}<])""", r"""(?:[\x60'"\s;]|\\[nr]|$)"""]


def rules(toml):
    shapes, services, left = dict(BY_HAND), set(), []
    done = {v[2] for v in BY_HAND.values()} - {"new-relic-user-api-key"}
    for r in toml["rules"]:
        rx, rid = r.get("regex", ""), re.sub(r"\.\d+$", "", r["id"])
        # An identifier is no secret, but most scanners report it, and it helps nobody to show it.
        if not rx or rid in done or rid.startswith(("generic", "private-key", "jwt", "curl")): continue
        named = re.match(r"\(\?i\)|\(\?:\(\?i:", rx) and re.search(r"\(\?:(?:oauth|=\|>)|\(\?:=\|>", rx)
        if named:
            services.update(k for k in r.get("keywords", []) if re.fullmatch(r"[a-z][a-z0-9]{4,}", k))
            continue
        for a in AFTER: rx = rx.replace(a, "")
        try: found = starts(P.parse(python_regex(rx)))
        except Exception as e: left.append((rid, str(e))); continue
        good = 0
        for pre, rest in found:
            pre = pre.strip()
            chars, least = shape_of(rest)
            if least < 8 or not marks_a_key(pre, rid): continue
            kind = 2 if chars & set("/+=~%|") else 1 if "." in chars else 0
            # Keep three quarters of the length, so a new version of a key doesn't slip through.
            need = max(8, min(least * 3 // 4, 40))
            old = shapes.get(pre)
            shapes[pre] = (min(need, old[0]), max(kind, old[1]), old[2]) if old else (need, kind, rid)
            good += 1
        if not good:
            words = [k for k in r.get("keywords", []) if re.fullmatch(r"[a-z][a-z0-9]{4,}", k)]
            services.update(words)
            if not words: left.append((rid, "no start"))
    services = {s for s in services if s not in WORDS and not re.match(r"fb|inrl|pdfserv|xfig|access|account|storage|tenant|incomingw|webhookb", s)}
    # A shorter name covers the longer ones that hold it.
    services = {s for s in services if not any(o != s and o in s for o in services)}
    # The same for starts, when the shorter one asks for no more.
    keep = {p: v for p, v in shapes.items() if not any(o != p and p.startswith(o) and w[1] >= v[1] and w[0] <= v[0] for o, w in shapes.items())}
    return keep, sorted(services), left


def main():
    raw = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urllib.request.urlopen(URL).read()
    shapes, services, left = rules(tomllib.loads(raw.decode()))
    by = {}
    for p, v in shapes.items(): by.setdefault(p[0], []).append((p, v))
    out = [f"""/// Generated by scripts/secret-rules.py from the rules of Betterleaks. Don't edit.
/// Betterleaks is MIT licensed, copyright (c) 2026 Zachary Rice. See THIRD_PARTY.md.
/// {URL}
namespace core

priv fn lower(b: u8) -> u8 {{ if b >= 'A' && b <= 'Z' {{ b + 32u8 }} else {{ b }} }}

priv fn starts_at(s: [u8], pos: u64, lit: str) -> bool {{
    let n = lit.len()
    if pos + n > s.len() {{ return false }}
    let i: u64 = 0u64
    while i < n {{
        if s[pos + i] != lit.byte(i) {{ return false }}
        i += 1u64
    }}
    true
}}

/// `lit` is in lower case.
priv fn word_at(s: [u8], pos: u64, lit: str) -> bool {{
    let n = lit.len()
    if pos + n > s.len() {{ return false }}
    let i: u64 = 0u64
    while i < n {{
        if lower(s[pos + i]) != lit.byte(i) {{ return false }}
        i += 1u64
    }}
    true
}}

/// How a kind of key goes on after its start: `need` characters or more.
/// `chars` is 0 for letters, digits, - and _, 1 with dots too, 2 with everything that base64 has.
pub struct KeyShape {{
    pub start: u64
    pub need: u64
    pub chars: u8
}}

/// The kind of key whose first characters are at `s[i]`.
pub fn key_shape_at(s: [u8], i: u64) -> Option<KeyShape> {{
    let b = s[i]"""]
    for c in sorted(by):
        out.append(f"    if b == '{c}' {{")
        for p, (need, kind, _) in sorted(by[c], key=lambda x: (-len(x[0]), x[0])):
            out.append(f'        if starts_at(s, i, "{p.replace('$', '$$')}") {{ return .Some(KeyShape {{ start: {len(p)}u64, need: {need}u64, chars: {kind}u8 }}) }}')
        out.append("        return .None\n    }")
    out.append("    .None\n}\n")
    out.append("/// True if `name` holds the name of a service whose keys look like any random text.")
    out.append("pub fn names_service(name: [u8]) -> bool {\n    let i: u64 = 0u64\n    while i < name.len() {\n        let b = lower(name[i])")
    by = {}
    for s in services: by.setdefault(s[0], []).append(s)
    for c in sorted(by):
        tests = "\n                || ".join(f'word_at(name, i, "{s}")' for s in by[c])
        out.append(f"        if b == '{c}' {{\n            if {tests} {{ return true }}\n        }}")
    out.append("        i += 1u64\n    }\n    false\n}\n")
    OUT.write_text("\n".join(out))
    print(f"{len(shapes)} kinds of keys, {len(services)} services, {len(left)} rules left out:", ", ".join(r for r, _ in left))


main()
