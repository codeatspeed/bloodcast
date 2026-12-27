// Reads recordings while the website is built.
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The time and the size of everything a recording printed. */
export function printed(name: string): [number, number][] {
  const [head, ...lines] = readFileSync(join(process.cwd(), "public/casts", `${name}.cast`), "utf8").trimEnd().split("\n");
  const v3 = JSON.parse(head).version === 3;
  let t = 0;
  return lines.filter((l) => l[0] === "[").map((l) => {
    const [time, code, data] = JSON.parse(l);
    t = v3 ? t + time : time;
    return [t, code === "o" ? data.length : 0];
  });
}
export const length = (name: string) => printed(name).at(-1)![0];

/** Bars from 0 to 1, as the player draws them. `scale` is how many seconds all the bars stand for. */
export function wave(name: string, bars: number, scale = length(name)): number[] {
  const events = printed(name), sums = new Array(Math.min(bars, Math.ceil((events.at(-1)![0] / scale) * bars))).fill(0);
  for (const [t, n] of events) sums[Math.min(sums.length - 1, Math.floor((t / scale) * bars))] += n;
  const top = Math.log1p(Math.max(...sums));
  return sums.map((n) => Math.log1p(n) / top);
}
/** 134 as 2:14. */
export const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
