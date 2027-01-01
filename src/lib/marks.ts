import type { Run } from "./types.ts";

/** Goes up when the rules below change, or when runs keep something new. Then every run is looked at again. */
export const RULES = 2;
export type Kind = "run" | "deaths" | "kill" | "damage" | "healing";
/** One result that can be ranked. Times are in seconds, damage and healing for each second of the fight. */
export interface Mark { kind: Kind; attempt: number; slot: number; boss: string; cls?: string; value: number; tie: number }

/**
 * What a run can be ranked by. Only won fights and finished runs count.
 * Left out: a copy (its original may be there too), a run with something missing, and world bosses, where the crowd is never the same size twice.
 */
export function marks(r: Run): Mark[] {
  if (r.live || r.replay || r.crowd || r.missing) return [];
  const out: Mark[] = [], whole = { attempt: -1, slot: -1, boss: "" }, hits = r.sends.includes("hit"), heals = r.sends.includes("heal");
  if (r.finished && r.length > 0) out.push({ ...whole, kind: "run", value: r.length, tie: r.deaths.length }, { ...whole, kind: "deaths", value: r.deaths.length, tie: r.length });
  r.attempts.forEach((a, attempt) => {
    if (!a.won || a.length < 1) return;
    const { boss } = a;
    out.push({ kind: "kill", attempt, slot: -1, boss, value: a.length, tie: r.deaths.filter((d) => d.attempt === attempt).length });
    r.players.forEach(({ cls }, slot) => {
      if (hits && a.damage[slot] > 0) out.push({ kind: "damage", attempt, slot, boss, cls, value: a.damage[slot] / a.length, tie: a.length });
      if (heals && a.healing[slot] > 0) out.push({ kind: "healing", attempt, slot, boss, cls, value: a.healing[slot] / a.length, tie: a.length });
    });
  });
  return out;
}
/** How many of the others are behind, in percent. Undefined while there are too few others for that to mean anything. */
export const FEW = 5;
export const ahead = (below: number, others: number): number | undefined => (others < FEW ? undefined : Math.floor((100 * below) / others));
