// Before the build: puts the real player, the Studio's files and the documents where the website can
// load them, and measures what the player costs to download.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
for (const folder of ["dist", "playground/fixtures", "docs", "licenses"]) mkdirSync(at(`../public/${folder}`), { recursive: true });
for (const file of ["blood-cast.min.js", "bloodcast.wasm", "bloodcast-studio.wasm"]) copyFileSync(at(`../../dist/${file}`), at(`../public/dist/${file}`));
for (const file of ["ci-failure", "agent-run", "tutorial"]) copyFileSync(at(`../../studio/fixtures/${file}.cast`), at(`../public/playground/fixtures/${file}.cast`));

for (const file of ["blood.txt", "geist.txt"]) copyFileSync(at(`../../licenses/${file}`), at(`../public/licenses/${file}`));

const size = (file) => { const data = readFileSync(at(`../../dist/${file}`)); return [data.length, gzipSync(data, { level: 9 }).length]; };
const [js, wasm] = [size("blood-cast.min.js"), size("bloodcast.wasm")];
mkdirSync(at("../src/data"), { recursive: true });
writeFileSync(at("../src/data/sizes.json"), JSON.stringify({ raw: js[0] + wasm[0], gzip: js[1] + wasm[1] }) + "\n");

// The documents as they are, for language models.
const docs = [
  ["guide.md", "../../docs/guide.md", "Guide", "Install it, every option of the player and of the command line, and the limits"],
  ["how-it-works.md", "../../docs/how-it-works.md", "How it works", "How it finds secrets, seeks and searches"],
  ["benchmarks.md", "../../BENCHMARKS.md", "Benchmarks", "Size, speed and correctness, and how to measure them again"],
];
for (const [name, from] of docs) copyFileSync(at(from), at(`../public/docs/${name}`));
const { description } = JSON.parse(readFileSync(at("../../npm/package.json"), "utf8"));
writeFileSync(at("../public/llms.txt"), `# bloodcast\n\n> ${description}\n\n${docs.map(([name, , title, about]) => `- [${title}](https://codeatspeed.github.io/bloodcast/docs/${name}): ${about}`).join("\n")}\n`);
