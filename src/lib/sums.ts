import type { Curves } from "./curves.ts";
import type { Attempt, Detail, Run } from "./types.ts";
import { failed } from "./words.ts";

/** Several attempts added up. A reset counts under `all`, but it's neither won nor failed. */
export const WHICH = { all: "All", won: "Won", failed: "Failed" } as const;
export type Which = keyof typeof WHICH;
/** One attempt, or several together. Every list has one number for each player. */
export interface Sum { attempts: number; length: number; damage: number[]; healing: number[]; taken: number[]; deaths: number[]; /** Seconds in which each one did something. Only when every attempt knows. */ active?: number[]; detail?: Detail }

const fits = (a: Attempt, which: Which, boss?: string) => !a.going && (boss === undefined || a.boss === boss) && (which === "all" || (which === "won" ? a.won : !a.won && !a.reset));
export const count = (r: Run, which: Which, boss?: string): number => r.attempts.filter((a) => fits(a, which, boss)).length;
/** Undefined when no attempt fits. A fight that's going on waits until it's over. */
export function together(r: Run, which: Which, boss?: string): Sum | undefined {
  const at = [...r.attempts.keys()].filter((i) => fits(r.attempts[i], which, boss));
  return at.length ? add(r, at) : undefined;
}
/** How many attempts that failed had at least so many deaths. */
export const fell = (r: Run, which: Which, boss: string | undefined, n: number): number => r.attempts.filter((a, i) => fits(a, which, boss) && failed(a) && r.deaths.filter((d) => d.attempt === i).length >= n).length;
/**
 * The same, but every failed attempt ends at its `n`th death. What comes after that is mostly a group that has given up.
 * It's added up from the steps of the graphs, so the second of that death is still in it, and there are no single abilities. Undefined when an attempt has no graphs.
 */
export function upTo(r: Run, which: Which, boss: string | undefined, n: number, curves: (attempt: number) => Curves | undefined): Sum | undefined {
  const out: Sum = { attempts: 0, length: 0, damage: [], healing: [], taken: [], deaths: [] };
  for (const k of ["damage", "healing", "taken", "deaths"] as const) out[k] = r.players.map(() => 0);
  for (const [i, a] of r.attempts.entries()) {
    if (!fits(a, which, boss)) continue;
    const dead = r.deaths.filter((d) => d.attempt === i), cut = failed(a) && dead.length >= n, c = cut ? curves(i) : undefined;
    if (cut && (!c || c.players.length < r.players.length)) return undefined;
    const steps = c ? Math.floor((dead[n - 1].t - a.start) / c.step) + 1 : 0, length = c ? Math.min(a.length, steps * c.step) : a.length;
    for (const k of ["damage", "healing", "taken"] as const) r.players.forEach((_, p) => { out[k][p] += c ? c.players.find((x) => x.player === p)![k].slice(0, steps).reduce((x, y) => x + y, 0) : a[k][p] ?? 0; });
    for (const d of dead) if (!c || d.t - a.start < length + 1e-6) out.deaths[d.player]++;
    out.attempts++; out.length += length;
  }
  return out.attempts ? out : undefined;
}
/** How much of the time a buff was on, from 0 to 1. */
export const shareOn = (h: { time: number }, length: number): number => Math.min(1, h.time / Math.max(0.1, length));
export const single = (r: Run, at: number): Sum => add(r, [at]);

function add(r: Run, at: number[]): Sum {
  const l = at.map((i) => r.attempts[i]), each = (f: (a: Attempt) => number[]) => r.players.map((_, p) => l.reduce((n, a) => n + (f(a)[p] ?? 0), 0)), details = l.flatMap((a) => a.detail ?? []);
  return {
    attempts: l.length, length: l.reduce((n, a) => n + a.length, 0), damage: each((a) => a.damage), healing: each((a) => a.healing), taken: each((a) => a.taken),
    deaths: r.players.map((_, p) => r.deaths.filter((d) => d.player === p && at.includes(d.attempt)).length),
    ...(l.every((a) => a.active) ? { active: each((a) => a.active!) } : {}),
    ...(details.length ? { detail: {
      did: merge(details.flatMap((d) => d.did), (u) => `${u.player}|${u.heal}|${u.ability}`), took: merge(details.flatMap((d) => d.took), (b) => `${b.player}|${b.by}|${b.ability}`),
      stops: merge(details.flatMap((d) => d.stops ?? []), (s) => `${s.player}|${s.of}|${s.ability}`), ...(details.some((d) => d.to) ? { to: merge(details.flatMap((d) => d.to ?? []), (x) => `${x.player}|${x.heal}|${x.ally ?? x.to}`) } : {}),
      ...(details.some((d) => d.held) ? { held: merge(details.flatMap((d) => d.held ?? []), (x) => `${x.player ?? x.to}|${x.harmful}|${x.ability}`), gave: merge(details.flatMap((d) => d.gave ?? []), (x) => `${x.player}|${x.ally ?? x.to}|${x.harmful}|${x.ability}`), dispels: merge(details.flatMap((d) => d.dispels ?? []), (x) => `${x.player}|${x.ally ?? x.to}|${x.ability}`) } : {}),
      ...(details.some((d) => d.moments) ? { moments: l.flatMap((a, i) => (a.detail?.moments ?? []).map((m) => ({ ...m, attempt: at[i] }))) } : {}),
      ...(details.some((d) => d.broke) ? { broke: merge(details.flatMap((d) => d.broke ?? []), (x) => `${x.player}`) } : {}),
    } } : {}),
  };
}
/** Adds up the rows with the same key, the biggest first. Everything that's counted is added, and of `most` the highest stays. */
function merge<T extends { player?: number; n: number; total?: number; time?: number }>(rows: T[], key: (x: T) => string): T[] {
  const all = new Map<string, Record<string, unknown>>();
  for (const x of rows) {
    const k = key(x), had = all.get(k);
    if (!had) { all.set(k, { ...x }); continue; }
    for (const [f, n] of Object.entries(x)) if (typeof n === "number" && f !== "player" && f !== "ally") had[f] = f === "most" ? Math.max(had[f] as number, n) : ((had[f] as number | undefined) ?? 0) + n;
  }
  return ([...all.values()] as unknown as T[]).sort((a, b) => (b.total ?? b.time ?? b.n) - (a.total ?? a.time ?? a.n));
}
