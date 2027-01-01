import type { Event } from "./build.ts";
import type { Attempt, Role, Run, Words } from "./types.ts";

/**
 * One fight, blow by blow, as small as it gets: [time, kind, from, to, ability, amount, critical]. Times are seconds from the start of the run.
 * From and to are places in `players`, or BOSS, or OTHER for anyone else.
 * d: a player's hit, t: a hit on a player, h: healing, m: a hit that missed a player, i: an interrupt, x: a death, u: up again.
 */
export type Blow = [t: number, kind: "d" | "t" | "h" | "m" | "i" | "x" | "u", from: number, to: number, ability: string, n: number, crit: 0 | 1];
/** Health at a moment: [player, percent] for each one, and the boss's, when it's known. */
export type Health = [t: number, kind: "H", of: [number, number][], boss: number | null];
export type Beat = Blow | Health;
export const BOSS = -1, OTHER = -2;
/** What a page needs to play one fight. `cast` is who's drawn: everyone in a group, a few in a crowd. */
export interface Reel1 { attempt: number; start: number; cast: number[]; beats: Beat[] }

/** With more players than this, we draw eight for their damage and four for their healing. */
export const SHOWN = 12;
export function cast(run: Run, a: Pick<Attempt, "damage" | "healing"> | undefined): number[] {
  const all = run.players.map((_, i) => i);
  if (!a || all.length <= SHOWN) return all.slice(0, SHOWN);
  const most = (l: number[], n: number, not: number[] = []) => all.filter((i) => !not.includes(i)).sort((x, y) => l[y] - l[x]).slice(0, n), hard = most(a.damage, 8);
  return [...hard, ...most(a.healing, SHOWN - 8, hard)];
}

/** Turns a stream into blows, one event after the other. It keeps the fight that's going on, or the last one. */
export class Film {
  beats: Beat[] = [];
  /** Only these players, when it's a crowd. Deaths and interrupts are kept for everyone. */
  only: Set<number> | undefined;
  private readonly slots: Map<string, number>;
  private readonly abilities: Map<number, string>;
  private readonly bosses = new Map<string, number>();
  private readonly going = new Set<number>();
  private told = 0;
  constructor(w?: Words) { this.slots = new Map(Object.entries(w?.slots ?? {})); this.abilities = new Map(Object.entries(w?.abilities ?? {}).map(([k, v]) => [Number(k), v])); }
  get on(): boolean { return this.going.size > 0; }
  /** What came since the last time somebody asked. */
  news(): Beat[] { const l = this.beats.slice(this.told); this.told = this.beats.length; return l; }

  push(e: Event): void {
    if (e.e === "player") { if (!this.slots.has(e.id)) this.slots.set(e.id, this.slots.size); return; }
    if (e.e === "ability") return void this.abilities.set(e.id, e.name);
    if (e.e === "pull") {
      if (!this.going.size) { this.beats = []; this.told = 0; this.bosses.clear(); }
      this.going.add(e.fight);
      for (const u of e.units) this.bosses.set(u, 100);
      return;
    }
    if (!this.going.size) return;
    if (e.e === "over") return void this.going.delete(e.fight);
    const t = Math.round(e.t / 10) / 100, who = (x?: string) => (x === undefined ? OTHER : this.slots.get(x) ?? (this.bosses.has(x) ? BOSS : OTHER)), ability = e.fall ? "A fall" : this.abilities.get(e.ability) ?? "", from = who(e.from), to = who(e.e === "death" || e.e === "alive" ? e.id : e.to);
    const seen = !this.only || this.only.has(from) || this.only.has(to), add = (kind: Blow[1], n = 0) => void this.beats.push([t, kind, from, to, ability, n, e.crit ? 1 : 0]);
    // Far more than any fight has. Whoever watches still gets the totals.
    if (this.beats.length > MOST) return;
    switch (e.e) {
      case "hit": if (seen && (to >= 0 || from >= 0)) add(to >= 0 ? "t" : "d", e.n); break;
      case "heal": if (seen && to >= 0) add("h", e.n); break;
      case "miss": if (seen && to >= 0) add("m"); break;
      case "interrupt": if (from >= 0) add("i"); break;
      case "death": if (to >= 0) this.beats.push([t, "x", who(e.by), to, ability, 0, 0]); break;
      case "alive": if (to >= 0) add("u"); break;
      case "health": {
        const of: [number, number][] = [];
        let known = false;
        for (const [id, h] of Object.entries(e.of as Record<string, number>)) {
          const i = this.slots.get(id);
          if (i !== undefined) { if (!this.only || this.only.has(i)) of.push([i, h]); } else if (this.bosses.has(id)) { this.bosses.set(id, h); known = true; }
        }
        // Several bosses in one fight: the one with the most left counts, as everywhere.
        if (of.length || known) this.beats.push([t, "H", of, known ? Math.ceil(Math.max(...this.bosses.values())) : null]);
      }
    }
  }
}
const MOST = 40_000;

export interface Part { role: Role; /** The server didn't say; it's from what they did. */ guessed: boolean }
/**
 * Who does what. When the server doesn't say, healers are those who heal more than they hurt, and the tank is whoever takes far more than a fair share.
 * Undefined until there's enough to go by. In a crowd nobody is the tank.
 */
export function parts(run: Run): (Part | undefined)[] {
  const n = run.players.length, sum = (k: "damage" | "healing" | "taken") => run.players.map((_, i) => run.attempts.reduce((a, x) => a + (x[k][i] ?? 0), 0)), d = sum("damage"), h = sum("healing"), t = sum("taken"), all = (l: number[]) => l.reduce((a, x) => a + x, 0);
  const heals = run.sends.includes("heal"), enough = run.attempts.reduce((a, x) => a + x.length, 0) >= 20 && all(d) > 0, healer = (i: number) => heals && h[i] > d[i] && h[i] > all(h) / (n * 2);
  let tank = -1;
  if (n > 1 && n <= SHOWN) for (let i = 0; i < n; i++) if (!healer(i) && t[i] > (1.5 * all(t)) / n && (tank < 0 || t[i] > t[tank])) tank = i;
  return run.players.map((p, i) => (p.role ? { role: p.role, guessed: false } : enough && n > 1 ? { role: healer(i) ? "Healer" : i === tank ? "Tank" : "Damage", guessed: true } : undefined));
}

/** How long the outcome stays up before the map comes back, in seconds of the run. */
export const AFTER = 12;
/** The fight to show at a moment: the one going on, or the one that just ended. */
export function showing(run: Run, t: number): number {
  for (let i = run.attempts.length - 1; i >= 0; i--) { const a = run.attempts[i]; if (a.start <= t && (a.going || t < a.start + a.length + AFTER)) return i; }
  return -1;
}
/** What to call everyone where there's little room: the first name, unless two share it. */
export function calls(names: string[]): string[] {
  const first = names.map((n) => n.split(" ")[0]);
  return names.map((n, i) => (first.filter((f) => f === first[i]).length > 1 ? n : first[i]));
}
