#!/usr/bin/env node
// The `bloodcast` command: a native program on Linux and on a Mac with Apple silicon, the same code as WebAssembly everywhere else.
// Recordings stay on this computer.
import { spawn } from 'node:child_process'
import { accessSync, constants, readFileSync } from 'node:fs'
import { release } from 'node:os'
import { fileURLToPath } from 'node:url'

const here = path => fileURLToPath(new URL(path, import.meta.url))
const args = process.argv.slice(2), wasm = args[0] === '--wasm', rest = wasm ? args.slice(1) : args
const native = here(`./bin/bloodcast-${process.platform}-${process.arch}`)
// The one for macOS needs version 15. The ones for Linux run on any distribution.
const old = process.platform === 'darwin' && +release().split('.')[0] < 24
const runs = path => { try { accessSync(path, constants.X_OK); return true } catch { return false } }

if (rest[0] === '--version' || rest[0] === '-V' || rest[0] === '-v') {
  console.log(JSON.parse(readFileSync(here('./package.json'), 'utf8')).version)
} else if (!wasm && !old && runs(native)) {
  // Newer versions of Node.js can make way for the program. It does not return.
  if (process.execve) process.execve(native, [native, ...rest], process.env)
  const app = spawn(native, rest, { stdio: 'inherit' })
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => app.kill(s))
  app.on('error', err => { console.error(`bloodcast: ${err.message}`); process.exitCode = 1 })
  app.on('exit', (code, signal) => { process.exitCode = signal ? 1 : code })
} else {
  const { run } = await import('./wasm.js')
  process.exitCode = run(rest)
}
