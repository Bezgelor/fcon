import type { Attempt, Detail, Run } from "./types.ts";

/** Several attempts added up. A reset counts under `all`, but it's neither won nor failed. */
export const WHICH = { all: "All", won: "Won", failed: "Failed" } as const;
export type Which = keyof typeof WHICH;
/** One attempt, or several together. Every list has one number for each player. */
export interface Sum { attempts: number; length: number; damage: number[]; healing: number[]; taken: number[]; deaths: number[]; detail?: Detail }

const fits = (a: Attempt, which: Which, boss?: string) => !a.going && (boss === undefined || a.boss === boss) && (which === "all" || (which === "won" ? a.won : !a.won && !a.reset));
export const count = (r: Run, which: Which, boss?: string): number => r.attempts.filter((a) => fits(a, which, boss)).length;
/** Undefined when no attempt fits. A fight that's going on waits until it's over. */
export function together(r: Run, which: Which, boss?: string): Sum | undefined {
  const at = [...r.attempts.keys()].filter((i) => fits(r.attempts[i], which, boss));
  return at.length ? add(r, at) : undefined;
}
export const single = (r: Run, at: number): Sum => add(r, [at]);

function add(r: Run, at: number[]): Sum {
  const l = at.map((i) => r.attempts[i]), each = (f: (a: Attempt) => number[]) => r.players.map((_, p) => l.reduce((n, a) => n + (f(a)[p] ?? 0), 0)), details = l.flatMap((a) => a.detail ?? []);
  return {
    attempts: l.length, length: l.reduce((n, a) => n + a.length, 0), damage: each((a) => a.damage), healing: each((a) => a.healing), taken: each((a) => a.taken),
    deaths: r.players.map((_, p) => r.deaths.filter((d) => d.player === p && at.includes(d.attempt)).length),
    ...(details.length ? { detail: {
      did: merge(details.flatMap((d) => d.did), (u) => `${u.player}|${u.heal}|${u.ability}`), took: merge(details.flatMap((d) => d.took), (b) => `${b.player}|${b.by}|${b.ability}`),
      stops: merge(details.flatMap((d) => d.stops ?? []), (s) => `${s.player}|${s.of}|${s.ability}`), ...(details.some((d) => d.to) ? { to: merge(details.flatMap((d) => d.to ?? []), (x) => `${x.player}|${x.heal}|${x.ally ?? x.to}`) } : {}),
    } } : {}),
  };
}
/** Adds up the rows with the same key, the biggest first. Everything that's counted is added, and of `most` the highest stays. */
function merge<T extends { player: number; n: number; total?: number }>(rows: T[], key: (x: T) => string): T[] {
  const all = new Map<string, Record<string, unknown>>();
  for (const x of rows) {
    const k = key(x), had = all.get(k);
    if (!had) { all.set(k, { ...x }); continue; }
    for (const [f, n] of Object.entries(x)) if (typeof n === "number" && f !== "player" && f !== "ally") had[f] = f === "most" ? Math.max(had[f] as number, n) : ((had[f] as number | undefined) ?? 0) + n;
  }
  return ([...all.values()] as unknown as T[]).sort((a, b) => (b.total ?? b.n) - (a.total ?? a.n));
}
