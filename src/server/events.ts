import type { Event } from "../lib/build.ts";
import { labels } from "../lib/words.ts";
import { GROUND, UNKNOWN, type Run, type Words } from "../lib/types.ts";
import type { Store } from "./db.ts";

export const KINDS = { damage: "Damage done", taken: "Damage taken", healing: "Healing", miss: "Missed", interrupt: "Interrupts", buff: "Buffs and debuffs", dispel: "Dispels", armor: "Interrupt armor", death: "Deaths" } as const;
export type Kind = keyof typeof KINDS;
/** What to look for. Times are seconds from the start of the run. `to` is only what reached this player, `player` what they did as well. */
export interface Ask { from: number; until: number; player?: number; to?: number; kind?: Kind; ability?: string; at?: string }
/** `health` is what the receiver had left at the last reading before, in percent. */
export interface Line { t: number; kind: Kind; by: string; to: string; ability: string; n?: number; over?: number; stopped?: number; why?: string; marks: string[]; health?: number; /** For a buff. */ harmful?: boolean; stacks?: number; lasts?: number }
/** `next` is where the list goes on, if it does. `searched` is how far we looked: in a crowd, one page can't read it all. */
export interface Found { lines: Line[]; next?: string; searched: number }

export const PAGE = 200;
/** One request never reads more of the recording than this many lines. */
const MOST = 60_000, AT_ONCE = 20;
/** Health is recorded once a second, so this is enough to know it at the start. */
const BEFORE = 3;

/** Reads a part of a run's recording. Batch by batch, so a long fight of two hundred players never sits in memory as a whole. */
export async function events(db: Store, id: string, run: Run, words: Words, ask: Ask, size = PAGE, health = new Map<string, number>(), renewals = ask.kind === "buff", returns = ask.kind === "armor"): Promise<Found> {
  const names = labels(run), lines: Line[] = [], [batch, index] = place(ask.at);
  const name = (x?: string) => (x === undefined ? UNKNOWN : x in words.slots ? names[words.slots[x]] : words.units[x] ?? UNKNOWN), slot = (x?: string) => (x === undefined ? undefined : words.slots[x]);
  // A buff that's on already was only renewed. With everything else in the list, that would bury the rest.
  // Each page starts without knowing what's on, so the first renewal on a page reads "on". It is.
  const on = new Set<string>();
  let read = 0, searched = ask.from;
  for (let from = batch; ; ) {
    const some = await db.recording(id, from, ask.at ? ask.from : ask.from - BEFORE, ask.until, AT_ONCE);
    for (const { n, text } of some) {
      const all = text.split("\n");
      for (let i = n === batch ? index : 0; i < all.length; i++) {
        if (!all[i]) continue;
        const e = JSON.parse(all[i]) as Event, t = e.t / 1000;
        if (t > ask.until) return { lines, searched: ask.until };
        if (e.e === "health") { for (const [k, h] of Object.entries(e.of as Record<string, number>)) health.set(k, h); continue; }
        if (lines.length >= size || read >= MOST) return { lines, next: `${n}-${i}`, searched };
        read++; searched = Math.max(searched, t);
        if (t < ask.from) continue;
        const l = line(e, t, slot, name, words), aura = `${e.to}|${e.from}|${e.ability}`, had = on.has(aura);
        if (e.e === "buff") on.add(aura); else if (e.e === "buff_end") { if (e.ability === undefined) { for (const k of on) if (k.startsWith(`${e.to}|`)) on.delete(k); } else on.delete(aura); }
        if (l && e.e === "buff" && had) { if (!renewals) continue; l.why = "renewed"; }
        // Armor that comes back by itself is nobody's doing. Every point of it would bury the rest as well.
        if (e.e === "armor" && e.by === undefined && !returns) continue;
        if (!l || (ask.kind && l.kind !== ask.kind) || (ask.ability !== undefined && l.ability !== ask.ability)) continue;
        const a = slot(e.e === "buff_end" && l.kind === "dispel" || e.e === "armor" ? e.by : e.from), b = slot(e.e === "death" ? e.id : e.to);
        if ((ask.player !== undefined && a !== ask.player && b !== ask.player) || (ask.to !== undefined && b !== ask.to)) continue;
        const h = health.get(e.e === "death" ? e.id : e.to);
        lines.push(h === undefined || e.e === "death" || e.e === "armor" || e.e.startsWith("buff") ? l : { ...l, health: h });
      }
    }
    if (some.length < AT_ONCE) return { lines, searched: ask.until };
    from = some[some.length - 1].n + 1;
  }
}
/** All of it, a good part at a time. */
export async function* every(db: Store, id: string, run: Run, words: Words): AsyncGenerator<Line[]> {
  const health = new Map<string, number>(), until = run.length;
  for (let at: string | undefined, first = true; first || at; first = false) { const f = await events(db, id, run, words, { from: 0, until, at }, 5000, health, true, true); yield f.lines; at = f.next; }
}
/** "12-340" is line 340 of batch 12. */
const place = (at = "0-0"): [number, number] => { const m = /^(\d{1,8})-(\d{1,8})$/.exec(at); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };

function line(e: Event, t: number, slot: (x?: string) => number | undefined, name: (x?: string) => string, words: Words): Line | undefined {
  const ability = e.fall ? "A fall" : e.ability === undefined ? UNKNOWN : words.abilities[e.ability] ?? UNKNOWN, by = e.fall ? GROUND : name(e.from);
  const marks = [e.crit && "critical", e.multi && "multi-hit", e.periodic && "over time"].filter((x): x is string => !!x), stopped = (e.shield ?? 0) + (e.absorbed ?? 0);
  switch (e.e) {
    case "hit": {
      const kind = slot(e.to) !== undefined ? "taken" : slot(e.from) !== undefined ? "damage" : undefined;
      return kind && { t, kind, by, to: name(e.to), ability, n: e.n, ...(e.over ? { over: e.over } : {}), ...(stopped ? { stopped } : {}), marks };
    }
    case "heal": return { t, kind: "healing", by, to: name(e.to), ability, n: e.n, ...(e.over ? { over: e.over } : {}), marks };
    case "miss": return { t, kind: "miss", by, to: name(e.to), ability, why: e.why === "immune" ? "immune" : "deflected", marks };
    case "interrupt": return { t, kind: "interrupt", by, to: name(e.to), ability, marks };
    case "buff": return { t, kind: "buff", by, to: name(e.to), ability, why: "on", marks: e.moment ? ["Moment of Opportunity"] : [], ...(e.harmful ? { harmful: true } : {}), ...(e.stacks > 1 ? { stacks: e.stacks } : {}), ...(e.ms ? { lasts: e.ms / 1000 } : {}) };
    // Whoever took it off did something, and that's who the line is about.
    case "buff_end": return e.why === "dispelled" && e.by !== undefined ? { t, kind: "dispel", by: name(e.by), to: name(e.to), ability, why: "taken off", marks: [] } : { t, kind: "buff", by, to: name(e.to), ability: e.ability === undefined ? "All of them" : ability, why: e.why === "expired" ? "ran out" : e.why ?? "ended", marks: [] };
    case "armor": return { t, kind: "armor", by: name(e.by), to: name(e.id), ability: UNKNOWN, why: e.n < 0 ? "can't be interrupted" : `${e.n} left`, marks: [] };
    case "death": return { t, kind: "death", by: e.fall ? GROUND : name(e.by), to: name(e.id), ability, marks };
  }
}
