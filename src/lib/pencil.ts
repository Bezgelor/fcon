/** Grease pencil. Every wobble comes from a seed, so a drawing looks the same each time it's drawn. All functions return SVG text. */

export type Point = [number, number];
export const INK = "var(--ink)", BLUE = "var(--a)", RED = "var(--foe)", PEN = "var(--pen)", OCHRE = "var(--o)", PAPER = "var(--map)";

export const esc = (s: string | number): string => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const f1 = (n: number): string => n.toFixed(1);
export const tip = (...lines: string[]): string => `data-tip="${esc(lines.join("\n"))}"`;

/** Clip shapes need an id. The server and the browser each use their own prefix, so theirs never meet on one page. */
export const ids = { prefix: "s", n: 0 };
const nextId = () => ids.prefix + (ids.n = (ids.n + 1) % 1e6);

export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A smooth curve through a few points, sampled. */
export function curve(p: Point[], steps = 14): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], d = p[i + 2] ?? c;
    for (let j = 0; j < steps; j++) {
      const t = j / steps, u = t * t, v = u * t;
      const at = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * v);
      out.push([at(0), at(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

/** Path data for a slightly unsteady line through points. */
export function shaky(pts: Point[], seed: number, amp = 1): string {
  const g = rng(seed), q = pts.map(([x, y]): Point => [x + (g() - 0.5) * amp, y + (g() - 0.5) * amp * 1.6]);
  let d = `M${f1(q[0][0])} ${f1(q[0][1])}`;
  for (let i = 1; i < q.length - 1; i++) d += `Q${f1(q[i][0])} ${f1(q[i][1])} ${f1((q[i][0] + q[i + 1][0]) / 2)} ${f1((q[i][1] + q[i + 1][1]) / 2)}`;
  const z = q[q.length - 1];
  return d + `L${f1(z[0])} ${f1(z[1])}`;
}

/** Where a group of numbers lies: a shaded box for the middle half, a line for the middle one, and a cross for the best. All from 0 to 1. */
export function spread(w: number, [low, middle, high, best]: number[], color: string, seed: number): string {
  const H = 30, x = (v: number) => 4 + v * (w - 12), a = x(low), b = Math.max(a + 3, x(high)), box = shaky([[a, 6], [b, 5], [b, 5.5], [b, 24], [b, 24.5], [a, 25], [a, 24.5], [a, 6]], seed, 1);
  return `<svg width="${w}" height="${H}" aria-hidden="true">${stroke(shaky([[x(0), 15], [x(0.5), 15.6], [x(1), 15]], seed + 1, 1), "var(--dim)", 1, 'opacity="0.5"')}${hatch(box, [a, 5, b, 25], color, 5, seed + 2, 1.8, 0.7)}${stroke(box, color, 1.8)}${stroke(`M${f1(x(middle))} 2L${f1(x(middle))} 28`, INK, 3)}${cross(x(best), 15, 4.5, seed + 3, color, 2.6)}</svg>`;
}
export const stroke = (d: string, color: string, width: number, extra = ""): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

/** Rubs slanted strokes into a closed shape. */
export function hatch(shape: string, box: [number, number, number, number], color: string, gap: number, seed: number, width = 2, opacity = 0.85): string {
  const [x0, y0, x1, y1] = box, id = nextId(), g = rng(seed), j = () => (g() - 0.5) * gap * 0.6, h = y1 - y0;
  let d = "";
  for (let x = x0 - h * 0.6; x < x1; x += gap) d += `M${f1(x + j())} ${f1(y1 + 2)}L${f1(x + h * 0.6 + j())} ${f1(y0 - 2)}`;
  return `<clipPath id="${id}"><path d="${shape}"/></clipPath><g clip-path="url(#${id})">${stroke(d, color, width, `opacity="${opacity}"`)}</g>`;
}

/** The same, but only below a line, for a boss's health left. */
export function hatchBelow(shape: string, y: number, color: string): string {
  const id = nextId();
  return `<clipPath id="${id}"><rect x="-75" y="${f1(y)}" width="150" height="160"/></clipPath><g clip-path="url(#${id})">${hatch(shape, [-72, -78, 72, 60], color, 5.4, 9, 3, 0.7)}</g>`;
}

export const hand = `font-family="Covered By Your Grace,Gochi Hand,cursive"`;
export const print = `font-family="Saira Semi Condensed,Arial Narrow,sans-serif"`;

/** Handwriting with a paper-colored edge, so it stays readable on top of lines. */
export function write(x: number, y: number, text: string, size: number, o: { color?: string; anchor?: string; turn?: number } = {}): string {
  return `<text x="${f1(x)}" y="${f1(y)}" ${hand} font-size="${size}" fill="${o.color ?? PEN}" text-anchor="${o.anchor ?? "start"}" stroke="${PAPER}" stroke-width="6" stroke-linejoin="round" paint-order="stroke" transform="rotate(${o.turn ?? -3} ${f1(x)} ${f1(y)})">${esc(text)}</text>`;
}

export function cross(x: number, y: number, r: number, seed: number, color = RED, width = 3.4): string {
  const g = rng(seed), j = () => (g() - 0.5) * r * 0.5;
  return stroke(`M${f1(x - r + j())} ${f1(y - r + j())}L${f1(x + r + j())} ${f1(y + r + j())}M${f1(x + r + j())} ${f1(y - r + j())}L${f1(x - r + j())} ${f1(y + r + j())}`, color, width);
}

/** A loose loop around something worth noticing. */
export const loop = (cx: number, cy: number, rx: number, ry: number): string =>
  stroke(`M${f1(cx - rx * 0.7)} ${f1(cy - ry * 0.75)}C${f1(cx - rx * 0.1)} ${f1(cy - ry * 1.35)} ${f1(cx + rx * 1.15)} ${f1(cy - ry * 1.05)} ${f1(cx + rx)} ${f1(cy + ry * 0.1)}C${f1(cx + rx * 0.85)} ${f1(cy + ry * 1.2)} ${f1(cx - rx * 0.8)} ${f1(cy + ry * 1.25)} ${f1(cx - rx)} ${f1(cy + ry * 0.15)}C${f1(cx - rx * 1.1)} ${f1(cy - ry * 0.6)} ${f1(cx - rx * 0.35)} ${f1(cy - ry * 1.2)} ${f1(cx + rx * 0.35)} ${f1(cy - ry * 1.12)}`, PEN, 2.6);

/** A number in a drawn circle. "1-4" gets a wider one. */
export function badge(x: number, y: number, text: string, on: boolean): string {
  const w = 1 + Math.max(0, text.length - 1) * 0.28;
  return `<g transform="translate(${f1(x)} ${f1(y)})"><path transform="scale(${w} 1)" d="M-3-15C10-19 18-6 15 4C11 17-9 18-15 5C-19-6-10-16 4-15" fill="${on ? PEN : PAPER}" stroke="${on ? PEN : INK}" stroke-width="2.4" stroke-linecap="round"/><text text-anchor="middle" y="9" ${hand} font-size="${text.length > 2 ? 24 : 27}" fill="${on ? PAPER : INK}">${esc(text)}</text></g>`;
}

/** A fat attack arrow along a curve: shaded when it got through, hollow against a red line when it didn't. */
export function arrow(points: Point[], width: number, won: boolean, seed: number): string {
  const c = curve(points), n = c.length, g = rng(seed), headLength = width * 1.85;
  let run = 0;
  const len = c.map((q, i) => (i ? (run += Math.hypot(q[0] - c[i - 1][0], q[1] - c[i - 1][1])) : 0));
  const neck = len.findIndex((v) => v > run - headLength);
  const left: Point[] = [], right: Point[] = [];
  for (let i = 0; i <= neck; i += 4) {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dx = (b[0] - a[0]) / l, dy = (b[1] - a[1]) / l, w = width * (0.33 + (0.17 * i) / neck) + (g() - 0.5) * 1.6;
    left.push([c[i][0] - dy * w, c[i][1] + dx * w]); right.push([c[i][0] + dy * w, c[i][1] - dx * w]);
  }
  const e = c[neck], t = c[n - 1], l = Math.hypot(t[0] - e[0], t[1] - e[1]), dx = (t[0] - e[0]) / l, dy = (t[1] - e[1]) / l, hw = width * 0.88;
  const barb = (s: number): Point => [e[0] - dy * hw * s - dx * 4, e[1] + dx * hw * s - dy * 4], b1 = barb(1), b2 = barb(-1), notch = c[Math.min(3, n - 1)];
  const side = (a: Point[]) => a.map((q, i) => (i === 0 ? "" : i < a.length - 1 ? `Q${f1(q[0])} ${f1(q[1])} ${f1((q[0] + a[i + 1][0]) / 2)} ${f1((q[1] + a[i + 1][1]) / 2)}` : `L${f1(q[0])} ${f1(q[1])}`)).join("");
  const p = (q: Point) => `${f1(q[0])} ${f1(q[1])}`, back = right.slice().reverse();
  const d = `M${p(left[0])}${side(left)}L${p(b1)}L${p(t)}L${p(b2)}L${p(back[0])}${side(back)}L${p(notch)}Z`;
  const all = [...left, ...right, b1, b2, t], xs = all.map((q) => q[0]), ys = all.map((q) => q[1]);
  const inside = won ? hatch(d, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], BLUE, 6.5, seed, 3) : "";
  const wall = won ? "" : stroke(`M${f1(t[0] + dx * 7 - dy * width * 1.1)} ${f1(t[1] + dy * 7 + dx * width * 1.1)}Q${f1(t[0] + dx * 11)} ${f1(t[1] + dy * 11)} ${f1(t[0] + dx * 6 + dy * width * 1.1)} ${f1(t[1] + dy * 6 - dx * width * 1.1)}`, RED, 6.5);
  return `<path d="${d}" fill="${PAPER}" fill-opacity="0.75"/>${inside}${stroke(d, BLUE, 3.4)}${wall}`;
}

/** The small arrow used in lists. */
export function smallArrow(won: boolean, seed: number): string {
  const g = rng(seed + 1), j = () => (g() - 0.5) * 1.8, k = won ? 17 : 15, e = won ? 29 : 25;
  const d = `M2 ${f1(7 + j())}L${k} ${f1(7 + j())}L${k} ${f1(2 + j())}L${e} ${f1(11 + j())}L${k} ${f1(20 + j())}L${k} ${f1(15 + j())}L2 ${f1(15 + j())}L5 11Z`;
  return `<svg width="34" height="22" viewBox="0 0 34 22" aria-hidden="true">${won ? hatch(d, [0, 1, 30, 21], BLUE, 3.4, seed, 2, 0.9) : ""}${stroke(d, BLUE, 1.9)}${won ? "" : stroke(`M${f1(30 + j())} 2L${f1(30 + j())} 20`, RED, 3.6)}</svg>`;
}

/** A bar rubbed in with the side of the pencil. Its length is the true share, 0 to 1. */
export function bar(width: number, share: number, text: string, color: string, seed: number, room = 58): string {
  const v = Math.max(2, Math.max(0, width - room) * share), g = rng(seed + 3), j = () => (g() - 0.5) * 2.4;
  const d = `M1 ${f1(5 + j())}Q${f1(v / 2)} ${f1(4 + j())} ${f1(v)} ${f1(5 + j())}L${f1(v + j())} ${f1(21 + j())}Q${f1(v / 2)} ${f1(22 + j())} 1 ${f1(21 + j())}Z`;
  return `<svg class="wx" width="${width}" height="27">${hatch(d, [0, 3, v, 23], color, 5, seed + 1, 2.8, 0.8)}${stroke(d, color, 2)}<text x="${f1(v + 9)}" y="21" ${hand} font-size="23" fill="${INK}">${esc(text)}</text></svg>`;
}

/** Tally marks in fives. */
export function tally(width: number, n: number, color: string): string {
  const step = 44, per = Math.max(1, Math.floor((width - 4) / step)), rows = Math.max(1, Math.ceil(Math.ceil(n / 5) / per)), g = rng(n + 5), j = () => (g() - 0.5) * 3.4;
  let d = "";
  for (let i = 0; i < n; i++) {
    const q = Math.floor(i / 5), x = 4 + (q % per) * step, y = 4 + Math.floor(q / per) * 34, m = i % 5;
    d += m < 4 ? `M${f1(x + m * 8 + j())} ${f1(y + j())}L${f1(x + m * 8 + j())} ${f1(y + 25 + j())}` : `M${f1(x - 5 + j())} ${f1(y + 20 + j())}L${f1(x + 30 + j())} ${f1(y + 4 + j())}`;
  }
  return `<svg class="wx" width="${width}" height="${rows * 34 + 2}" role="img" aria-label="${n}">${n ? stroke(d, color, 3) : `<text x="2" y="25" ${hand} font-size="25" fill="${INK}">none</text>`}</svg>`;
}

/** Two filters that make strokes look like wax on paper: a coarse one for shapes, a gentle one for writing. One copy a page. */
export const filters = `<svg width="0" height="0" class="defs" aria-hidden="true"><filter id="wax" x="-4%" y="-4%" width="108%" height="108%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="d"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 5.5 0 0 0 -1.55" result="g"/><feComposite in="d" in2="g" operator="in"/></filter><filter id="wax2" x="-4%" y="-4%" width="108%" height="108%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.3" xChannelSelector="R" yChannelSelector="G" result="d"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 4 0 0 0 -.62" result="g"/><feComposite in="d" in2="g" operator="in"/></filter></svg>`;
