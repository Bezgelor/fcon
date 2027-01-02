import type { Band, Bands } from "./bands.ts";
import type { Armor, Open } from "./openings.ts";
import { cross, esc, f1, hand, hatch, INK, PAPER, shaky, stroke, type Point } from "./pencil.ts";

/** What can be drawn over time, and how the page calls it. */
export const OVER = { damage: "Damage", healing: "Healing", taken: "Damage taken" } as const;
export type Over = keyof typeof OVER;
/**
 * One fight over time. Every list of numbers has one for each step of `step` seconds, from the pull on.
 * In a crowd, only those we draw have lines of their own. `everyone` has them all.
 */
export interface Curves { start: number; length: number; step: number; everyone: Record<Over, number[]>; players: ({ player: number } & Record<Over, number[]>)[]; abilities: Curve[]; /** Buffs and debuffs. Missing when the server doesn't record them, and in runs from before we kept them. */ bands?: Band[]; /** Moments of Opportunity and interrupt armor, when the server records them. */ open?: Open[]; armor?: Armor[] }
/** One ability of one player. `n` begins at step `from`, and there's nothing before or after. */
export interface Curve { player: number; kind: Over; ability: string; /** Who it came from, for damage taken. */ by?: string; total: number; from: number; n: number[] }

/** A fight has at most this many steps. When it gets longer, the steps do, too: one second, then two, four, and so on. */
export const STEPS = 240;
/** Collects one fight's numbers while it goes on. */
export class Tape {
  private step = 1;
  private readonly rows = new Map<string, Omit<Curve, "total" | "from">>();
  /** `t` is in seconds from the pull. */
  add(kind: Over, player: number, ability: string, by: string | undefined, t: number, n: number): void {
    if (!n) return;
    while (t >= this.step * STEPS) this.wider();
    const k = `${kind}|${player}|${by ?? ""}|${ability}`, i = Math.max(0, Math.floor(t / this.step));
    let r = this.rows.get(k);
    if (!r) this.rows.set(k, (r = { player, kind, ability, ...(by === undefined ? {} : { by }), n: [] }));
    while (r.n.length <= i) r.n.push(0);
    r.n[i] += n;
  }
  private wider(): void { this.step *= 2; for (const r of this.rows.values()) r.n = halve(r.n); }
  curves(start: number, length: number, who: number[], held?: Bands): Curves {
    // Both are drawn below each other, so they need the same steps.
    if (held) while (this.step < held.fit(length)) this.wider();
    const bands = held?.over(length, this.step, who);
    const size = Math.max(1, Math.ceil(length / this.step), ...[...this.rows.values()].map((r) => r.n.length)), none = (): Record<Over, number[]> => ({ damage: Array(size).fill(0), healing: Array(size).fill(0), taken: Array(size).fill(0) });
    const everyone = none(), players = who.map((player) => ({ player, ...none() })), abilities: Curve[] = [];
    for (const r of this.rows.values()) {
      const own = players.find((p) => p.player === r.player), from = r.n.findIndex(Boolean);
      r.n.forEach((n, i) => { everyone[r.kind][i] += n; if (own) own[r.kind][i] += n; });
      if (own) abilities.push({ ...r, total: sum(r.n), from, n: r.n.slice(from) });
    }
    return { start, length, step: this.step, everyone, players, abilities: abilities.sort((a, b) => b.total - a.total), ...(bands ? { bands } : {}) };
  }
}
export const halve = (l: number[]) => Array.from({ length: Math.ceil(l.length / 2) }, (_, i) => l[2 * i] + (l[2 * i + 1] ?? 0));
export const sum = (l: number[]): number => l.reduce((a, b) => a + b, 0);
/** An ability's numbers for the whole fight, like everybody else's. */
export const full = (c: Curve, size: number): number[] => Array.from({ length: size }, (_, i) => c.n[i - c.from] ?? 0);

/** Single hits make a line nobody can read, so each point takes in this many seconds around it. What's closest counts the most. */
const AROUND = 5;
/** For each step, how much a second. */
export function rates(n: number[], step: number, length: number): number[] {
  const wide = Math.max(1, Math.round(AROUND / step)) >> 1;
  return n.map((_, i) => {
    let all = 0, time = 0;
    for (let k = Math.max(0, i - wide); k <= Math.min(n.length - 1, i + wide); k++) { const much = wide + 1 - Math.abs(i - k); all += n[k] * much; time += Math.max(step / 10, Math.min(length, (k + 1) * step) - k * step) * much; }
    return all / time;
  });
}
/** What happened between two moments, in seconds from the pull. Both are on a step. */
export const between = (n: number[], step: number, a: number, b: number): number => sum(n.slice(Math.round(a / step), Math.ceil(b / step - 1e-9)));

export interface LaneOptions { length: number; /** The value at the top. Lanes that are compared share one. */ top: number; color: string; seed: number; /** Deaths, in seconds from the pull. */ deaths?: number[]; /** When the boss was open. */ open?: [number, number][]; /** Something that only jumps, from one point to the next: no rounding, and no point left out. */ steps?: true }
/** One line over the whole fight, rubbed in below. `points` are [seconds, value]. */
export function lane(points: [number, number][], w: number, h: number, o: LaneOptions): string {
  const x = (t: number) => 1 + (Math.min(t, o.length) / Math.max(1, o.length)) * (w - 2), y0 = h - 5, y = (v: number) => y0 - (Math.min(v, o.top) / Math.max(1e-9, o.top)) * (y0 - 5), out: string[] = [];
  out.push(stroke(shaky([[1, y0], [w / 3, y0 + 0.6], [(w * 2) / 3, y0 - 0.6], [w - 1, y0]], o.seed, 1), INK, 1.3, 'opacity="0.55"'));
  for (const [a, b] of o.open ?? []) { const l = x(a), r = Math.max(l + 2, x(b)); out.push(`<path d="M${f1(l)} 1L${f1(r)} 1L${f1(r)} ${f1(y0)}L${f1(l)} ${f1(y0)}Z" fill="var(--o)" opacity="0.24"/>`); }
  if (points.some((p) => p[1] > 0)) {
    // One point every few pixels, the highest of each, so a short peak isn't lost.
    const every = o.steps ? 1 : Math.max(1, Math.ceil((points.length * 4) / w)), pts: Point[] = [];
    for (let i = 0; i < points.length; i += every) { const some = points.slice(i, i + every), best = some.reduce((a, b) => (b[1] > a[1] ? b : a)); pts.push([x(best[0]), y(best[1])]); }
    if (pts.length === 1) pts.push([x(o.length), pts[0][1]]);
    pts.unshift([1, pts[0][1]]); pts.push([x(o.length), pts.at(-1)![1]]);
    const line = o.steps ? `M${pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join("L")}` : shaky(pts, o.seed + 1, 0.8);
    out.push(hatch(`${line}L${f1(x(o.length))} ${f1(y0)}L1 ${f1(y0)}Z`, [1, 4, w - 1, y0], o.color, 6, o.seed + 2, 1.5, 0.5), stroke(line, o.color, 2));
  }
  for (const [i, t] of (o.deaths ?? []).entries()) out.push(cross(Math.max(6, Math.min(w - 6, x(t))), y0 - 7, 4.6, o.seed + i, "var(--foe)", 3));
  return `<svg class="wx" width="${w}" height="${h}" aria-hidden="true">${out.join("")}</svg>`;
}
/** Two fights, or two players, on one scale. Each line ends where its fight did. */
export function twin(lines: [number, number][][], ends: number[], w: number, h: number, o: { length: number; top: number; colors: string[]; seed: number; deaths: number[][] }): string {
  const x = (t: number) => 1 + (Math.min(t, o.length) / Math.max(1, o.length)) * (w - 2), y0 = h - 5, y = (v: number) => y0 - (Math.min(v, o.top) / Math.max(1e-9, o.top)) * (y0 - 5);
  const out = [stroke(shaky([[1, y0], [w / 3, y0 + 0.6], [(w * 2) / 3, y0 - 0.6], [w - 1, y0]], o.seed, 1), INK, 1.3, 'opacity="0.55"')];
  lines.forEach((points, k) => {
    const end = x(ends[k]);
    if (points.some((p) => p[1] > 0)) {
      const pts = points.map(([t, v]): Point => [x(Math.min(t, ends[k])), y(v)]);
      pts.unshift([1, pts[0][1]]); pts.push([end, pts.at(-1)![1]]);
      const line = shaky(pts, o.seed + 1 + k, 0.8);
      if (!k) out.push(hatch(`${line}L${f1(end)} ${f1(y0)}L1 ${f1(y0)}Z`, [1, 4, w - 1, y0], o.colors[k], 7, o.seed + 2, 1.4, 0.35));
      out.push(stroke(line, o.colors[k], 2.4));
    }
    if (end < w - 3) out.push(stroke(`M${f1(end)} 6L${f1(end)} ${f1(y0)}`, o.colors[k], 1.8, 'stroke-dasharray="1 5"'));
    for (const [i, t] of o.deaths[k].entries()) out.push(cross(Math.max(6, Math.min(w - 6, x(t))), y0 - 7 - k * 11, 4.6, o.seed + i + k * 31, o.colors[k], 3));
  });
  return `<svg class="wx" width="${w}" height="${h}" aria-hidden="true">${out.join("")}</svg>`;
}
/** The minutes and seconds under the lanes. */
export function ruler(w: number, length: number): string {
  const step = [5, 10, 15, 30, 60, 120, 300, 600].find((s) => (s / length) * w > 62) ?? 1200;
  let out = "";
  for (let t = 0; t <= length; t += step) {
    const x = 1 + (t / length) * (w - 2), at = x > w - 24 ? "end" : t ? "middle" : "start";
    out += stroke(`M${f1(x)} 1L${f1(x)} 7`, INK, 1.8) + `<text x="${f1(x)}" y="25" text-anchor="${at}" ${hand} font-size="20" fill="${INK}" stroke="${PAPER}" stroke-width="3" paint-order="stroke">${esc(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`)}</text>`;
  }
  return `<svg width="${w}" height="30" aria-hidden="true">${out}</svg>`;
}
