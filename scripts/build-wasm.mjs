#!/usr/bin/env node
// Builds dist/bloodcast.wasm (the player), dist/bloodcast-studio.wasm (the Studio) and dist/bloodcast-cli.wasm
// (the commands, for computers without a native program), and shrinks them with wasm-opt.
//   node scripts/build-wasm.mjs [player] [studio] [cli]     all when none is named
// Needs an LLVM clang with a wasm target, wasm-ld and binaryen. On a Mac: brew install llvm lld binaryen
// BLOOD_CC and BLOOD_WASM_LD choose the compiler and the linker.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TARGETS = { player: ['wasm', 'bloodcast.wasm'], studio: ['wasm_studio', 'bloodcast-studio.wasm'], cli: ['cli_wasm', 'bloodcast-cli.wasm'] };
const FEATURES = ['simd', 'bulk-memory', 'sign-ext', 'nontrapping-float-to-int', 'mutable-globals', 'multivalue', 'reference-types'].map((f) => `--enable-${f}`);

const env = { ...process.env };
const pick = (name, places) => { env[name] ||= places.find((p) => existsSync(p)) || ''; if (!env[name]) delete env[name]; };
const brew = (path) => ['/opt/homebrew/opt', '/usr/local/opt'].flatMap((d) => [22, 21, 20, 19].map((v) => join(d, path.replace('@', `@${v}`))).concat(join(d, path.replace('@', ''))));
pick('BLOOD_CC', brew('llvm@/bin/clang'));
pick('BLOOD_WASM_LD', brew('lld@/bin/wasm-ld'));

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TARGETS);
const tmp = mkdtempSync(join(tmpdir(), 'bloodcast-wasm-'));
mkdirSync(join(ROOT, 'dist'), { recursive: true });
for (const name of names) {
  if (!TARGETS[name]) { console.error(`unknown target "${name}": use player or studio`); process.exit(2); }
  const [pkg, file] = TARGETS[name];
  const raw = join(tmp, file);
  const out = join(ROOT, 'dist', file);
  execFileSync('blood', ['build', pkg, '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '--opt', 'z', '--lto', 'full', '-o', raw], { cwd: ROOT, env: name === 'player' ? env : { ...env, BLOOD_CPU: '-mno-simd128' }, stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('wasm-opt', ['-Oz', '--converge', '--strip-debug', '--strip-producers', '--strip-target-features', ...FEATURES, raw, '-o', out], { stdio: 'inherit' });
  // On x64 processors without AVX, V8 gets this instruction wrong until it has optimized the code. It damaged what `bundle` wrote.
  // So the Studio and the commands do without vector instructions. The player never had this one.
  if (execFileSync('wasm-dis', ['--all-features', out], { maxBuffer: 1 << 30 }).includes('i8x16.swizzle')) throw new Error(`${file} uses i8x16.swizzle`);
  console.log(`dist/${file}: ${statSync(raw).size.toLocaleString()} -> ${statSync(out).size.toLocaleString()} bytes`);
}
