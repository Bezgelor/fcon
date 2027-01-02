import type { Broke, Moment } from "./types.ts";

/* Moments of Opportunity, and the interrupt armor a group has to break first. Times are seconds from the pull. */

/** One boss's interrupt armor: from each moment on, how many points it had. ENDLESS is a boss that nobody can interrupt. */
export interface Armor { to: string; at: [t: number, n: number][] }
/** When one boss was open. */
export interface Open { to: string; at: [from: number, to: number][] }
export const ENDLESS = -1;
/** An interrupt and the moment it opens come this close together. */
export const SOON = 2;
/** No fight needs as many changes as this. What comes after is left out. */
const MOST = 5000;
export interface Stopped { t: number; player: number; cast: string }

/** Collects one fight's moments and armor while it goes on. */
export class Openings {
  private readonly all: (Moment & { done?: true })[] = [];
  private readonly now = new Map<string, Moment & { done?: true }>();
  private readonly points = new Map<string, Armor>();
  private readonly broken = new Map<number, number>();
  private changes = 0;
  /** The boss is open. `last` is who stopped its cast just before. False when there's no room. */
  open(id: string, to: string, t: number, last?: Stopped): boolean {
    if (this.now.has(id)) return true;
    if (++this.changes > MOST) return false;
    const m: Moment = { t, length: 0, to, ...(last ? { by: last.player, cast: last.cast } : {}), damage: [] };
    this.all.push(m); this.now.set(id, m);
    return true;
  }
  /** The interrupt can be told right after the moment it opened. */
  stopped(id: string, s: Stopped): void { const m = this.now.get(id); if (m && m.by === undefined && s.t - m.t <= SOON) { m.by = s.player; m.cast = s.cast; } }
  shut(id: string, t: number): void { const m = this.now.get(id); if (m) { m.length = t - m.t; m.done = true; this.now.delete(id); } }
  hit(id: string, player: number, n: number): void { const m = this.now.get(id); if (m) m.damage[player] = (m.damage[player] ?? 0) + n; }
  /** It has so many points now. Whoever took some gets them counted. False when there's no room. */
  armor(id: string, to: string, t: number, n: number, by?: number): boolean {
    let a = this.points.get(id);
    if (!a) this.points.set(id, (a = { to, at: [] }));
    const last = a.at.at(-1);
    if (last?.[1] === n) return true;
    if (++this.changes > MOST) return false;
    if (by !== undefined && last && last[1] > n && n >= 0) this.broken.set(by, (this.broken.get(by) ?? 0) + last[1] - n);
    if (last?.[0] === t) last[1] = n; else a.at.push([t, n]);
    return true;
  }
  /** As it stood at `t`. */
  moments(t: number, players: number): Moment[] { return this.all.map(({ done, ...m }) => ({ ...m, length: cents(done ? m.length : Math.max(0, t - m.t)), t: cents(m.t), damage: Array.from({ length: players }, (_, i) => m.damage[i] ?? 0) })); }
  broke(): Broke[] { return [...this.broken].map(([player, n]) => ({ player, n })).sort((a, b) => b.n - a.n); }
  opens(t: number): Open[] { const out = new Map<string, Open>(); for (const m of this.moments(t, 0)) { const o = out.get(m.to) ?? { to: m.to, at: [] }; out.set(m.to, o); o.at.push([m.t, cents(m.t + m.length)]); } return [...out.values()]; }
  armors(): Armor[] { return [...this.points.values()].map((a) => ({ to: a.to, at: a.at.map(([t, n]): [number, number] => [cents(t), n]) })); }
}
const cents = (n: number) => Math.round(n * 100) / 100;

/** Stretches of time without their overlaps, in order. */
export function joined(l: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...l].sort((x, y) => x[0] - y[0])) { const last = out.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); }
  return out;
}
/** How long a boss was open. Two that are open together count once. */
export function openFor(l: Moment[]): number {
  const by = new Map<number | undefined, [number, number][]>();
  for (const m of l) by.set(m.attempt, [...(by.get(m.attempt) ?? []), [m.t, m.t + m.length]]);
  return [...by.values()].flatMap(joined).reduce((n, [a, b]) => n + b - a, 0);
}
/** What each player did in the moments, and outside them. Together that's exactly their damage. */
export function inside(l: Moment[], damage: number[], length: number): { time: number; rest: number; players: { moment: number; other: number }[] } {
  const time = Math.min(length, openFor(l));
  return { time, rest: Math.max(0, length - time), players: damage.map((all, i) => { const moment = l.reduce((n, m) => n + (m.damage[i] ?? 0), 0); return { moment, other: all - moment }; }) };
}
