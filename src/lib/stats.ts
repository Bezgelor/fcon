import { labels, whole, wins, plural, clock } from "./words.ts";
import { GROUND, UNKNOWN, type Run } from "./types.ts";

/** One run as a player's or guild's page knows it. `me` is the player's place in it, or -1 for a guild. */
export interface Seen { run: Run; me: number }
export interface Best { what: string; value: string; where: string }
export interface Stats {
  runs: number; finished: number; hours: number; bosses: number; deaths: number;
  /** What the deaths came from, most first. */
  killers: { by: string; n: number }[];
  records: Best[];
  /** True, and a little unkind. Only ever about the player whose page it is. */
  moments: string[];
}

export function stats(seen: Seen[]): Stats {
  const done = seen.filter((s) => !s.run.live), by = new Map<string, number>(), mine = (s: Seen) => (d: { player: number }) => s.me < 0 || d.player === s.me;
  let deaths = 0, first = 0, last = 0, falls = 0, cleanest = 0, hit: [number, Best] = [0, { what: "", value: "", where: "" }], heal: typeof hit = [0, hit[1]], tank: typeof hit = [0, hit[1]];
  for (const s of seen) {
    const { run, me } = s, name = labels(run), own = run.deaths.filter(mine(s));
    deaths += own.length;
    if (!own.length && run.finished) cleanest++;
    for (const d of own) { if (d.by !== UNKNOWN) by.set(d.by, (by.get(d.by) ?? 0) + 1); if (d.by === GROUND) falls++; }
    run.attempts.forEach((a, i) => {
      const dead = run.deaths.filter((d) => d.attempt === i), who = (n: number) => (me < 0 ? `${name[n]}, ` : "");
      if (me >= 0 && dead.length > 1) { if (dead[0].player === me) first++; if (dead.length === run.players.length && dead.at(-1)!.player === me) last++; }
      for (const u of a.detail?.did ?? []) if (me < 0 || u.player === me) {
        const best = u.heal ? heal : hit;
        if (u.most > best[0]) { const b: typeof hit = [u.most, { what: u.heal ? "Biggest heal" : "Biggest hit", value: whole(u.most), where: `${who(u.player)}${u.ability}, ${a.boss}` }]; if (u.heal) heal = b; else hit = b; }
      }
      for (const w of a.detail?.took ?? []) if ((me < 0 || w.player === me) && w.most > tank[0]) tank = [w.most, { what: "Hardest hit taken", value: whole(w.most), where: `${who(w.player)}${w.ability}, ${w.by}` }];
    });
  }
  const fastest = new Map<string, Run>();
  for (const { run } of done) if (run.finished) { const k = `${run.place}|${run.difficulty}|${run.players.length}`, f = fastest.get(k); if (!f || run.length < f.length) fastest.set(k, run); }
  const records = [hit, heal, tank].filter((r) => r[0]).map((r) => r[1]);
  for (const f of fastest.values()) records.push({ what: "Fastest run", value: clock(f.length), where: `${f.place}, ${f.difficulty}, ${f.players.length === 1 ? "solo" : `${f.players.length} players`}` });
  const list = [...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ by: k, n })), times = (n: number) => (n === 1 ? "Once" : n === 2 ? "Twice" : `${n} times`), solo = seen[0]?.me >= 0, moments: string[] = [];
  if (solo) {
    if (falls) moments.push(`${times(falls)}, the ground won.`);
    if (first) moments.push(`${times(first)} the first one down.`);
    if (last) moments.push(`${times(last)} the last one standing. It didn't help.`);
    if (list[0]?.n > 1 && list[0].by !== GROUND) moments.push(`${list[0].by} sends regards. That's ${list[0].n} times now.`);
    if (cleanest) moments.push(`${cleanest} ${plural(cleanest, "run")} without dying once. Show-off.`);
  }
  return { runs: seen.length, finished: done.filter((s) => s.run.finished).length, hours: seen.reduce((n, s) => n + s.run.length, 0) / 3600, bosses: seen.reduce((n, s) => n + wins(s.run), 0), deaths, killers: list, records, moments };
}
/** One boss, from a player's own runs (or a guild's): only ever against themselves. Damage and healing are for each second, in won fights. */
export interface Own { boss: string; place: string; difficulty: string; players: number; tries: number; won: number; fastest?: number; damage?: { best: number; usual: number }; healing?: { best: number; usual: number } }
const middle = (l: number[]): number => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function bests(seen: Seen[]): Own[] {
  const all = new Map<string, Own & { d: number[]; h: number[] }>();
  for (const { run: r, me } of seen) for (const a of r.crowd ? [] : r.attempts) {
    if (a.going || a.reset) continue;
    const k = [r.place, r.difficulty, r.players.length, a.boss].join("|"), o = all.get(k) ?? { boss: a.boss, place: r.place, difficulty: r.difficulty, players: r.players.length, tries: 0, won: 0, d: [], h: [] };
    all.set(k, o); o.tries++;
    if (!a.won || a.length < 1) continue;
    o.won++; o.fastest = Math.min(o.fastest ?? Infinity, a.length);
    if (me < 0) continue;
    if (a.damage[me] > 0) o.d.push(a.damage[me] / a.length);
    if (a.healing[me] > 0) o.h.push(a.healing[me] / a.length);
  }
  const both = (l: number[]) => (l.length ? { best: Math.max(...l), usual: middle(l) } : undefined);
  return [...all.values()].map(({ d, h, ...o }) => ({ ...o, damage: both(d), healing: both(h) })).sort((a, b) => a.place.localeCompare(b.place));
}
/** Who came to the newest runs, those who came most often first. `runs` are places in the list that was given, the newest last. */
export function attendance(l: Run[], guild: string, most = 12): { runs: number[]; members: { name: string; cls: string; there: boolean[] }[] } {
  const runs = [...l.keys()].sort((a, b) => l[a].startedAt - l[b].startedAt).slice(-most), all = new Map<string, { name: string; cls: string; there: boolean[] }>();
  runs.forEach((at, i) => { for (const p of l[at].players) if (p.name && p.guild === guild) { const m = all.get(p.name) ?? { name: p.name, cls: p.cls, there: runs.map(() => false) }; m.cls = p.cls; m.there[i] = true; all.set(p.name, m); } });
  const n = (x: boolean[]) => x.filter(Boolean).length;
  return { runs, members: [...all.values()].sort((a, b) => n(b.there) - n(a.there) || a.name.localeCompare(b.name)) };
}
/** The members seen in a guild's runs, by how often they were there. */
export function roster(runs: Run[], guild: string): { name: string; cls: string; runs: number }[] {
  const m = new Map<string, { name: string; cls: string; runs: number }>();
  for (const r of runs) for (const p of r.players) if (p.name && p.guild === guild) { const k = m.get(p.name) ?? { name: p.name, cls: p.cls, runs: 0 }; k.runs++; m.set(p.name, k); }
  return [...m.values()].sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name));
}
