import { besideAbilities, besideRows, called } from "../lib/beside.ts";
import { sum, type Curves, type Over } from "../lib/curves.ts";
import { parts } from "../lib/fight.ts";
import { ahead } from "../lib/marks.ts";
import { inside } from "../lib/openings.ts";
import { attendance, bests, roster, stats, type Seen, type Stats } from "../lib/stats.ts";
import { shareOn, single, together, WHICH, type Sum } from "../lib/sums.ts";
import { GROUND, UNKNOWN, type Held, type Moment, type Player, type Run } from "../lib/types.ts";
import { clock, compareTables, groupSize, labels, outcome, plural, verdict, whole, type Row as Numbers } from "../lib/words.ts";
import type { Listed, Placed } from "./db.ts";
import type { Line } from "./events.ts";
import type { List } from "./guide.ts";
import type { Now } from "./live.ts";
import type { Note } from "./notes.ts";
import { rankingAt, type Beside, type Board, type Events, type Full, type Guild, type Of, type Person } from "./pages.ts";

type Value = string | number | boolean | null | undefined;
export type Row = Record<string, Value>;
/** What every address answers with: a few words, a few facts, and lists that are tables (src/server/guide.ts says what's in them). */
export interface Answer { summary: string; facts: Record<string, Value>; lists: Partial<Record<List, Row[]>> }
const yes = (x: unknown) => (x ? true : undefined), round = (n: number, by = 100) => Math.round(n * by) / by, per = (n: number, seconds: number) => round(n / Math.max(1, seconds));
/** Two values of the same thing. */
const two = (x: Numbers): Row => ({ what: x.label, unit: x.unit, first: x.raw[0], second: x.raw[1], difference: round(x.raw[0] - x.raw[1]), better: x.better ? (x.better > 0 ? "first" : "second") : x.a === x.b ? "same" : undefined });
const DOES: Record<Over, string> = { damage: "damage", healing: "healing", taken: "damage_taken" };

/** The same as the pages, as data. Addresses are full ones, so they can be followed from anywhere. */
export class Api {
  readonly base: URL;
  constructor(base: URL) { this.base = base; }
  private at = (p: string) => new URL(p, this.base).href;
  to = (kind: "runs" | "players" | "guilds", address: string) => ({ page: this.at(`/${kind.slice(0, -1)}/${address}`), api: this.at(`/api/v1/${kind}/${address}`) });
  private about(s: Full) { const r = s.run; return { ...this.to("runs", s.address), sample: yes(s.sample), public: s.public, live: !!r.live, realm: r.realm, project: r.project, version: r.version, place: r.place, difficulty: r.difficulty, started: new Date(r.startedAt).toISOString(), length_seconds: round(r.length), finished: r.finished }; }
  private brief = (s: Full): Row => { const r = s.run; return { ...this.about(s), players: r.players.length, attempts: r.attempts.length, bosses_defeated: r.attempts.filter((a) => a.won).length, deaths: r.deaths.length }; };
  private facts(s: Full) { return { ...this.about(s), missing: yes(s.run.missing), recorded: s.run.sends.join(", ") }; }
  private line = (r: Run) => `${r.place}, ${r.difficulty}, ${groupSize(r.players.length).toLowerCase()}, ${clock(r.length)}${r.live ? " so far" : r.finished ? "" : ", not finished"}. ${verdict(r).join(" ")}`;
  runs(l: Full[]): Answer { return { summary: l.length ? `${l.length} public ${plural(l.length, "run")}, the newest first.` : "No public runs yet.", facts: {}, lists: { runs: l.map(this.brief) } }; }

  /* ---------- one run ---------- */
  private who(r: Run) { const names = labels(r); return (i: number) => ({ player: i + 1, name: names[i] }); }
  private players(r: Run, x: Sum): Row[] {
    const who = this.who(r), does = parts(r);
    return r.players.map((p, i) => ({ ...who(i), anonymous: yes(!p.name), class: p.cls, role: does[i]?.role, role_guessed: yes(does[i]?.guessed), guild: p.guild, ...this.did(r, x, i) }));
  }
  /** What isn't recorded is left out, because it isn't zero. */
  private did(r: Run, x: Sum, i: number): Row {
    const hits = r.sends.includes("hit"), heals = r.sends.includes("heal");
    return { ...(hits ? { damage: x.damage[i], damage_per_second: per(x.damage[i], x.length) } : {}), ...(heals ? { healing: x.healing[i], healing_per_second: per(x.healing[i], x.length) } : {}), ...(hits ? { damage_taken: x.taken[i] } : {}), ...(x.active ? { active_seconds: round(x.active[i], 10), active_percent: round((100 * Math.min(x.active[i], x.length)) / Math.max(1, x.length), 10) } : {}), deaths: x.deaths[i] };
  }
  private detail(r: Run, x: Sum, of: Row = {}): Partial<Record<List, Row[]>> {
    const who = this.who(r), d = x.detail, on = (h: Held): Row => ({ seconds_on: round(h.time), percent_on: round(100 * shareOn(h, x.length), 10), times: h.n, most_stacks: h.most });
    return {
      abilities: (d?.did ?? []).map((u) => ({ ...of, ...who(u.player), ability: u.ability, does: u.heal ? "healing" : "damage", total: u.total, uses: u.n, critical: u.crits, multi_hits: u.multis, biggest: u.most, too_much: u.over, missed: u.missed })),
      hits_taken: (d?.took ?? []).map((b) => ({ ...of, ...who(b.player), ability: b.ability, from: b.by, total: b.total, hits: b.n, critical: b.crits, multi_hits: b.multis, biggest: b.most, shielded: b.stopped, missed: b.missed })),
      targets: (d?.to ?? []).map((t) => ({ ...of, ...who(t.player), does: t.heal ? "healing" : "damage", to: t.ally === undefined ? t.to : who(t.ally).name, on_boss: yes(t.boss), total: t.total, hits: t.n, too_much: t.over, shielded: t.heal ? undefined : t.stopped })),
      interrupts: (d?.stops ?? []).map((y) => ({ ...of, ...who(y.player), ability: y.ability, from: y.of, times: y.n })),
      buffs: (d?.held ?? []).map((h) => ({ ...of, ...(h.player === undefined ? {} : who(h.player)), on_boss: yes(h.player === undefined), ability: h.ability, harmful: yes(h.harmful), ...on(h) })),
      buffs_given: (d?.gave ?? []).map((h) => ({ ...of, ...who(h.player), ability: h.ability, harmful: yes(h.harmful), to: h.ally === undefined ? h.to : who(h.ally).name, on_boss: yes(h.ally === undefined), ...on(h) })),
      dispels: (d?.dispels ?? []).map((y) => ({ ...of, ...who(y.player), ability: y.ability, harmful: yes(y.harmful), to: y.ally === undefined ? y.to : who(y.ally).name, times: y.n })),
      moments: this.moments(r, d?.moments, of),
      moment_players: d?.moments?.length ? ((m) => m.players.map((p, i): Row => ({ ...of, ...who(i), moment_damage: p.moment, moment_damage_per_second: per(p.moment, m.time), other_damage: p.other, other_damage_per_second: per(p.other, m.rest), moment_percent: round((100 * p.moment) / Math.max(1, x.damage[i]), 10) })))(inside(d.moments, x.damage, x.length)) : [],
      armor_broken: (d?.broke ?? []).map((b) => ({ ...of, ...who(b.player), count: b.n })),
    };
  }
  private moments(r: Run, l: Moment[] = [], of: Row = {}): Row[] { const who = this.who(r); return l.map((m) => { const all = sum(m.damage); return { ...of, ...(m.attempt === undefined ? {} : { attempt: m.attempt + 1, boss: r.attempts[m.attempt].boss }), attempt_seconds: round(m.t), length_seconds: round(m.length), to: m.to, ...(m.by === undefined ? {} : who(m.by)), ability: m.cast, damage: all, damage_per_second: per(all, m.length) }; }); }
  private deaths(r: Run, address?: string, only?: number): Row[] {
    const who = this.who(r);
    return r.deaths.flatMap((d, i) => (only !== undefined && d.attempt !== only ? [] : [{ death: i + 1, at_seconds: round(d.t), attempt: d.attempt < 0 ? undefined : d.attempt + 1, boss: r.attempts[d.attempt]?.boss, ...who(d.player), cause: d.cause, from: d.by === UNKNOWN || d.by === GROUND ? undefined : d.by, ...(address ? { events: `${this.to("runs", address).api}/events?death=${i + 1}` } : {}) }]));
  }
  private bossHealth = (r: Run, only?: number): Row[] => r.attempts.flatMap((a, i) => (only !== undefined && i !== only ? [] : a.boss_health.map((h) => ({ attempt: i + 1, boss: a.boss, at_seconds: round(h.t), boss_health_percent: h.h }))));
  private inside(r: Run, address?: string): Partial<Record<List, Row[]>> {
    const who = this.who(r), sums = r.attempts.map((_, i) => single(r, i)), all = { attempts: sums.length, length: sum(sums.map((x) => x.length)), damage: [], healing: [], taken: [], deaths: [] } as Sum, api = address && this.to("runs", address).api, each = (f: (x: Sum) => number[]) => r.players.map((_, p) => sum(sums.map((x) => f(x)[p])));
    Object.assign(all, { damage: each((x) => x.damage), healing: each((x) => x.healing), taken: each((x) => x.taken), deaths: r.players.map((_, p) => r.deaths.filter((d) => d.player === p).length), ...(sums.length && sums.every((x) => x.active) ? { active: each((x) => x.active!) } : {}) });
    const details = sums.map((x, i) => this.detail(r, x, { attempt: i + 1, boss: r.attempts[i].boss })), join = (k: List) => details.flatMap((d) => d[k] ?? []);
    return {
      players: this.players(r, all),
      attempts: r.attempts.map((a, i) => ({ attempt: i + 1, boss: a.boss, try: a.no, result: a.won ? "defeated" : a.going ? "fighting" : a.reset ? "reset" : "failed", boss_left_percent: a.left ?? undefined, start_seconds: round(a.start), length_seconds: round(a.length), deaths: sum(sums[i].deaths), ...(api ? { graphs: `${api}/graphs/${i + 1}`, events: `${api}/events?attempt=${i + 1}` } : {}) })),
      attempt_players: sums.flatMap((x, i) => r.players.map((_, p) => ({ attempt: i + 1, boss: r.attempts[i].boss, ...who(p), ...this.did(r, x, p) }))),
      abilities: join("abilities"), hits_taken: join("hits_taken"), targets: join("targets"), interrupts: join("interrupts"), moments: join("moments"), moment_players: join("moment_players"), armor_broken: join("armor_broken"), buffs: join("buffs"), buffs_given: join("buffs_given"), dispels: join("dispels"),
      deaths: this.deaths(r, address),
      loot: r.attempts.flatMap((a, i) => (a.loot ?? []).flatMap((d): Row[] => { const drop = { attempt: i + 1, boss: d.boss, at_seconds: round(d.t), item: d.item, item_name: d.name, count: d.count }, left = d.count - sum(d.awards.map((w) => w.count)); return [...d.awards.map((w) => ({ ...drop, ...who(w.player), received: w.count })), ...(left ? [drop] : [])]; })),
      health: r.health.map((h) => ({ at_seconds: round(h.t), health_percent: round(h.h) })), boss_health: this.bossHealth(r),
    };
  }
  run(s: Full): Answer { return { summary: this.line(s.run), facts: this.facts(s), lists: this.inside(s.run, s.address) }; }
  now(n: Now): Answer {
    const { players, attempts, attempt_players, deaths, health, boss_health } = this.inside(n.run);
    return { summary: `${n.kind === "live" ? "Happening now" : n.kind === "replay" ? `A run from ${n.when}, played again` : "A made-up run"}: ${this.line(n.run)}`, facts: { kind: n.kind, ...(n.address ? this.to("runs", n.address) : {}), when: n.when || undefined, at_seconds: round(n.at), place: n.run.place, difficulty: n.run.difficulty, length_seconds: round(n.run.length) }, lists: { players, attempts, attempt_players, deaths, health, boss_health } };
  }
  totals(s: Full, { which, boss, deaths, cut }: Of): Answer {
    const r = s.run, x = cut ?? together(r, which, boss);
    return { summary: `${x?.attempts ?? 0} ${which === "all" ? "" : WHICH[which].toLowerCase() + " "}${plural(x?.attempts ?? 0, "attempt")}${boss ? ` at ${boss}` : ""} added up, ${clock(x?.length ?? 0)} of fighting${deaths ? `. Each failed attempt ends at death ${deaths}, without single abilities` : ""}.`, facts: { ...this.facts(s), which, boss, up_to_death: deaths, attempts: x?.attempts ?? 0, length_seconds: round(x?.length ?? 0) }, lists: { players: x ? this.players(r, x) : [], ...this.detail(r, x ?? ({} as Sum)) } };
  }
  graph(s: Full, n: number, x: Curves): Answer {
    const r = s.run, a = r.attempts[n], who = this.who(r), when = (i: number) => round(i * x.step);
    return { summary: `${a.boss}, attempt ${a.no}: ${outcome(a)}, ${clock(a.length)}, in steps of ${x.step} ${plural(x.step, "second")}.${x.players.length < r.players.length ? " Only the eight with the most damage and four more with the most healing are in it." : ""}`, facts: { ...this.facts(s), attempt: n + 1, boss: a.boss, start_seconds: round(x.start), length_seconds: round(x.length), step_seconds: x.step }, lists: {
      steps: x.everyone.damage.flatMap((_, i) => x.players.map((p) => ({ attempt_seconds: when(i), ...who(p.player), damage: p.damage[i], healing: p.healing[i], damage_taken: p.taken[i] }))),
      ability_steps: x.abilities.flatMap((c) => c.n.flatMap((n, i) => (n ? [{ attempt_seconds: when(c.from + i), ...who(c.player), ability: c.ability, does: DOES[c.kind], from: c.by, amount: n }] : []))),
      buff_steps: (x.bands ?? []).flatMap((b) => (b.all || b.giver !== undefined ? [] : b.n.flatMap((n, i) => (n ? [{ attempt_seconds: when(b.from + i), ability: b.ability, harmful: yes(b.harmful), to: b.player === undefined ? b.to : who(b.player).name, on_boss: yes(b.player === undefined), seconds_on: n }] : [])))),
      moments: this.moments(r, a.detail?.moments, { attempt: n + 1, boss: a.boss }), armor_steps: (x.armor ?? []).flatMap((q) => q.at.map(([t, k]) => ({ attempt_seconds: round(t), to: q.to, armor: k }))),
      boss_health: this.bossHealth(r, n), deaths: this.deaths(r, s.address, n),
    } };
  }
  event = (l: Line): Row => ({ at_seconds: l.t, kind: l.kind, from: l.by === UNKNOWN ? undefined : l.by, ability: l.ability === UNKNOWN ? undefined : l.ability, to: l.to, amount: l.n, critical: yes(l.marks.includes("critical")), multi_hit: yes(l.marks.includes("multi-hit")), over_time: yes(l.marks.includes("over time")), shielded: l.stopped, too_much: l.over, why: l.why, harmful: yes(l.harmful), stacks: l.stacks, lasts_seconds: l.lasts, health_before_percent: l.health });
  events(x: Events): Answer {
    const l = x.found?.lines ?? [], r = x.run.run, a = x.attempt === undefined ? undefined : r.attempts[x.attempt], d = x.death === undefined ? undefined : r.deaths[x.death];
    return { summary: x.found ? `${l.length} ${plural(l.length, "event")}${d ? ` in the ten seconds before a death at ${clock(d.t)}` : a ? ` in attempt ${x.attempt! + 1}, ${a.boss}` : ""}${x.found.next ? ", and there are more: follow `next`" : ""}.` : "The recording of this run is gone. Its results are still there.", facts: { ...this.facts(x.run), recording_kept: !!x.found, next: x.found?.next && this.at(`/api/v1/runs/${x.run.address}/events?${x.query}${x.query ? "&" : ""}at=${x.found.next}`) }, lists: { events: l.map(this.event) } };
  }
  compare(a: Full, b?: Full): Answer {
    const numbers = b ? compareTables(a.run, b.run).flatMap((t, i) => t.rows.map((x): Row => ({ boss: i ? t.title : undefined, ...two(x) }))) : [];
    return { summary: b ? `Two runs of ${a.run.place}: ${clock(a.run.length)} and ${clock(b.run.length)}.` : "There's no other public run to set beside this one yet.", facts: {}, lists: { runs: [a, ...(b ? [b] : [])].map(this.brief), numbers } };
  }

  beside({ run: s, pair }: Beside): Answer {
    const r = s.run, [first_side, second_side] = called(r, pair), side = pair.map((p) => `${r.attempts[p.attempt].boss}, attempt ${p.attempt + 1}`);
    return { summary: `${first_side} (${side[0]}) beside ${second_side} (${side[1]}).`, facts: { ...this.facts(s), first_side, second_side }, lists: {
      numbers: besideRows(r, pair).map(two),
      both_abilities: besideAbilities(r, pair).map((x) => ({ ability: x.ability, does: x.does, from: x.by, first: x.a?.total, first_uses: x.a?.n, second: x.b?.total, second_uses: x.b?.n, difference: (x.a?.total ?? 0) - (x.b?.total ?? 0) })),
    } };
  }

  /* ---------- players, guilds, and rankings ---------- */
  private own = (seen: Seen[]): Row[] => bests(seen).map((b) => ({ boss: b.boss, place: b.place, difficulty: b.difficulty, players: b.players, tries: b.tries, won: b.won, fastest_seconds: b.fastest === undefined ? undefined : round(b.fastest), best_damage_per_second: b.damage && round(b.damage.best), usual_damage_per_second: b.damage && round(b.damage.usual), best_healing_per_second: b.healing && round(b.healing.best), usual_healing_per_second: b.healing && round(b.healing.usual) }));
  private counted = (s: Stats) => ({ runs_finished: s.finished, hours: round(s.hours), bosses_defeated: s.bosses, deaths: s.deaths });
  private both = (s: Stats): Partial<Record<List, Row[]>> => ({ records: s.records.map((r) => ({ ...r })), killers: s.killers.map((k) => ({ from: k.by, times: k.n })) });
  private sayStats = (s: Stats) => `${s.runs} ${plural(s.runs, "run")}, ${s.finished} finished, ${s.bosses} ${plural(s.bosses, "boss", "bosses")} down, ${s.deaths} ${plural(s.deaths, "death")}.`;
  player(p: Person): Answer {
    const n = p.runs.find((r) => r.run.players[r.slot]?.name), me = n?.run.players[n.slot], s = stats(p.seen);
    return { summary: `${me?.name ?? "A player"}${me ? `, ${me.cls}` : ""}, on ${p.realm}: ${this.sayStats(s)}`, facts: { ...this.to("players", p.address), realm: p.realm, name: me?.name, class: me?.cls, guild: me?.guild, ...this.counted(s) }, lists: { runs: p.runs.map((r) => ({ ...this.brief(r), player: r.slot + 1 })), bosses: this.own(p.seen), standings: p.standings.map((x) => ({ boss: x.boss, place: x.place, difficulty: x.difficulty, players: x.players, version: x.version, class: x.cls, does: x.kind, per_second: round(x.value), others: x.others, ahead_of_percent: ahead(x.below, x.others) })), ...this.both(s) } };
  }
  guild(g: Guild): Answer {
    const seen = g.runs.map((r) => ({ run: r.run, me: -1 })), s = stats(seen), came = g.name ? attendance(g.runs.map((r) => r.run), g.name, 100) : undefined;
    return { summary: `${g.name ?? "A guild"}, on ${g.realm}: ${this.sayStats(s)}`, facts: { ...this.to("guilds", g.address), realm: g.realm, name: g.name ?? undefined, ...this.counted(s) }, lists: { runs: g.runs.map(this.brief), bosses: this.own(seen), roster: g.name ? roster(g.runs.map((r) => r.run), g.name).map((m) => ({ name: m.name, class: m.cls, runs: m.runs })) : [], attendance: came ? came.runs.flatMap((at, i) => came.members.filter((m) => m.there[i]).map((m) => ({ started: new Date(g.runs[at].run.startedAt).toISOString(), place: g.runs[at].run.place, run: this.to("runs", g.runs[at].address).page, name: m.name, class: m.cls }))) : [], ...this.both(s) } };
  }
  private board = (k: Listed | Board["same"], more = {}) => ({ page: this.at(rankingAt(k, more)), api: this.at("/api/v1" + rankingAt(k, more)) });
  rankings(l: Listed[]): Answer { return { summary: l.length ? `${l.length} ${plural(l.length, "ranking")}. Each place, difficulty, group size, server, and version has its own.` : "Nothing is ranked yet.", facts: {}, lists: { rankings: l.map((x) => ({ ...this.board(x), sample: yes(x.sample), realm: x.realm, version: x.version, place: x.place, difficulty: x.difficulty, players: x.players, runs: x.runs, started: new Date(x.latest).toISOString() })) } }; }
  ranking(b: Board): Answer {
    const from = (x: Placed) => ({ started: new Date(x.started_at).toISOString(), run: this.to("runs", x.address).page }), who = (l: Player[]) => labels({ players: l } as Run).join(", "), best = (does: string, l: Board["damage"]): Row[] => l.map((x) => ({ does, boss: x.boss, rank: x.place, of: x.of, per_second: round(x.value), name: x.player.name ?? x.player.cls, class: x.player.cls, role: x.player.role, guild: x.player.guild, ...from(x) }));
    return { summary: `The best of ${whole(b.versions.find((x) => x.version === b.same.version)?.runs ?? 0)} public runs of ${b.same.place}, ${b.same.difficulty}, ${groupSize(b.same.players).toLowerCase()}, on ${b.same.realm} ${b.same.version}. Everyone appears once, with their best.`, facts: { ...this.board(b.same, { boss: b.boss, class: b.cls }), sample: yes(b.sample), ...b.same, boss: b.boss, class: b.cls, bosses: b.bosses.join("; "), classes: b.classes.join("; ") }, lists: {
      groups: b.groups.map((g) => ({ kind: { run: "fastest run", deaths: "fewest deaths", kill: "fastest kill" }[g.kind], boss: g.boss || undefined, rank: g.place, of: g.of, ...(g.kind === "deaths" ? { deaths: g.value } : { seconds: round(g.value) }), guild: g.guild ?? undefined, members: who(g.players), ...from(g) })),
      class_numbers: b.spread.map((x) => ({ class: x.cls, does: x.kind, boss: b.boss, players: x.players, middle_per_second: round(x.middle), lower_quarter_per_second: round(x.low), upper_quarter_per_second: round(x.high), best_per_second: round(x.best) })),
      best_players: [...best("damage", b.damage), ...best("healing", b.healing)],
    } };
  }
  notes(l: Note[], version: string): Answer { return { summary: `FCON ${version}: ${l[0]?.heading ?? ""}`, facts: { version }, lists: { notes: l.map((n) => ({ ...n, changes: n.changes.join(" ") })) } }; }
}

/* ---------- how it's written down ---------- */
export const json = (a: Answer, guide: string) => ({ guide, summary: a.summary, ...a.facts, ...a.lists });
/** A text that a spreadsheet would take for a formula stays a text. */
const cell = (v: Value): string => { if (v === undefined || v === null) return ""; const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : String(v); return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
export const csvLine = (fields: string[], r: Row): string => fields.map((f) => cell(r[f])).join(",") + "\r\n";
/** Only the columns that have something. */
export function csv(fields: string[], rows: Row[], all = true): string { const l = all ? fields : fields.filter((f) => rows.some((r) => r[f] !== undefined)); return l.join(",") + "\r\n" + rows.map((r) => csvLine(l, r)).join(""); }
/** Everything to read or paste. Long lists of measurements are only named. */
const MOST = 400;
export function text(a: Answer, guide: string, self: string, fields: (l: List) => string[]): string {
  const lists = Object.entries(a.lists) as [List, Row[]][], ask = (l: string) => self + (self.includes("?") ? "&" : "?") + `format=csv&list=${l}`;
  return `${a.summary}\n\n${Object.entries(a.facts).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join("\n")}\nguide: ${guide}\n${lists.filter(([, l]) => l.length).map(([k, l]) => `\n## ${k}\n${l.length > MOST ? `${l.length} rows: ${ask(k)}\n` : csv(fields(k), l, false).replaceAll("\r\n", "\n")}`).join("")}`;
}
