import type { Run } from "./types.ts";

/** The run as it stood at a moment, for playing it again. Only what happened by then is in it. */
export function runAt(run: Run, t: number): Run {
  if (t >= run.length) return run;
  return { ...run, length: t, live: true, finished: false,
    attempts: run.attempts.filter((a) => a.start <= t).map((a) => (a.start + a.length <= t ? a : { ...a, won: false, reset: false, going: true, length: t - a.start, left: a.boss_health.findLast((x) => x.t <= t)?.h ?? null })),
    deaths: run.deaths.filter((d) => d.t <= t), health: run.health.filter((h) => h.t <= t) };
}

/** What changed since the last look: a live page gets this about once a second. */
export interface More { length: number; live?: boolean; finished: boolean; missing?: boolean; players: Run["players"]; attempts: Run["attempts"]; deaths: Run["deaths"]; health: Run["health"] }
export const more = (r: Run, healthFrom: number): More => ({ length: r.length, live: r.live, finished: r.finished, missing: r.missing, players: r.players, attempts: r.attempts, deaths: r.deaths, health: r.health.slice(healthFrom) });
export const grow = (r: Run, m: More): Run => ({ ...r, ...m, health: [...r.health, ...m.health] });

/* Names for a replay: the army's own alphabet. */
const STAND_INS = ["Able", "Baker", "Charlie", "Dog", "Easy", "Fox", "George", "How", "Item", "Jig", "King", "Love", "Mike", "Nan", "Oboe", "Peter", "Queen", "Roger", "Sugar", "Tare", "Uncle", "Victor", "William", "X-ray", "Yoke", "Zebra"];
/** A run nobody can be recognized in: other names, no date, and the players in another order. */
export function anonymous(run: Run, random: () => number = Math.random): Run {
  const mix = <T>(l: T[]): T[] => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const names = mix(STAND_INS), companies = mix(STAND_INS), guilds = [...new Set(run.players.map((p) => p.guild).filter(Boolean))], order = mix(run.players.map((_, i) => i)), to = order.map((_, i) => order.indexOf(i));
  const put = (l: number[]) => order.map((i) => l[i]);
  return { ...run, startedAt: 0, players: order.map((i, n) => { const p = run.players[i]; return { cls: p.cls, role: p.role, name: names[n] ?? `Number ${n + 1}`, ...(p.guild ? { guild: `${companies[guilds.indexOf(p.guild) % companies.length]} Company` } : {}) }; }),
    attempts: run.attempts.map(({ detail: _, ...a }) => ({ ...a, damage: put(a.damage), healing: put(a.healing), taken: put(a.taken) })), deaths: run.deaths.map((d) => ({ ...d, player: to[d.player] })) };
}
/** "5 days ago", "a week ago". Never more exact than that. */
export function ago(from: number, now: number): string {
  const d = Math.floor((now - from) / 86_400_000);
  if (d < 1) return "today";
  if (d < 7) return d === 1 ? "a day ago" : `${d} days ago`;
  if (d < 30) return d < 14 ? "a week ago" : `${Math.floor(d / 7)} weeks ago`;
  if (d < 365) return d < 60 ? "a month ago" : `${Math.floor(d / 30)} months ago`;
  return d < 730 ? "a year ago" : `${Math.floor(d / 365)} years ago`;
}
