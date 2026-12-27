// Makes the pictures of the README and the social card from the real player and real recordings.
//
//   node scripts/pictures.mjs [demo] [search] [card]
//
// Needs Chrome, ffmpeg and `npm install --no-save playwright-core`. Run `npm run build` first.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const TYPES = { ".js": "text/javascript", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const FONTS = "/node_modules/@fontsource-variable";
const HEAD = `<!doctype html><style>
@font-face { font-family: Geist; src: url(${FONTS}/geist/files/geist-latin-wght-normal.woff2); font-weight: 100 900 }
@font-face { font-family: "Geist Mono"; src: url(${FONTS}/geist-mono/files/geist-mono-latin-wght-normal.woff2); font-weight: 100 900 }
body { margin: 0; font-family: Geist }
</style><script type="module" src="/public/dist/blood-cast.min.js"></script>`;
const server = createServer((request, response) => {
  if (request.url === "/") { response.writeHead(200, { "content-type": "text/html" }); return response.end(HEAD); }
  const file = at(`..${request.url}`);
  if (!existsSync(file)) { response.writeHead(404); return response.end(); }
  response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain" });
  response.end(readFileSync(file));
}).listen(0, "127.0.0.1");
await new Promise((ready) => server.once("listening", ready));
const browser = await chromium.launch({ channel: "chrome" });
const wanted = process.argv.slice(2), want = (name) => !wanted.length || wanted.includes(name);

/** A page with only the player on it. */
async function open(cast, width) {
  const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 1.5 });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(async (src) => {
    await customElements.whenDefined("blood-cast");
    const player = Object.assign(document.createElement("blood-cast"), { id: "p" });
    for (const [name, value] of Object.entries({ src, chrome: "", "no-hash": "" })) player.setAttribute(name, value);
    const ready = new Promise((done) => player.addEventListener("bloodcast-ready", done));
    document.body.append(player);
    await ready;
    // GIFs have no smooth transparency, so no round corners. And no ring around what has the focus.
    Object.assign(player.shadowRoot.querySelector(".bc-wrap").style, { borderRadius: 0, boxShadow: "none" });
    await document.fonts.ready;
  }, `/public/casts/${cast}.cast`);
  return page;
}

/** Collects frames with how long each one stays, and writes them as a GIF. */
function film(page) {
  const folder = mkdtempSync(join(tmpdir(), "bloodcast-")), frames = [];
  return {
    async take(seconds) {
      const file = join(folder, `${String(frames.length).padStart(4, "0")}.png`);
      await page.locator("#p").screenshot({ path: file });
      frames.push([file, seconds]);
    },
    save(name) {
      const list = join(folder, "list.txt");
      writeFileSync(list, frames.map(([file, seconds]) => `file '${file}'\nduration ${seconds}`).join("\n") + `\nfile '${frames.at(-1)[0]}'\n`);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-fps_mode", "vfr", "-filter_complex",
        "split[a][b];[a]palettegen=max_colors=48:reserve_transparent=0[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", at(`../../assets/${name}.gif`)]);
      console.log(`assets/${name}.gif: ${frames.length} frames, ${Math.round(readFileSync(at(`../../assets/${name}.gif`)).length / 1000)} KB`);
    },
  };
}

if (want("demo")) {
  const page = await open("demo", 860), movie = film(page), STEP = 0.1;
  const length = await page.evaluate(async () => {
    // The button of a player that plays.
    const player = document.querySelector("#p"), button = player.shadowRoot.querySelector(".bc-play");
    await player.play();
    const pause = button.innerHTML;
    player.pause();
    button.innerHTML = pause;
    return player.getDuration();
  });
  for (let t = 0; t < length; t += STEP) {
    await page.evaluate((to) => document.querySelector("#p").seek(to), t);
    await movie.take(STEP);
  }
  await movie.take(2.5);
  movie.save("demo");
}

if (want("search")) {
  const page = await open("release", 860), movie = film(page);
  await page.evaluate(() => document.querySelector("#p").seek(4));
  await movie.take(0.8);
  await page.evaluate(() => document.querySelector("#p").focus());
  await page.keyboard.press("/");
  await movie.take(1);
  for (const letter of "budget") { await page.keyboard.type(letter); await movie.take(0.14); }
  await movie.take(1);
  await page.keyboard.press("Enter");
  await movie.take(3);
  movie.save("search");
}

if (want("card")) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const [head, ...lines] = readFileSync(at("../public/casts/demo.cast"), "utf8").trimEnd().split("\n"), sums = new Array(80).fill(0);
  let t = 0;
  const v3 = JSON.parse(head).version === 3, events = lines.map((l) => { const [time, , data] = JSON.parse(l); t = v3 ? t + time : time; return [t, data.length]; });
  for (const [time, size] of events) sums[Math.min(79, Math.floor((time / t) * 80))] += size;
  const most = Math.log1p(Math.max(...sums));
  const logo = readFileSync(at("../src/components/Logo.astro"), "utf8").split("---")[2];
  await page.evaluate(({ logo, bars }) => {
    document.body.innerHTML = `<style>
      body { position: relative; height: 630px; overflow: hidden; background: #ff4a60; color: #0b0a0b }
      .logo { position: absolute; left: 64px; top: 52px; width: 300px }
      h1 { position: absolute; left: 59px; top: 172px; margin: 0; white-space: nowrap; font-size: 121px; font-weight: 690; letter-spacing: -.06em; line-height: .88 }
      .edge { position: absolute; inset: auto 0 0; display: flex; align-items: flex-end; gap: 4px; height: 170px; padding: 0 2px; border-bottom: 44px solid #0b0a0b }
      i { flex: 1; border-radius: 4px 4px 0 0; background: #0b0a0b }
    </style><div class="logo">${logo}</div><h1>Record the terminal.<br>Cut the secrets.</h1><div class="edge">${bars.map((h) => `<i style="height:${4 + h * 96}%"></i>`).join("")}</div>`;
    return document.fonts.ready;
  }, { logo, bars: sums.map((n) => Math.log1p(n) / most) });
  await page.waitForTimeout(200);
  await page.screenshot({ path: at("../public/card.png") });
  console.log("public/card.png");
}
await browser.close();
server.close();
