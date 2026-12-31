import { roster, stats } from "../lib/stats.ts";
import { compareTables } from "../lib/words.ts";
import type { Run } from "../lib/types.ts";
import type { Full, Guild, Person } from "./pages.ts";

/** The same as the pages, as JSON. Addresses are full ones, so they can be followed from anywhere. */
export class Api {
  readonly base: URL;
  constructor(base: URL) { this.base = base; }
  to = (kind: "runs" | "players" | "guilds", address: string) => ({ page: new URL(`/${kind.slice(0, -1)}/${address}`, this.base).href, api: new URL(`/api/v1/${kind}/${address}`, this.base).href });
  private about(s: Full) { const r = s.run; return { ...this.to("runs", s.address), ...(s.sample ? { sample: true } : {}), public: s.public, live: !!r.live, realm: r.realm, project: r.project, version: r.version, place: r.place, difficulty: r.difficulty, started: new Date(r.startedAt).toISOString(), length: r.length, finished: r.finished }; }
  brief(s: Full) { const r = s.run; return { ...this.about(s), players: r.players.length, attempts: r.attempts.length, bosses: r.attempts.filter((a) => a.won).length, deaths: r.deaths.length }; }
  run(s: Full) { const { realm: _r, project: _p, version: _v, startedAt: _s, live: _l, ...rest } = s.run as Run; return { ...this.about(s), ...(s.run.live ? { events: this.to("runs", s.address).api + "/live" } : {}), ...rest }; }
  player(p: Person) { const n = p.runs.find((r) => r.run.players[r.slot]?.name), me = n?.run.players[n.slot]; return { ...this.to("players", p.address), realm: p.realm, name: me?.name ?? null, class: me?.cls ?? null, guild: me?.guild ?? null, ...stats(p.seen), runs: p.runs.map((r) => ({ ...this.brief(r), player: r.slot })) }; }
  guild(g: Guild) { return { ...this.to("guilds", g.address), realm: g.realm, name: g.name, ...stats(g.runs.map((r) => ({ run: r.run, me: -1 }))), moments: undefined, members: g.name ? roster(g.runs.map((r) => r.run), g.name) : [], runs: g.runs.map((r) => this.brief(r)) }; }
  compare(a: Full, b: Full) { return { a: this.brief(a), b: this.brief(b), tables: compareTables(a.run, b.run) }; }
}
