#!/usr/bin/env python3
"""End-to-end compatibility & security verification matrix across all public, studio, and torture fixtures."""
import json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLI = os.path.join(ROOT, "dist", "bloodcast")

CASES = [
    ("fixtures/public/durdraw-704212.cast", "demo", []),
    ("fixtures/public/dashing-659042.cast", "demo", []),
    ("fixtures/public/fedora-yum-14.cast", "tutorial", []),
    ("fixtures/public/cli-335480.cast", "tutorial", []),
    ("studio/fixtures/tutorial.cast", "tutorial", []),
    ("studio/fixtures/ci-failure.cast", "ci", ["--scrub"]),
    ("studio/fixtures/agent-run.cast", "agent", ["--scrub"]),
    ("fixtures/torture-events.cast", "tutorial", []),
    ("fixtures/torture-split-secrets.cast", "incident", ["--scrub", "--redact", "BLOODCAST_SECRET_42"]),
]

FORBIDDEN = [
    "AKIAIOSFODNN7EXAMPLE",
    "IOSFODNN7EXAMPLE",
    "dozjgNryP4J3jVmNHl0w5N",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
    "ghp_1234567890",
    "github_pat_11ABCDEFG",
    "sk_live_51H234567890",
    "env_leak_987654321",
    "BLOODCAST_SECRET_42",
]

tmp = tempfile.mkdtemp(prefix="bc_compat_")
try:
    passed = 0
    missing = [c[0] for c in CASES if c[0].startswith("fixtures/public/") and not os.path.exists(os.path.join(ROOT, c[0]))]
    CASES = [c for c in CASES if c[0] not in missing]
    if missing: print(f"  NOT TESTED, get them with scripts/public-casts.sh: {', '.join(missing)}")
    print("=== Compatibility & Secret-Scrub Verification Matrix ===")
    for rel, preset, extra in CASES:
        src = os.path.join(ROOT, rel)
        dst = os.path.join(tmp, rel.replace("/", "_"))
        cmd = [CLI, "patch", src, "--preset", preset] + extra + ["-o", dst]
        res = subprocess.run(cmd, capture_output=True, text=True)
        assert res.returncode == 0, f"patch failed for {rel}: {res.stderr}"

        raw = open(dst, "r", encoding="utf-8").read()
        lines = [l for l in raw.splitlines() if l.strip()]
        hdr = json.loads(lines[0])
        assert hdr.get("version") == 2, f"bad version in {rel}"
        assert isinstance(hdr.get("bloodcast"), dict) and hdr["bloodcast"]["preset"] == preset, f"missing manifest in {rel}"
        events = []
        for idx, l in enumerate(lines[1:], start=2):
            ev = json.loads(l)
            assert isinstance(ev, list) and len(ev) == 3, f"bad event line {idx} in {rel}"
            events.append(ev)

        cat = subprocess.run(["asciinema", "cat", dst], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        assert cat.returncode == 0, f"asciinema cat failed on {rel}: {cat.stderr}"

        if rel == "fixtures/torture-events.cast":
            assert "custom_ext" in hdr and hdr["custom_ext"]["ver"] == 9, f"custom_ext lost: {hdr}"
            codes = {e[1] for e in events}
            for req in ("o", "i", "m", "r", "z"):
                assert req in codes, f"event code {req} lost: {codes}"

        if rel == "fixtures/torture-split-secrets.cast":
            for sec in FORBIDDEN:
                assert sec not in raw, f"SECRET LEAKED ({sec}) in {rel}!"
            assert "REDACTED" in raw, "expected [REDACTED] marker"

        if rel == "studio/fixtures/ci-failure.cast":
            assert "AKIAIOSFODNN7EXAMPLE" not in raw and "tulip" not in raw and "4fT9wLx2" not in raw

        if rel == "studio/fixtures/agent-run.cast":
            assert "tulip" not in raw and "4fT9wLx2" not in raw

        passed += 1
        print(f"  PASS  {rel:40s} preset={preset:8s} lines={len(lines):5d} asciinema=OK  {res.stderr.strip()}")
    print(f"COMPATIBILITY MATRIX: {passed}/{len(CASES)} PASSED")
finally:
    shutil.rmtree(tmp, ignore_errors=True)
