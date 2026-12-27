#!/usr/bin/env node
// Real WASM benchmark harness over fixtures/stress-10mb.cast (13.1 MB, 105k events).
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WASM_PATH = resolve(ROOT, 'dist/bloodcast.wasm');
const JS_PATH = resolve(ROOT, 'dist/blood-cast.min.js');
const CAST_PATH = resolve(ROOT, 'fixtures/stress-10mb.cast');

const wasmBytes = readFileSync(WASM_PATH);
const jsBytes = readFileSync(JS_PATH);
const castBytes = readFileSync(CAST_PATH);
const mod = new WebAssembly.Module(wasmBytes);
const imps = WebAssembly.Module.imports(mod);
if (imps.length !== 0) throw new Error(`Expected 0 imports, got ${imps.length}`);

// Compute exact raw "o" byte count in the fixture for true VT throughput MB/s
const lines = new TextDecoder().decode(castBytes).split('\n');
let rawVtBytes = 0;
for (let i = 1; i < lines.length; i++) {
  if (!lines[i]) continue;
  const ev = JSON.parse(lines[i]);
  if (ev[1] === 'o') rawVtBytes += Buffer.byteLength(ev[2], 'utf8');
}

const inst = new WebAssembly.Instance(mod, {});
const ex = inst.exports;
if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();

function readBuf(fn) {
  const need = Number(fn(0, 0));
  if (need <= 0) return new Uint8Array(0);
  const p = ex.blood_alloc(need, 16) >>> 0;
  fn(p, need);
  const out = new Uint8Array(ex.memory.buffer, p, need).slice();
  ex.blood_free(p, need);
  return out;
}

const td = new TextDecoder();
const te = new TextEncoder();
const ptr = ex.blood_alloc(castBytes.length, 16) >>> 0;
new Uint8Array(ex.memory.buffer, ptr, castBytes.length).set(castBytes);

// Measure bc_open (parse + VT replay + adaptive keyframe indexing) over 3 runs
const openMs = [];
let h = 0n;
for (let r = 0; r < 3; r++) {
  if (h !== 0n) ex.bc_close(h);
  const t0 = performance.now();
  h = ex.bc_open(ptr, castBytes.length);
  const dt = performance.now() - t0;
  if (h === 0n) throw new Error('bc_open failed');
  openMs.push(dt);
}
ex.blood_free(ptr, castBytes.length);
openMs.sort((a, b) => a - b);
const meta = JSON.parse(td.decode(readBuf((p, n) => ex.bc_get_meta(h, p, n))));

// Fuzzy search latency across 25 queries
const queries = ['PANIC', 'index out', 'timeout', 'cargo test', 'worker_2400', 'Thinking', 'ERROR', 'compiling', 'shard_42', 'batch=4096'];
const searchMs = [];
let totalHits = 0;
for (let i = 0; i < 25; i++) {
  const qb = te.encode(queries[i % queries.length]);
  const qp = ex.blood_alloc(qb.length, 16) >>> 0;
  new Uint8Array(ex.memory.buffer, qp, qb.length).set(qb);
  const t0 = performance.now();
  const out = readBuf((p, n) => ex.bc_search(h, qp, qb.length, 20, p, n));
  const dt = performance.now() - t0;
  ex.blood_free(qp, qb.length);
  totalHits += JSON.parse(td.decode(out)).length;
  searchMs.push(dt);
}
searchMs.sort((a, b) => a - b);

// Random-access seek latency across 50 timestamps
let rng = 0x123456789abcdef0n;
const seekMs = [];
let frameBytesSum = 0;
for (let i = 0; i < 50; i++) {
  rng = (rng * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n);
  const ms = Number((rng % BigInt(Math.floor(meta.duration * 1000))));
  const t0 = performance.now();
  const frame = readBuf((p, n) => ex.bc_seek(h, ms, p, n));
  const dt = performance.now() - t0;
  frameBytesSum += frame.length;
  seekMs.push(dt);
}
seekMs.sort((a, b) => a - b);
ex.bc_close(h);

const wasmGz = gzipSync(wasmBytes, { level: 9 }).length;
const jsGz = gzipSync(jsBytes, { level: 9 }).length;
const medOpen = openMs[1];
const castMbS = (castBytes.length / 1048576) / (medOpen / 1000);
const vtMbS = (rawVtBytes / 1048576) / (medOpen / 1000);

console.log('=== WASM Hard Benchmarks (Node.js V8 WebAssembly) ===');
console.log(`Bundle Size      : wasm=${wasmBytes.length} B (${wasmGz} B gz) + js=${jsBytes.length} B (${jsGz} B gz) = ${wasmBytes.length + jsBytes.length} B min / ${wasmGz + jsGz} B gz`);
console.log(`Imports          : ${imps.length}`);
console.log(`Stress Fixture   : ${castBytes.length} B (${meta.eventCount} events, ${rawVtBytes} B raw VT, ${meta.kfCount} keyframes)`);
console.log(`bc_open (3 runs) : min=${openMs[0].toFixed(2)} ms, median=${medOpen.toFixed(2)} ms, max=${openMs[2].toFixed(2)} ms`);
console.log(`WASM Throughput  : ${castMbS.toFixed(2)} MB/s (.cast parse+VT+index), ${vtMbS.toFixed(2)} MB/s (raw VT stream)`);
console.log(`bc_search (25x)  : min=${(searchMs[0] * 1000).toFixed(0)} us, median=${searchMs[12].toFixed(3)} ms, p95=${searchMs[23].toFixed(3)} ms (hits=${totalHits})`);
console.log(`bc_seek (50x)    : min=${(seekMs[0] * 1000).toFixed(0)} us, median=${seekMs[25].toFixed(3)} ms, p95=${seekMs[47].toFixed(3)} ms (avgFrame=${Math.round(frameBytesSum / 50)} B)`);
