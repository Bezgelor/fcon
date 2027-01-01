import { bare, BadStream, RunBuilder, type Event } from "../lib/build.ts";
import { AFTER, cast, Film, showing, SHOWN, type Reel1 } from "../lib/fight.ts";
import { ago, FIGHT, more, reel, type Reel } from "../lib/play.ts";
import type { Run, Words } from "../lib/types.ts";
import { readBatch, wrong } from "./check.ts";
import type { Curves } from "../lib/curves.ts";
import { graphs, type Row, type Server, type Store } from "./db.ts";
import { MADE, stream } from "./sample.ts";

/** What a page gets while it's open: the whole run once, then only what's new. */
export type Tell = (event: "run" | "more" | "beats" | "over", data: unknown) => void;
interface Open { id: string; address: string; b: RunBuilder; film: Film; cast: number[]; castAt: number; /** When its last fight ended, by our clock. */ fought: number; /** When its server last sent something. */ heard: number; next: number; watchers: Map<Tell, { health: number }> }
export interface Now { playing?: string; kind: "live" | "replay" | "sample"; address?: string; run: Run; at: number; speed: number; when: string }

export const QUIET_MINUTES = 5, MOST_BATCH = 1024 * 1024;
const LOST_MINUTES = 60;
const REST = 15;
/** In a crowd, who we draw may change this often, in seconds. */
const RECAST = 15;
/** How long the front page stays with a fight that ended. A page looks for something new every 4 seconds, so the map never comes up in between. */
const OUTCOME = (AFTER - 3) * 1000;
/** A fight sends something every second. A quiet server still says so every 15 seconds. After this much silence it is gone, and nobody wants to watch a picture that stands still. */
const SILENT = 30_000;

/** The runs that are going on, kept in memory. If FCON restarts, they're put together again from their batches. One FCON at a time. */
export class Live {
  private readonly db: Store;
  private readonly open = new Map<string, Open>();
  private readonly turn = new Map<string, Promise<unknown>>();
  /** When we last had everything a server had to say. */
  private readonly current = new Map<string, number>();
  private featured?: string;
  private choosing?: Promise<Now>;
  private playing: { run: Run; kind: "replay" | "sample"; key?: string; address?: string; when: string; since: number; reel: Reel; events?: Event[]; switchAt?: number } | undefined;
  constructor(db: Store) { this.db = db; }

  /** One at a time for each run. */
  private inTurn<T>(k: string, work: () => Promise<T>): Promise<T> {
    const p = (this.turn.get(k) ?? Promise.resolve()).then(work, work), done = p.catch(() => {}).then(() => { if (this.turn.get(k) === done) this.turn.delete(k); });
    this.turn.set(k, done);
    return p;
  }
  private async load(row: Row): Promise<Open> {
    const k = `${row.server_id}/${row.key}`, known = this.open.get(k);
    if (known) return known;
    const b = new RunBuilder(row), film = new Film();
    for (const text of await this.db.batches(row.id)) for (const e of readBatch(text)) { b.push(e); film.push(e); }
    film.news(); b.isPublic = undefined;
    const again = this.open.get(k);
    if (again) return again;
    const o: Open = { id: row.id, address: row.address, b, film, cast: [], castAt: -RECAST, fought: 0, heard: 0, next: row.next, watchers: new Map() };
    this.open.set(k, o);
    return o;
  }

  /**
   * A batch from a server's feed. One that's here already changes nothing, so a feed can be read again from any place.
   * Returns what's wrong with it, if anything: the run ends then, where the last good batch left it.
   */
  take(server: Server, key: string, n: number, text: string): Promise<string | undefined> {
    const k = `${server.id}/${key}`;
    return this.inTurn(k, async () => {
      let o = this.open.get(k);
      if (!o) {
        const row = await this.db.byKey(server.id, key);
        if (row && row.state !== "live") return;
        if (row) o = await this.load(row);
      }
      const next = o?.next ?? 0;
      if (n < next) return;
      if (n > next) {
        // Without its beginning, a run can't be read. That's normal for one that began before this server's feed does.
        if (!o) return;
        await this.cut(o, k);
        return `Batch ${next} is missing.`;
      }
      const b = o?.b ?? new RunBuilder(server), film = o?.film ?? new Film(), fought = b.fighting;
      let who = false;
      try {
        if (Buffer.byteLength(text) > MOST_BATCH) throw new BadStream("It's too large.");
        readBatch(text).forEach((e, i) => { try { b.push(e); film.push(e); } catch (x) { throw x instanceof BadStream ? wrong(i, x.message) : x; } who ||= e.e === "player" || e.e === "guild"; });
        if (n === 0 && b.run().startedAt > Date.now() + 600_000) throw wrong(0, "The run starts in the future.");
      } catch (x) {
        if (!(x instanceof BadStream)) throw x;
        if (o) { this.open.delete(k); const row = await this.db.byKey(server.id, key); if (row) await this.cut(await this.load(row), k, o.watchers); }
        return `${x.line ? `Event ${x.line}: ` : ""}${x.message}`;
      }
      let kept: { id: string; address: string };
      try { kept = await this.db.keep(server.id, key, n, text, b, who); } catch (x) { this.open.delete(k); if (o) for (const tell of o.watchers.keys()) tell("over", {}); throw x; }
      if (!o) this.open.set(k, (o = { ...kept, b, film, cast: [], castAt: -RECAST, fought: 0, heard: 0, next: 0, watchers: new Map() }));
      o.next = n + 1; o.heard = Date.now();
      if (fought && !b.fighting) o.fought = Date.now();
      this.tellAll(o, b.over);
      if (b.over) this.open.delete(k);
    });
  }
  private async cut(o: Open, k: string, watchers = o.watchers): Promise<void> {
    o.b.cut();
    let run: Run | null = null;
    try { run = o.b.run(); } catch { /* It never had a player. */ }
    await this.db.closeRun(o.id, run, o.b.words(), run ? graphs(o.b, run) : undefined);
    this.open.delete(k);
    for (const tell of watchers.keys()) tell("over", {});
  }
  /**
   * Works out older runs again when the rules for ranking them are new, from their recording as long as that's there.
   * One after the other, so everything else goes on meanwhile.
   */
  async catchUp(stop?: AbortSignal): Promise<void> {
    for (let rows; !stop?.aborted && (rows = await this.db.unmarked()).length; ) for (const row of rows) {
      if (stop?.aborted) return;
      const texts = await this.db.batches(row.id);
      let b: RunBuilder | undefined;
      if (texts.length === row.next) try {
        b = new RunBuilder(row);
        for (const text of texts) for (const e of readBatch(text)) b.push(e);
        if (!b.over) b.cut();
      } catch (x) { if (!(x instanceof BadStream)) throw x; b = undefined; }
      const run = b?.run() ?? row.run!;
      await this.db.again(row.id, run, b?.words(), b ? texts : [], b && graphs(b, run));
    }
  }
  /** The names a run's recording needs, or nothing when they're gone. */
  async words(row: Row): Promise<Words | null> { return row.state === "live" ? (await this.load(row)).b.words() : this.db.wordsOf(row.id); }
  /** We have everything this server has to say up to now. */
  upToDate(server: string): void { this.current.set(server, Date.now()); }
  /** Ends the runs nobody has heard from. While we can't reach their server or are still catching up, they may well be going on, so they get an hour. */
  async sweep(minutes = QUIET_MINUTES): Promise<void> {
    for (const row of await this.db.quiet(minutes)) {
      if (Date.now() - (this.current.get(row.server_id) ?? 0) > 60_000 && row.quiet < LOST_MINUTES) continue;
      const k = `${row.server_id}/${row.key}`;
      await this.inTurn(k, async () => this.cut(await this.load(row), k));
    }
  }
  async setPublic(server: Server, key: string, on: boolean): Promise<void> {
    await this.db.setPublic(server.id, key, on);
    // Discard a selection still being read when the listing changed.
    if (this.choosing) await this.choosing;
    if ((!on && this.playing?.key === `${server.id}/${key}`) || (on && this.playing?.kind === "sample")) this.playing = undefined;
  }
  private tellAll(o: Open | undefined, over: boolean): void {
    if (!o) return;
    const beats = o.film.news();
    // A crowd's blows are only kept for those we draw, so somebody has to be picked even when nobody is watching.
    if (!o.watchers.size && o.b.size <= SHOWN) return;
    const run = bare(o.b.run()), picked = this.pick(o, run);
    if (beats.length) for (const tell of o.watchers.keys()) tell("beats", { attempt: run.attempts.length - 1, cast: picked, beats });
    for (const [tell, seen] of o.watchers) { tell("more", more(run, seen.health)); seen.health = run.health.length; }
    // The final batch may be the only one that records the outcome.
    if (over) { for (const tell of o.watchers.keys()) tell("over", {}); o.watchers.clear(); }
  }
  private pick(o: Open, run: Run): number[] {
    if (run.players.length <= SHOWN || run.length - o.castAt >= RECAST) { o.cast = cast(run, run.attempts.at(-1)); o.castAt = run.length; }
    o.film.only = run.players.length > SHOWN ? new Set(o.cast) : undefined;
    return o.cast;
  }
  /** Starts telling a page what happens. Returns how to stop. */
  async watch(row: Row, tell: Tell): Promise<() => void> {
    const o = await this.load(row), run = bare(o.b.run());
    tell("run", run);
    if (o.film.on) tell("beats", { attempt: run.attempts.length - 1, cast: this.pick(o, run), beats: o.film.beats, whole: true });
    o.watchers.set(tell, { health: run.health.length });
    return () => { o.watchers.delete(tell); };
  }
  /** The run on a page: finished ones from the database, live ones from memory. */
  async full<T extends Row>(row: T): Promise<T & { run: Run }> { return { ...row, run: row.run ?? (await this.load(row)).b.run() }; }

  /** One fight over time, also while it goes on. Nothing when it was over before we kept this and the recording is gone. */
  async graph(row: Row, n: number): Promise<Curves | undefined> { return row.state === "live" ? (await this.load(row)).b.curves(n) : this.db.graph(row.id, n); }

  /** One fight of a run, blow by blow. Nothing when its recording is gone. */
  async fight(row: Row & { run: Run }, n: number): Promise<Reel1 | undefined> {
    const a = row.run.attempts[n], words = a && await this.words(row);
    if (!words) return;
    const who = cast(row.run, a), film = new Film(words), end = (a.start + a.length) * 1000;
    if (row.run.players.length > SHOWN) film.only = new Set(who);
    let found = false;
    for (let from = 0; ; ) {
      const some = await this.db.recording(row.id, from, a.start, a.start + a.length, 20);
      for (const { text } of some) for (const l of text.split("\n")) { if (!l) continue; const e = JSON.parse(l) as Event; if (e.t >= Math.floor(a.start * 1000) && e.t <= end + 1) { found = true; film.push(e); } }
      if (some.length < 20) break;
      from = some[some.length - 1].n + 1;
    }
    return found ? { attempt: n, start: a.start, cast: who, beats: film.beats } : undefined;
  }
  /** The same for the made-up run that's playing on the front page. */
  sampleFight(playing: string, n: number): Reel1 | undefined {
    const p = this.playing, a = p?.run.attempts[n];
    if (!p?.events || !a || String(p.since) !== playing) return;
    const film = new Film();
    for (const e of p.events) if (e.e === "player" || e.e === "ability" || (e.t >= Math.floor(a.start * 1000) && e.t <= (a.start + a.length) * 1000 + 1)) film.push(e);
    return { attempt: n, start: a.start, cast: cast(p.run, a), beats: film.beats };
  }

  /** One selection and one replay clock for everyone watching the front page. */
  now(): Promise<Now> {
    return this.choosing ??= this.choose().finally(() => { this.choosing = undefined; });
  }
  private async choose(): Promise<Now> {
    const rows = await this.db.publicLive();
    const live = (await Promise.all(rows.map((row) => this.load(row)))).filter((o) => !o.b.replay && !o.b.over);
    let p = this.playing;
    const t = Date.now();
    // Only fights. A group that's walking has nothing to watch yet, and it's in the list below with its link.
    const fighting = (o: Open) => o.b.fighting && t - o.heard < SILENT, next = live.find((o) => o.address === this.featured && (fighting(o) || t - o.fought < OUTCOME)) ?? live.findLast(fighting);
    // Remember the end of the current attempt even if polling skips the gap between attempts.
    if (p?.kind === "replay" && next && p.switchAt === undefined) {
      const at = p.reel.at((t - p.since) / 1000), i = showing(p.run, at), fight = p.run.attempts[i];
      p.switchAt = fight ? p.since + p.reel.wall(fight.start + fight.length + AFTER) * 1000 : t;
    }
    if (next && t >= (p?.switchAt ?? t)) {
      this.playing = undefined;
      this.featured = next.address;
      const run = bare(next.b.run());
      return { kind: "live", address: next.address, run, at: run.length, speed: 1, when: "" };
    }
    this.featured = undefined;
    if (p && !next) p.switchAt = undefined;
    if (!p || t - p.since >= (p.reel.length + REST) * 1000) {
      const old = await this.db.forReplay(p?.address);
      const sample = old ? undefined : made(), run = bare(old?.run ?? sample!.run), clock = reel(run);
      const since = Date.now() - Math.ceil(clock.wall(run.attempts[0]?.start ?? 0) * 1000);
      this.playing = p = old ? { run, kind: "replay", key: `${old.server_id}/${old.key}`, address: old.address, when: ago(run.startedAt, t), since, reel: clock } : { run, kind: "sample", when: "", since, reel: clock, events: sample!.events };
    }
    return { playing: String(p.since), kind: p.kind, ...(p.address ? { address: p.address } : {}), run: p.run, at: p.reel.at((Date.now() - p.since) / 1000), speed: FIGHT, when: p.when };
  }
}
/** A made-up run, for a site that has none of its own yet. */
function made(): { run: Run; events: Event[] } {
  const b = new RunBuilder({ realm: "Sample", project: "Sample" }), events = stream(MADE[Math.floor(Math.random() * 3)], Date.now());
  for (const e of events) b.push(e);
  return { run: { ...b.run(), startedAt: 0 }, events };
}
