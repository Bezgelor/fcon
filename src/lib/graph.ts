import { badge, BLUE, cross, esc, f1, hand, hatch, INK, loop, PAPER, RED, rng, shaky, stroke, tip, write, type Point } from "./pencil.ts";
import { clock, labels } from "./words.ts";
import type { Run } from "./types.ts";

export interface GraphOptions {
  /** Seconds the full width stands for, so two runs can share one scale. */
  span?: number;
  /** Without the numbered brackets above, for comparing. */
  plain?: boolean;
  height?: number;
  selected?: number;
}

/** Whether there's anything to draw. Some servers don't record health. */
export const hasGraph = (run: Run): boolean => run.health.length > 1;
/** While a run is live, the paper is longer than the run, and it only gets longer every five minutes. */
export const liveSpan = (run: Run): number => Math.max(300, Math.ceil((run.length + 20) / 300) * 300);

/** The group's health over the run, drawn in pencil. Works for every run, with or without a map. */
export function graph(run: Run, w: number, o: GraphOptions = {}): string {
  const narrow = w < 560, pad = narrow ? 14 : 28, H = o.height ?? (narrow ? 210 : 265), span = o.span ?? run.length;
  const x = (t: number) => pad + (t / span) * (w - pad * 2), y0 = H - 34, top = o.plain ? 14 : 44, y = (h: number) => y0 - (h / 100) * (y0 - top);
  const g = rng(5), names = labels(run), out: string[] = [], over: string[] = [];

  // One point every few pixels: enough for the shape, few enough to look like one stroke.
  const every = Math.max(4, narrow ? 5 : 3.5), pts: Point[] = [];
  let bucket: number[] = [], edge = x(0) + every;
  for (const p of run.health) {
    if (x(p.t) > edge && bucket.length) { pts.push([edge - every / 2, y(bucket.includes(0) ? 0 : bucket.reduce((a, b) => a + b, 0) / bucket.length)]); bucket = []; while (edge < x(p.t)) edge += every; }
    bucket.push(p.h);
  }
  const end = x(run.length), start = x(0), last = run.health[run.health.length - 1];
  pts.unshift([start, y(run.health[0].h)]); pts.push([end, y(last.h)]);
  const area = shaky(pts, 3, 0) + `L${f1(end)} ${y0}L${f1(start)} ${y0}Z`;
  out.push(hatch(area, [start, y(100), end, y(25)], BLUE, narrow ? 9 : 12, 11, 1.3, 0.34), hatch(area, [start, y(24), end, y0], RED, narrow ? 5 : 6.5, 12, 1.4, 0.5));
  for (const v of [25, 50, 75]) {
    const n: Point[] = [];
    for (let X = start; X < end; X += 40) n.push([X, y(v)]);
    n.push([end, y(v)]);
    out.push(stroke(shaky(n, v, 1.6), "var(--dim)", 1, 'opacity="0.55"'));
  }
  out.push(stroke(shaky(pts, 5, 1.2), BLUE, 2.6), stroke(shaky(pts, 8, 2.4), BLUE, 1.2, 'opacity="0.6"'));
  if (!narrow && !(o.plain && w < 900)) for (const [v, t] of [[80, "fine"], [55, "hurting"], [30, "in trouble"], [6, "nearly dead"]] as const)
    out.push(`<text x="${f1(start + 10)}" y="${f1(y(v))}" ${hand} font-size="21" fill="${INK}" stroke="${PAPER}" stroke-width="5" paint-order="stroke">${t}</text>`);

  // The scale: about one mark every 80 pixels.
  const step = [60, 120, 300, 600, 1200, 1800, 3600].find((s) => x(s) - start > (narrow ? 90 : 110)) ?? 3600;
  let mark = 0;
  const far = o.span && !o.plain ? span : run.length, stop = x(far);
  out.push(stroke(shaky([[start, y0], [start + (stop - start) / 3, y0 + 1], [start + ((stop - start) * 2) / 3, y0 - 1], [stop, y0]], 3, 2), INK, 2.6));
  for (let t = 0; t <= far; t += step) { mark = x(t); out.push(stroke(`M${f1(mark)} ${y0 - 3}L${f1(mark + (g() - 0.5) * 3)} ${y0 + 6}`, INK, 2.4), `<text x="${f1(mark + (t ? 0 : 2))}" y="${H - 6}" text-anchor="middle" ${hand} font-size="22" fill="${INK}">${t / 60}</text>`); }
  if (stop - mark > 95) out.push(`<text x="${f1(stop)}" y="${H - 6}" text-anchor="end" ${hand} font-size="22" fill="${INK}">minutes</text>`);

  // Notes sit low beside their wipe, or high when the last one is in the way. If both spots are taken, the number is left to the tabs below.
  let lastBadge = -99, lowEnd = -999, highEnd = -999;
  run.attempts.forEach((a, i) => {
    const s = x(a.start), e = x(a.start + a.length), mid = (s + e) / 2;
    if (!o.plain) {
      out.push(stroke(`M${f1(s)} 40Q${f1(s)} 31 ${f1(s + 6)} 31L${f1(Math.max(s + 6, e - 6))} 32Q${f1(e)} 32 ${f1(e)} 40`, INK, 2.2));
      if (mid - lastBadge > 32) { over.push(badge(mid, narrow ? 18 : 20, String(i + 1), o.selected === i)); lastBadge = mid; }
    }
    if (a.won || a.going || a.left === null) return;
    out.push(loop(e - 3, y(12), narrow ? 14 : 25, narrow ? 22 : 33));
    if (narrow && o.plain) return;
    const X = e + (narrow ? 14 : 29), brief = narrow || w - X < 175 || (o.plain && w < 900), wide = brief ? 80 : 165, high = X < lowEnd;
    if (X + (brief ? 62 : 150) > w || (high && X < highEnd)) return;
    if (high) highEnd = X + wide; else lowEnd = X + wide;
    over.push(write(X, y(high ? 70 : narrow ? 40 : 36), brief ? `${a.left}% left` : `wiped, ${a.left}% left`, narrow ? 22 : 27, { turn: -4 }));
  });
  let prev = -99, stack = 0;
  run.deaths.forEach((d, i) => {
    stack = x(d.t) - prev < 14 ? (stack + 1) % 3 : 0; prev = x(d.t);
    over.push(`<g ${tip(`${clock(d.t)}  ${names[d.player]}`, d.cause)}>${cross(x(d.t), y0 - 9 - stack * 13, narrow ? 4.5 : 5.5, i)}</g>`);
  });

  // Invisible strips that show the value under the pointer.
  let probe = "", at = 0;
  for (let X = start; X < end; X += 8) {
    const t = ((X - start) / (end - start)) * run.length;
    while (at + 1 < run.health.length && run.health[at + 1].t <= t) at++;
    const p = run.health[at];
    probe += `<g class="hit" ${tip(`${clock(p.t)}  Group health ${Math.round(p.h)}%`)}><rect x="${f1(X)}" y="${top}" width="8" height="${y0 - top}" fill="transparent"/><line x1="${f1(X)}" x2="${f1(X)}" y1="${top}" y2="${y0}"/></g>`;
  }
  return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(`Group health over ${clock(run.length)}, with ${run.deaths.length} deaths.`)}"><g filter="url(#wax2)">${out.join("")}</g>${probe}<g filter="url(#wax2)">${over.join("")}</g></svg>`;
}
