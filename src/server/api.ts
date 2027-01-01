import { ahead } from "../lib/marks.ts";
import { bests, roster, stats } from "../lib/stats.ts";
import { together } from "../lib/sums.ts";
import { compareTables } from "../lib/words.ts";
import type { Curves } from "../lib/curves.ts";
import type { Run } from "../lib/types.ts";
import type { Listed, Placed } from "./db.ts";
import { rankingAt, type Board, type Events, type Full, type Guild, type Of, type Person } from "./pages.ts";

/** The same as the pages, as JSON. Addresses are full ones, so they can be followed from anywhere. */
export class Api {
  readonly base: URL;
  constructor(base: URL) { this.base = base; }
  to = (kind: "runs" | "players" | "guilds", address: string) => ({ page: new URL(`/${kind.slice(0, -1)}/${address}`, this.base).href, api: new URL(`/api/v1/${kind}/${address}`, this.base).href });
  private about(s: Full) { const r = s.run; return { ...this.to("runs", s.address), ...(s.sample ? { sample: true } : {}), public: s.public, live: !!r.live, realm: r.realm, project: r.project, version: r.version, place: r.place, difficulty: r.difficulty, started: new Date(r.startedAt).toISOString(), length: r.length, finished: r.finished }; }
  brief(s: Full) { const r = s.run; return { ...this.about(s), players: r.players.length, attempts: r.attempts.length, bosses: r.attempts.filter((a) => a.won).length, deaths: r.deaths.length }; }
  run(s: Full) { const { realm: _r, project: _p, version: _v, startedAt: _s, live: _l, ...rest } = s.run as Run; return { ...this.about(s), ...(s.run.live ? { events: this.to("runs", s.address).api + "/live" } : {}), ...rest, attempts: rest.attempts.map((a, i) => ({ ...a, graphs: `${this.to("runs", s.address).api}/graphs/${i + 1}` })) }; }
  /** Times are in seconds from the start of the run, and the lists of numbers go from the pull on, one for each `step` seconds. */
  graph(s: Full, n: number, x: Curves) {
    const a = s.run.attempts[n], { players, ...rest } = x;
    return { ...this.about(s), players: s.run.players, attempt: n + 1, boss: a.boss, won: a.won, left: a.left, ...rest, lines: players, boss_health: a.boss_health, deaths: s.run.deaths.filter((d) => d.attempt === n).map(({ attempt: _, ...d }) => d) };
  }
  totals(s: Full, { which, boss }: Of) { return { ...this.about(s), which, boss: boss ?? null, players: s.run.players, ...(together(s.run, which, boss) ?? { attempts: 0 }) }; }
  player(p: Person) { const n = p.runs.find((r) => r.run.players[r.slot]?.name), me = n?.run.players[n.slot]; return { ...this.to("players", p.address), realm: p.realm, name: me?.name ?? null, class: me?.cls ?? null, guild: me?.guild ?? null, ...stats(p.seen), bosses_own: bests(p.seen), standings: p.standings.map(({ below, others, latest: _l, ...x }) => ({ ...x, others, ahead_of: ahead(below, others) ?? null })), runs: p.runs.map((r) => ({ ...this.brief(r), player: r.slot })) }; }
  guild(g: Guild) { return { ...this.to("guilds", g.address), realm: g.realm, name: g.name, ...stats(g.runs.map((r) => ({ run: r.run, me: -1 }))), moments: undefined, bosses_own: bests(g.runs.map((r) => ({ run: r.run, me: -1 }))), members: g.name ? roster(g.runs.map((r) => r.run), g.name) : [], runs: g.runs.map((r) => this.brief(r)) }; }
  events(x: Events) { return { ...this.about(x.run), players: x.run.run.players, recorded: !!x.found, events: x.found?.lines ?? [], ...(x.found?.next ? { next: new URL(`/api/v1/runs/${x.run.address}/events?${x.query}${x.query ? "&" : ""}at=${x.found.next}`, this.base).href } : {}) }; }
  private board = (k: Listed | Board["same"], more = {}) => ({ page: new URL(rankingAt(k, more), this.base).href, api: new URL("/api/v1" + rankingAt(k, more), this.base).href });
  rankings(l: Listed[]) { return { rankings: l.map((x) => ({ ...this.board(x), ...x, sample: x.sample || undefined })) }; }
  ranking(b: Board) {
    const clean = ({ address, started_at, ...x }: Placed) => ({ ...x, started: started_at, run: this.to("runs", address) });
    return { ...this.board(b.same, { boss: b.boss, class: b.cls }), ...b.same, ...(b.sample ? { sample: true } : {}), versions: b.versions.map((x) => x.version), bosses: b.bosses, classes: b.classes, boss: b.boss ?? null, class: b.cls ?? null, groups: b.groups.map(clean), damage: b.damage.map(clean), healing: b.healing.map(clean) };
  }
  compare(a: Full, b: Full) { return { a: this.brief(a), b: this.brief(b), tables: compareTables(a.run, b.run) }; }
}
