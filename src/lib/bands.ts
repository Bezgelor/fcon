import { halve, STEPS } from "./curves.ts";
import { f1, INK, rng, shaky, stroke } from "./pencil.ts";
import type { Gave, Held } from "./types.ts";

/* Buffs and debuffs: who had which one, when, and from whom. Times are seconds from the pull. */

/** One buff or debuff over time: of a player, of the boss (`to`), of anybody in the group (`all`), or what one player (`giver`) put on somebody else. `n` begins at step `from` and has the seconds it was on in each step. */
export interface Band { ability: string; harmful?: true; player?: number; to?: string; all?: true; giver?: number; ally?: number; from: number; n: number[]; /** With `all`: the seconds of all players together. */ each?: number[] }
type Where = Pick<Band, "ability" | "harmful" | "player" | "to" | "all" | "giver" | "ally">;
interface Line { at: Where; /** How many copies there are right now: two players can keep up the same one. */ up: number; since: number; times: number; most: number; time: number; n: number[] }

/** One that's on somebody right now. */
export interface Aura { lines: [key: string, at: Where][]; stacks: number; ability: string; harmful?: true; /** While it's on, the boss is open. */ moment?: true }
/** Everywhere a buff counts. In a crowd, who gave what to which player would be too much. */
export function aura(ability: string, harmful: boolean, stacks: number, o: { player?: number; to?: string; giver?: number; crowd?: boolean }): Aura {
  const what: Where = { ability, ...(harmful ? { harmful: true as const } : {}) }, { player, to, giver } = o, lines: Where[] = player === undefined ? [{ ...what, to }] : [{ ...what, player }, { ...what, all: true }];
  if (giver !== undefined && giver !== player && !(o.crowd && player !== undefined)) lines.push({ ...what, giver, ...(player === undefined ? { to } : { ally: player }) });
  return { ability, ...(harmful ? { harmful: true as const } : {}), stacks, lines: lines.map((at) => [[at.player, at.to, at.all, at.giver, at.ally, at.harmful, ability].join("|"), at]) };
}

/** Collects one fight's buffs while it goes on. Like the graphs, a fight has at most so many steps, and when it gets longer, the steps do, too. */
export class Bands {
  private step = 1;
  private readonly lines = new Map<string, Line>();
  on(a: Aura, t: number): void {
    for (const [k, at] of a.lines) {
      let l = this.lines.get(k);
      if (!l) this.lines.set(k, (l = { at, up: 0, since: t, times: 0, most: 0, time: 0, n: [] }));
      if (!l.up++) l.since = t;
      l.times++; l.most = Math.max(l.most, a.stacks);
    }
  }
  /** It has another number of stacks now. */
  more(a: Aura): void { for (const [k] of a.lines) { const l = this.lines.get(k); if (l) l.most = Math.max(l.most, a.stacks); } }
  off(a: Aura, t: number): void { for (const [k] of a.lines) { const l = this.lines.get(k); if (l?.up && !--l.up) { this.fit(t); l.time += t - l.since; fill(l.n, this.step, l.since, t); } } }
  /** The steps it takes for a fight of this length, or longer ones if we have them already. */
  fit(length: number): number { while (this.lines.size && length > this.step * STEPS) this.wider(); return this.step; }
  private wider(): void { this.step *= 2; for (const l of this.lines.values()) l.n = halve(l.n); }

  /** Every line in steps of `step` seconds, as it stood at `t`. Only those `who` has room for, but `all` counts everyone. */
  over(t: number, step: number, who: number[]): Band[] {
    this.fit(t); while (this.step < step) this.wider();
    const now = (l: Line) => { const n = [...l.n]; if (l.up) fill(n, this.step, l.since, t); return n; }, drawn = new Set(who), together = new Map<string, number[]>(), out: Band[] = [], key = (at: Where) => `${at.harmful}|${at.ability}`;
    for (const l of this.lines.values()) if (l.at.player !== undefined) { const all = together.get(key(l.at)) ?? [], n = now(l); n.forEach((x, i) => { all[i] = (all[i] ?? 0) + (x ?? 0); }); together.set(key(l.at), all); }
    for (const l of this.lines.values()) {
      const one = l.at.player ?? l.at.giver;
      if (one !== undefined && !drawn.has(one)) continue;
      const n = Array.from(now(l), (x) => x ?? 0), from = n.findIndex(Boolean);
      if (from >= 0) out.push({ ...l.at, from, n: n.slice(from).map(cents), ...(l.at.all ? { each: Array.from(together.get(key(l.at))!, (x) => x ?? 0).slice(from).map(cents) } : {}) });
    }
    return out;
  }
  sums(t: number): { held: Held[]; gave: Gave[] } {
    const held: Held[] = [], gave: Gave[] = [];
    for (const { at, up, since, times, most, time } of this.lines.values()) {
      const { all, giver, ...rest } = at, x = { ...rest, n: times, time: cents(time + (up ? Math.max(0, t - since) : 0)), most };
      if (giver !== undefined) gave.push({ ...x, player: giver }); else if (!all) held.push(x);
    }
    return { held: held.sort(longest), gave: gave.sort(longest) };
  }
}
const longest = (a: { time: number }, b: { time: number }) => b.time - a.time, cents = (n: number) => Math.round(n * 100) / 100;
/** Puts the seconds between two moments into their steps. */
function fill(n: number[], step: number, a: number, b: number): void {
  for (let i = Math.floor(a / step); i * step < b; i++) { while (n.length <= i) n.push(0); n[i] += Math.min(b, (i + 1) * step) - Math.max(a, i * step); }
}

/** The steps as stretches of time. A step that's only partly on leans against its neighbor. */
export function stretches(n: number[], step: number, length: number): [number, number][] {
  const out: [number, number][] = [], add = (a: number, b: number) => { const last = out.at(-1); if (last && a - last[1] < 0.02) last[1] = b; else out.push([a, b]); };
  for (const [i, s] of n.entries()) {
    const a = i * step, b = Math.min(length, a + step);
    if (s <= 0.01 || b <= a) continue;
    if (s > (b - a) * 0.98) add(a, b);
    else if (n[i - 1] > 0.01) { if (n[i + 1] > 0.01) { add(a, a + s / 2); add(b - s / 2, b); } else add(a, a + s); }
    else add(b - s, b);
  }
  return out;
}
/** When it was on: a shaded bar for each stretch. */
export function strip(on: [number, number][], w: number, h: number, o: { length: number; color: string; seed: number }): string {
  const x = (t: number) => 1 + (Math.min(t, o.length) / Math.max(1, o.length)) * (w - 2), y0 = h - 5, top = 6, g = rng(o.seed), j = (k: number) => (g() - 0.5) * k;
  let edge = "", inside = "";
  for (const [a, b] of on) {
    const l = x(a), r = Math.max(l + 1.5, x(b)), slant = (y0 - top) * 0.5;
    edge += `M${f1(l)} ${f1(y0 + j(1))}L${f1(l + j(0.8))} ${f1(top + j(1.4))}Q${f1((l + r) / 2)} ${f1(top + j(2.4))} ${f1(r)} ${f1(top + j(1.4))}L${f1(r + j(0.8))} ${f1(y0 + j(1))}`;
    // Slanted strokes that stop at the bar's ends, so a short one needs no clip of its own.
    for (let p = l - slant + 3; p < r; p += 5.5) { const from = Math.max(l, p), to = Math.min(r, p + slant); if (to - from > 1) inside += `M${f1(from)} ${f1(y0 - ((from - p) / slant) * (y0 - top))}L${f1(to)} ${f1(y0 - ((to - p) / slant) * (y0 - top))}`; }
  }
  return `<svg class="wx" width="${w}" height="${h}" aria-hidden="true">${stroke(shaky([[1, y0], [w / 3, y0 + 0.6], [(w * 2) / 3, y0 - 0.6], [w - 1, y0]], o.seed, 1), INK, 1.3, 'opacity="0.55"')}${inside && stroke(inside, o.color, 1.7, 'opacity="0.6"')}${edge && stroke(edge, o.color, 1.8)}</svg>`;
}
