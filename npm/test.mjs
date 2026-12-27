// node --test npm/test.mjs : the packaged command, after npm/build.sh. The native program and the WebAssembly one must agree.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = path => fileURLToPath(new URL(path, import.meta.url))
const cli = here('./cli.js'), dir = mkdtempSync(join(tmpdir(), 'bloodcast-test-'))
const native = existsSync(here(`./bin/bloodcast-${process.platform}-${process.arch}`))
const go = (args, before = []) => spawnSync(process.execPath, [...before, cli, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })
const wasm = (...args) => go(['--wasm', ...args])
const cast = name => here(`../studio/fixtures/${name}.cast`)

test('it patches and hides secrets', () => {
  const out = join(dir, 'a.cast')
  const r = wasm('patch', cast('ci-failure'), '--preset', 'ci', '-o', out)
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stderr, /redactions=3/)
  const text = readFileSync(out, 'utf8')
  assert.match(text, /REDACTED/)
  assert.doesNotMatch(text, /AKIA/)
})

test('it reads v1, v2 and v3, and writes v2 and v3', () => {
  const v1 = join(dir, 'v1.cast'), v3 = join(dir, 'v3.cast')
  writeFileSync(v1, JSON.stringify({ version: 1, width: 30, height: 4, duration: 3, title: 'old', stdout: [[1, 'first '], [2, 'sécond']] }, null, 2))
  assert.equal(wasm('convert', v1, '--to', 'v3', '-o', v3).status, 0)
  assert.equal(readFileSync(v3, 'utf8'), '{"version":3,"term":{"cols":30,"rows":4},"title":"old"}\n[1, "o", "first "]\n[2, "o", "sécond"]\n')
  assert.equal(wasm('convert', v3, '--to', 'v2').stdout, '{"version":2,"width":30,"height":4,"title":"old"}\n[1, "o", "first "]\n[3, "o", "sécond"]\n')
  for (const f of [v1, v3]) assert.match(wasm('search', f, 'sécond').stdout, /^\[0:03 r0:c6/)
})

test('mistakes say so and set the exit status', () => {
  for (const [args, status, says] of [
    [[], 2, /Usage/], [['nope'], 2, /unknown subcommand/], [['patch', 'not here.cast'], 1, /cannot read not here\.cast/],
    [['patch', cast('tutorial'), '--preset', 'x'], 2, /unknown preset/], [['convert', cast('tutorial')], 2, /usage/],
    [['patch', cast('tutorial'), '-o', join(dir, 'no/such/folder')], 1, /cannot write/]
  ]) {
    const r = wasm(...args)
    assert.equal(r.status, status, args.join(' '))
    assert.match(r.stderr, says)
  }
})

test('what needs a real terminal says where it works', () => {
  for (const command of ['rec', 'play', 'cat']) {
    const r = wasm(command, 'x.cast')
    assert.equal(r.status, 1)
    assert.match(r.stderr, /only on Linux and on a Mac/)
  }
})

test('the native program does exactly the same', { skip: !native }, () => {
  const same = args => {
    const [a, b] = [wasm(...args), go(args)]
    assert.equal(b.status, 0, b.stderr)
    assert.equal(a.status, b.status, args.join(' '))
    assert.equal(a.stdout, b.stdout, args.join(' '))
  }
  for (const f of ['ci-failure', 'agent-run', 'tutorial'].map(cast)) {
    for (const preset of ['tutorial', 'ci', 'incident', 'agent', 'sec', 'demo']) same(['patch', f, '--preset', preset, '--scrub'])
    same(['search', f, 'test'])
    same(['search', f, 'e', '--json', '--limit', '50'])
    same(['runbook', f])
    same(['poster', f, '--chrome'])
    same(['bundle', f])
    same(['convert', f, '--to', 'v3'])
  }
  // With and without the way in which Node.js makes room for it.
  for (const before of [[], ['--import', 'data:text/javascript,process.execve = undefined']]) {
    const r = go(['patch', 'not here.cast'], before)
    assert.equal(r.status, 1)
    assert.match(r.stderr, /cannot read not here\.cast/)
    assert.doesNotMatch(r.stderr, /Warning/)
  }
})
