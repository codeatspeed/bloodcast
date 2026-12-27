// Runs the commands in bin/bloodcast-cli.wasm. It asks for files and output through the five functions below.
import { readFileSync, writeFileSync, writeSync } from 'node:fs'

const enc = new TextEncoder(), dec = new TextDecoder()

// A pipe can take less than it is given, or be full for a moment.
function writeAll(fd, data) {
  for (let at = 0; at < data.length;) {
    try { at += writeSync(fd, data, at) } catch (err) { if (err.code !== 'EAGAIN') throw err }
  }
}

export function run(args) {
  let x, file
  // The memory can move when it grows, so look at it anew every time.
  const at = (p, n) => new Uint8Array(x.memory.buffer, p >>> 0, n >>> 0)
  const text = (p, n) => dec.decode(at(p, n))
  const env = {
    bcc_load(p, n) {
      try { file = readFileSync(text(p, n)) } catch { return -1n }
      return BigInt(file.length)
    },
    bcc_take(p, n) { at(p, n).set(file.subarray(0, n >>> 0)); file = undefined },
    bcc_write(p, n, data, size) {
      try {
        const path = text(p, n), bytes = at(data, size).slice()
        if (path) writeFileSync(path, bytes)
        else writeAll(1, bytes)
        return 0
      } catch { return 1 }
    },
    bcc_note(p, n) { writeAll(2, enc.encode(text(p, n) + '\n')) },
    bcc_now_us: () => performance.now() * 1000
  }
  const module = new WebAssembly.Module(readFileSync(new URL('./bin/bloodcast-cli.wasm', import.meta.url)))
  x = new WebAssembly.Instance(module, { env }).exports
  x.__wasm_call_ctors?.()
  const list = enc.encode(args.map(a => a + '\0').join(''))
  if (!list.length) return x.bcc_run(0, 0)
  const p = x.blood_alloc(list.length, 16) >>> 0
  at(p, list.length).set(list)
  return x.bcc_run(p, list.length)
}
