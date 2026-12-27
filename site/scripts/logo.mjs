// Writes the bloodcast logo and icon to every file that uses them.
//
//   node scripts/logo.mjs
//
// The mark is a drop of blood drawn as five bars, like the player's waveform. The name is set in Geist
// (SIL Open Font License) at weight 720; word.json holds its outline.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const at = (path) => new URL(path, import.meta.url);
const word = JSON.parse(readFileSync(at("word.json"), "utf8"));
const [left, top, right] = word.box;

// Half the width of the drop at a height, in a box of 100 by 100: a circle below, a point on top.
const R = 34, MIDDLE = 63, TIP = 1, tangent = MIDDLE - (R * R) / (MIDDLE - TIP);
const edge = (x) => {
  const d = Math.abs(x - 50), touch = Math.sqrt(R * R - (MIDDLE - tangent) ** 2);
  return [d > touch ? MIDDLE - Math.sqrt(Math.max(0, R * R - d * d)) : TIP + ((tangent - TIP) * d) / touch, MIDDLE + Math.sqrt(Math.max(0, R * R - d * d))];
};
/** The drop, cut into five upright bars. */
const drop = (gap) => {
  const width = (2 * R - 4 * gap) / 5, n = 12;
  return `<path d="${[0, 1, 2, 3, 4].map((i) => {
    const x = 50 - R + i * (width + gap), xs = Array.from({ length: n + 1 }, (_, k) => x + (width * k) / n);
    if (i === 2) xs.splice(n / 2, 1, 50);
    return "M" + [...xs.map((v) => [v, edge(v)[0]]), ...xs.reverse().map((v) => [v, edge(v)[1]])].map((c) => c.map((v) => +v.toFixed(1)).join(" ")).join("L") + "Z";
  }).join("")}"/>`;
};

const size = 0.86, start = 84 * size + 13 - left;
const logo = (ink, red, attrs) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="13 0 ${Math.ceil(start + right - 12)} 84" ${attrs}>`
  + `<g fill="${red}" transform="scale(${size})">${drop(4.6)}</g><path d="${word.d}" fill="${ink}" transform="translate(${start.toFixed(2)} ${(-top + 5).toFixed(2)})"/></svg>`;
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="23" fill="#ff4a60"/><g fill="#0b0a0b" transform="translate(11 10.5) scale(.78)">${drop(5.4)}</g></svg>\n`;
const named = 'role="img" aria-label="bloodcast"';

for (const folder of ["../../assets/", "../public/", "../src/components/"]) mkdirSync(at(folder), { recursive: true });
writeFileSync(at("../src/components/Logo.astro"), `---
// Written by scripts/logo.mjs.
---
${logo("currentColor", "var(--mark, currentColor)", 'aria-hidden="true"')}
`);
writeFileSync(at("../../assets/logo.svg"), logo("#0b0a0b", "#e5203c", named) + "\n");
writeFileSync(at("../../assets/logo-dark.svg"), logo("#f4f1f2", "#ff4a60", named) + "\n");
writeFileSync(at("../../assets/icon.svg"), icon);
writeFileSync(at("../public/favicon.svg"), icon);
