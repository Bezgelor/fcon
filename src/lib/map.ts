import { arrow, badge, BLUE, cross, curve, esc, f1, INK, PAPER, print, rng, shaky, stroke, tip, write, type Point } from "./pencil.ts";
import { boss, struck } from "./doodles.ts";
import { bossNote, clock, labels, outcome } from "./words.ts";
import type { Run } from "./types.ts";

/**
 * A field map is a drawing of a place, not a survey. Someone lays it out once, in three shapes: wide, middle, and phone.
 * Attempts, deaths, and falls come from the run. A place that isn't in PLACES gets the health graph alone.
 */
interface Side { arrow: Point[]; badge: Point; crosses: Point }
interface Stop { at: Point; name: number; note: Point; lost: Side; won: Side }
interface Layout { w: number; h: number; scale: number; start: Point; trail: Point[]; stops: Stop[]; /** Where a fall goes, for the way to each boss. */ pits: { at: Point; text: Point }[] }
interface Place { bosses: string[]; layouts: Record<"wide" | "middle" | "phone", Layout> }

const PLACES: Record<string, Place> = {
  "Stormtalon's Lair": {
    bosses: ["Blade-Wind the Invoker", "Aethros", "Stormtalon"],
    layouts: {
      wide: {
        w: 1160, h: 610, scale: 1.12, start: [66, 545], trail: [[66, 545], [190, 440], [336, 398], [452, 440], [520, 380], [655, 262], [800, 290], [985, 370]],
        stops: [
          { at: [336, 398], name: 84, note: [322, 578], lost: { arrow: [[92, 500], [98, 400], [140, 345], [222, 356]], badge: [102, 404], crosses: [104, 300] }, won: { arrow: [[118, 556], [200, 560], [262, 520], [292, 470]], badge: [182, 548], crosses: [336, 480] } },
          { at: [655, 262], name: 68, note: [500, 398], lost: { arrow: [[424, 306], [462, 224], [524, 196], [590, 218]], badge: [454, 240], crosses: [606, 146] }, won: { arrow: [[412, 372], [462, 322], [520, 284], [574, 266]], badge: [482, 306], crosses: [560, 336] } },
          { at: [985, 370], name: 76, note: [846, 560], lost: { arrow: [[735, 222], [790, 160], [850, 180], [886, 258]], badge: [786, 170], crosses: [800, 122] }, won: { arrow: [[722, 330], [762, 430], [832, 474], [908, 430]], badge: [772, 444], crosses: [925, 484] } },
        ],
        pits: [{ at: [250, 440], text: [196, 480] }, { at: [512, 498], text: [560, 520] }, { at: [800, 340], text: [838, 350] }],
      },
      middle: {
        w: 728, h: 850, scale: 1.08, start: [56, 372], trail: [[56, 372], [150, 370], [306, 340], [410, 300], [480, 360], [580, 470], [430, 590], [226, 700]],
        stops: [
          { at: [306, 340], name: 84, note: [206, 514], lost: { arrow: [[70, 322], [74, 240], [116, 212], [182, 250]], badge: [74, 268], crosses: [56, 182] }, won: { arrow: [[72, 414], [120, 462], [184, 456], [224, 408]], badge: [118, 452], crosses: [268, 452] } },
          { at: [580, 470], name: 68, note: [588, 588], lost: { arrow: [[414, 344], [462, 312], [520, 314], [556, 360]], badge: [462, 316], crosses: [596, 346] }, won: { arrow: [[352, 360], [400, 392], [440, 412], [488, 440]], badge: [402, 390], crosses: [452, 482] } },
          { at: [226, 700], name: 76, note: [60, 826], lost: { arrow: [[492, 536], [430, 558], [372, 574], [312, 622]], badge: [418, 563], crosses: [372, 662] }, won: { arrow: [[566, 556], [548, 668], [450, 748], [322, 722]], badge: [540, 668], crosses: [318, 772] } },
        ],
        pits: [{ at: [160, 330], text: [120, 300] }, { at: [470, 262], text: [512, 270] }, { at: [440, 640], text: [380, 610] }],
      },
      phone: {
        w: 390, h: 960, scale: 0.86, start: [34, 300], trail: [[34, 300], [140, 330], [272, 340], [290, 440], [210, 500], [112, 560], [150, 680], [272, 812]],
        stops: [
          { at: [272, 340], name: 84, note: [20, 446], lost: { arrow: [[44, 264], [84, 226], [140, 226], [200, 276]], badge: [82, 232], crosses: [28, 196] }, won: { arrow: [[38, 334], [66, 394], [136, 412], [206, 380]], badge: [64, 390], crosses: [226, 424] } },
          { at: [112, 560], name: 68, note: [184, 602], lost: { arrow: [[168, 478], [100, 464], [38, 494], [50, 552]], badge: [66, 474], crosses: [28, 616] }, won: { arrow: [[256, 414], [240, 462], [212, 496], [176, 524]], badge: [247, 452], crosses: [196, 556] } },
          { at: [272, 812], name: 76, note: [40, 926], lost: { arrow: [[146, 624], [176, 648], [196, 674], [208, 708]], badge: [172, 646], crosses: [240, 688] }, won: { arrow: [[72, 634], [50, 720], [92, 806], [192, 828]], badge: [56, 730], crosses: [172, 880] } },
        ],
        pits: [{ at: [150, 300], text: [100, 340] }, { at: [330, 478], text: [262, 522] }, { at: [330, 640], text: [262, 612] }],
      },
    },
  },
};
export const hasMap = (run: Run): boolean => run.place in PLACES && run.attempts.every((a) => PLACES[run.place].bosses.includes(a.boss));

/* The printed sheet underneath: contour lines of an invented landscape with a valley along the trail. */
const sheets = new Map<string, string>();
function contours(key: string, L: Layout): string {
  const known = sheets.get(key);
  if (known) return known;
  const step = 8, r = rng(77), N = 64, v = Array.from({ length: N * N }, r), ease = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const X = Math.floor(x), Y = Math.floor(y), a = ease(x - X), b = ease(y - Y), q = (i: number, j: number) => v[((Y + j) % N) * N + ((X + i) % N)];
    return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b;
  };
  const trail = curve(L.trail, 8), cw = Math.ceil(L.w / step) + 1, ch = Math.ceil(L.h / step) + 1, s = (L.w / 1160) * 0.5 + 0.5, F: number[] = [];
  const near = (list: Point[], x: number, y: number) => Math.min(...list.map((q) => Math.hypot(q[0] - x, q[1] - y)));
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const x = i * step, y = j * step, dt = near(trail, x, y), dc = near(L.stops.map((c) => c.at), x, y);
    F.push(noise(x / 170 / s + 3, y / 170 / s + 7) * 0.8 + noise(x / 64 / s, y / 64 / s) * 0.22 + 0.5 * (1 - Math.exp(-(dt * dt) / (2 * (78 * s) ** 2))) - 0.24 * Math.exp(-((dc / (96 * s)) ** 2)));
  }
  let thin = "", bold = "";
  for (let n = 0; n < 22; n++) {
    const z = -0.35 + n * 0.082, cut = (u: number, w: number) => (z - u) / (w - u);
    let d = "";
    for (let j = 0; j < ch - 1; j++) for (let i = 0; i < cw - 1; i++) {
      const a = F[j * cw + i], b = F[j * cw + i + 1], c = F[(j + 1) * cw + i + 1], e = F[(j + 1) * cw + i], p: Point[] = [];
      if (a > z !== b > z) p.push([i + cut(a, b), j]);
      if (b > z !== c > z) p.push([i + 1, j + cut(b, c)]);
      if (e > z !== c > z) p.push([i + cut(e, c), j + 1]);
      if (a > z !== e > z) p.push([i, j + cut(a, e)]);
      for (let q = 0; q + 1 < p.length; q += 2) d += `M${f1(p[q][0] * step)} ${f1(p[q][1] * step)}L${f1(p[q + 1][0] * step)} ${f1(p[q + 1][1] * step)}`;
    }
    if (n % 4 === 1) bold += d; else thin += d;
  }
  let out = stroke(thin, "var(--cont)", 1, 'opacity="0.42"') + stroke(bold, "var(--cont)", 1.9, 'opacity="0.5"');
  const gap = L.w < 500 ? 78 : 97, num = (x: number, y: number, n: number) => `<text x="${f1(x)}" y="${f1(y)}" font-size="13" fill="var(--dim)" ${print}>${n}</text>`;
  for (let x = gap / 2, i = 41; x < L.w; x += gap, i++) out += `<path d="M${x} 0V${L.h}" stroke="var(--grid)"/>${x < L.w - 30 ? num(x + 4, L.h - 7, i) : ""}`;
  for (let y = gap * 0.6, i = 88; y < L.h - 10; y += gap, i--) out += `<path d="M0 ${f1(y)}H${L.w}" stroke="var(--grid)"/>${num(L.w - 19, y - 4, i)}`;
  sheets.set(key, out);
  return out;
}

export interface MapOptions { selected?: number; /** Makes each arrow a link to its attempt. */ link?: (attempt: number) => string }

export function map(run: Run, w: number, o: MapOptions = {}): string {
  const place = PLACES[run.place], key = w >= 900 ? "wide" : w >= 560 ? "middle" : "phone", L = place.layouts[key], phone = key === "phone", size = phone ? 23 : 29, names = labels(run), out: string[] = [];
  let step = 0;
  const layer = (shapes: string, words = "") => out.push(`<g class="ink i${step++}"><g filter="url(#wax)">${shapes}</g>${words ? `<g filter="url(#wax2)" pointer-events="none">${words}</g>` : ""}</g>`);

  const path = curve(L.trail, 10), [sx, sy] = L.start;
  layer(stroke(shaky(path.filter((_, i) => i % 3 === 0 || i === path.length - 1), 4, 2), BLUE, 2.6, 'stroke-dasharray="3 9"')
    + `<g transform="translate(${sx} ${sy})"><path d="M0 0V-34M0-34C10-40 16-28 27-33V-17C16-12 10-24 0-18" fill="${BLUE}" fill-opacity="0.35" stroke="${BLUE}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></g>`,
    write(sx - (phone ? 18 : 14), sy + (phone ? 22 : 27), "start", phone ? 22 : 26, { color: BLUE }));
  layer(place.bosses.map((b, i) => `<g transform="translate(${L.stops[i].at.join(" ")}) scale(${L.scale})">${boss(b)}</g>`).join(""));

  const fallsOn = (leg: number) => run.deaths.filter((d) => d.by === "The ground" && legOf(run, place, d.t) === leg);
  place.bosses.forEach((name, b) => {
    const stop = L.stops[b], tries = run.attempts.map((a, i) => ({ a, i })).filter((t) => t.a.boss === name), falls = fallsOn(b);
    if (falls.length) {
      const { at: [px, py], text } = L.pits[b], said = falls.length > 1 ? `${falls.length} falls` : "fell";
      const hole = `<ellipse cx="${px}" cy="${py}" rx="31" ry="17" fill="${INK}" fill-opacity="0.22"/>${stroke(`M${px - 31} ${py}C${px - 28} ${py - 22} ${px + 28} ${py - 22} ${px + 31} ${py}C${px + 26} ${py + 22} ${px - 26} ${py + 22} ${px - 32} ${py + 2}M${px - 20} ${py - 12}L${px - 14} ${py - 2}M${px - 9} ${py - 15}L${px - 6} ${py - 4}M${px + 4} ${py - 16}L${px + 3} ${py - 5}M${px + 17} ${py - 13}L${px + 12} ${py - 3}`, INK, 2.6)}`;
      layer(`<g ${tip(...falls.map((d) => `${clock(d.t)}  ${names[d.player]}. ${d.cause}`))}>${hole}${cross(px, py + 6, 8, 3)}</g>`,
        write(text[0], text[1], said, phone ? 23 : size));
    }
    for (const won of [false, true]) {
      const set = tries.filter((t) => t.a.won === won && !t.a.going);
      if (!set.length) continue;
      const side = won ? stop.won : stop.lost, first = set[0].i + 1, last = set[set.length - 1], text = first === last.i + 1 ? String(first) : `${first}-${last.i + 1}`, g = rng(last.i * 7 + 2);
      const deaths = run.deaths.filter((d) => set.some((t) => t.i === d.attempt)), shown = deaths.length > 6 ? 4 : deaths.length, gap = phone ? 21 : 25;
      const about = tip(...set.map((t) => `Attempt ${t.i + 1}: ${outcome(t.a).toLowerCase()} after ${clock(t.a.length)}`));
      const body = `<g ${about}>${arrow(side.arrow, phone ? 21 : 30, won, first + 19)}</g>`;
      layer((o.link ? `<a href="${esc(o.link(last.i))}" data-soft aria-label="${esc(name)}, attempt ${last.a.no}">${body}</a>` : body)
        + deaths.slice(0, shown).map((d, q) => `<g ${tip(`${clock(d.t)}  ${names[d.player]}`, d.cause)}>${cross(side.crosses[0] + q * gap + (g() - 0.5) * 4, side.crosses[1] + (g() - 0.5) * 9, phone ? 7 : 8.5, last.i * 9 + q)}</g>`).join(""),
        badge(side.badge[0], side.badge[1], text, set.some((t) => t.i === o.selected)) + (shown < deaths.length ? write(side.crosses[0] + shown * gap - 4, side.crosses[1] + 9, `+${deaths.length - shown}`, size) : ""));
    }
    // A fight that isn't over yet: a faint arrow on its way.
    const now = tries.find((t) => t.a.going);
    if (now) layer(`<g class="going" ${tip(`Attempt ${now.i + 1}: ${outcome(now.a).toLowerCase()} after ${clock(now.a.length)}`)}>${arrow(stop.won.arrow, phone ? 21 : 30, true, now.i + 20)}</g>`
      + run.deaths.filter((d) => d.attempt === now.i).slice(0, 6).map((d, q) => `<g ${tip(`${clock(d.t)}  ${names[d.player]}`, d.cause)}>${cross(stop.won.crosses[0] + q * (phone ? 21 : 25), stop.won.crosses[1], phone ? 7 : 8.5, now.i * 9 + q)}</g>`).join(""), badge(stop.won.badge[0], stop.won.badge[1], String(now.i + 1), now.i === o.selected));
    if (tries.length) layer(tries.some((t) => t.a.won) ? `<g transform="translate(${stop.at.join(" ")}) scale(${L.scale})">${struck}</g>` : "", write(stop.note[0], stop.note[1], bossNote(tries.map((t) => t.a)), size));
  });
  // Names stay in print, so they can always be read.
  const printed = place.bosses.map((b, i) => `<text x="${L.stops[i].at[0]}" y="${f1(L.stops[i].at[1] - L.stops[i].name * L.scale)}" text-anchor="middle" ${print} font-weight="700" font-size="${phone ? 17 : 20}" fill="${INK}" stroke="${PAPER}" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${esc(b)}</text>`).join("");
  const about = place.bosses.map((b) => { const t = run.attempts.filter((a) => a.boss === b); return t.length ? `${b}: ${bossNote(t)}` : `${b}: not fought.`; }).join(" ");
  return `<svg viewBox="0 0 ${L.w} ${L.h}" width="${w}" height="${f1((w * L.h) / L.w)}" role="img" aria-label="${esc(`Hand-drawn map of the run. ${about}`)}">${contours(run.place + key, L)}${out.join("")}${printed}</svg>`;
}

/** Which boss the group was on its way to at a given time. */
function legOf(run: Run, place: Place, t: number): number {
  const done = new Set(run.attempts.filter((a) => a.won && a.start + a.length <= t).map((a) => a.boss));
  const next = place.bosses.findIndex((b) => !done.has(b));
  return next < 0 ? place.bosses.length - 1 : next;
}
