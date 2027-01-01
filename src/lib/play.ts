import type { Run } from "./types.ts";

/** The run as it stood at a moment, for playing it again. Only what happened by then is in it. */
export function runAt(run: Run, t: number): Run {
  if (t >= run.length) return run;
  return { ...run, length: t, live: true, finished: false,
    attempts: run.attempts.filter((a) => a.start <= t).map((a) => {
      const { loot, ...base } = a;
      const seen = loot?.filter((d) => d.t <= t).map((d) => ({ ...d, awards: d.awards.filter((w) => w.t <= t) }));
      const attempt = seen?.length ? { ...base, loot: seen } : base;
      return a.start + a.length <= t ? attempt : { ...attempt, won: false, reset: false, going: true, length: t - a.start, left: a.boss_health.findLast((x) => x.t <= t)?.h ?? null };
    }),
    deaths: run.deaths.filter((d) => d.t <= t), health: run.health.filter((h) => h.t <= t) };
}

/** What changed since the last look: a live page gets this about once a second. */
export interface More { length: number; live?: boolean; finished: boolean; missing?: boolean; players: Run["players"]; attempts: Run["attempts"]; deaths: Run["deaths"]; health: Run["health"] }
export const more = (r: Run, healthFrom: number): More => ({ length: r.length, live: r.live, finished: r.finished, missing: r.missing, players: r.players, attempts: r.attempts, deaths: r.deaths, health: r.health.slice(healthFrom) });
export const grow = (r: Run, m: More): Run => ({ ...r, ...m, health: [...r.health, ...m.health] });

/** "5 days ago", "a week ago". Never more exact than that. */
export function ago(from: number, now: number): string {
  const d = Math.floor((now - from) / 86_400_000);
  if (d < 1) return "today";
  if (d < 7) return d === 1 ? "a day ago" : `${d} days ago`;
  if (d < 30) return d < 14 ? "a week ago" : `${Math.floor(d / 7)} weeks ago`;
  if (d < 365) return d < 60 ? "a month ago" : `${Math.floor(d / 30)} months ago`;
  return d < 730 ? "a year ago" : `${Math.floor(d / 365)} years ago`;
}
