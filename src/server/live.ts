import { bare, BadStream, RunBuilder } from "../lib/build.ts";
import { ago, more } from "../lib/play.ts";
import type { Run, Words } from "../lib/types.ts";
import { readBatch, wrong } from "./check.ts";
import type { Row, Server, Store } from "./db.ts";
import { MADE, stream } from "./sample.ts";

/** What a page gets while it's open: the whole run once, then only what's new. */
export type Tell = (event: "run" | "more" | "over", data: unknown) => void;
interface Open { id: string; address: string; b: RunBuilder; next: number; watchers: Map<Tell, { health: number }> }
export interface Now { playing?: string; kind: "live" | "replay" | "sample"; address?: string; run: Run; at: number; speed: number; when: string }

export const QUIET_MINUTES = 5, SPEED = 10, MOST_BATCH = 1024 * 1024;
const LOST_MINUTES = 60;
const REST = 15;

/** The runs that are going on, kept in memory. If FCON restarts, they're put together again from their batches. One FCON at a time. */
export class Live {
  private readonly db: Store;
  private readonly open = new Map<string, Open>();
  private readonly turn = new Map<string, Promise<unknown>>();
  /** When we last had everything a server had to say. */
  private readonly current = new Map<string, number>();
  private featured?: string;
  private choosing?: Promise<Now>;
  private playing: { run: Run; kind: "replay" | "sample"; key?: string; address?: string; when: string; since: number; switchAt?: number } | undefined;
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
    const b = new RunBuilder(row);
    for (const text of await this.db.batches(row.id)) for (const e of readBatch(text)) b.push(e);
    b.isPublic = undefined;
    const again = this.open.get(k);
    if (again) return again;
    const o: Open = { id: row.id, address: row.address, b, next: row.next, watchers: new Map() };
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
      const b = o?.b ?? new RunBuilder(server);
      let who = false;
      try {
        if (Buffer.byteLength(text) > MOST_BATCH) throw new BadStream("It's too large.");
        readBatch(text).forEach((e, i) => { try { b.push(e); } catch (x) { throw x instanceof BadStream ? wrong(i, x.message) : x; } who ||= e.e === "player" || e.e === "guild"; });
        if (n === 0 && b.run().startedAt > Date.now() + 600_000) throw wrong(0, "The run starts in the future.");
      } catch (x) {
        if (!(x instanceof BadStream)) throw x;
        if (o) { this.open.delete(k); const row = await this.db.byKey(server.id, key); if (row) await this.cut(await this.load(row), k, o.watchers); }
        return `${x.line ? `Event ${x.line}: ` : ""}${x.message}`;
      }
      let kept: { id: string; address: string };
      try { kept = await this.db.keep(server.id, key, n, text, b, who); } catch (x) { this.open.delete(k); if (o) for (const tell of o.watchers.keys()) tell("over", {}); throw x; }
      if (!o) this.open.set(k, (o = { ...kept, b, next: 0, watchers: new Map() }));
      o.next = n + 1;
      this.tellAll(o, b.over);
      if (b.over) this.open.delete(k);
    });
  }
  private async cut(o: Open, k: string, watchers = o.watchers): Promise<void> {
    o.b.cut();
    let run: Run | null = null;
    try { run = o.b.run(); } catch { /* It never had a player. */ }
    await this.db.closeRun(o.id, run, o.b.words());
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
      await this.db.again(row.id, b?.run() ?? row.run!, b?.words(), b ? texts : []);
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
    if (!o?.watchers.size) return;
    const run = bare(o.b.run());
    for (const [tell, seen] of o.watchers) { tell("more", more(run, seen.health)); seen.health = run.health.length; }
    // The final batch may be the only one that records the outcome.
    if (over) { for (const tell of o.watchers.keys()) tell("over", {}); o.watchers.clear(); }
  }
  /** Starts telling a page what happens. Returns how to stop. */
  async watch(row: Row, tell: Tell): Promise<() => void> {
    const o = await this.load(row), run = bare(o.b.run());
    tell("run", run);
    o.watchers.set(tell, { health: run.health.length });
    return () => { o.watchers.delete(tell); };
  }
  /** The run on a page: finished ones from the database, live ones from memory. */
  async full<T extends Row>(row: T): Promise<T & { run: Run }> { return { ...row, run: row.run ?? (await this.load(row)).b.run() }; }

  /** One selection and one replay clock for everyone watching the front page. */
  now(): Promise<Now> {
    return this.choosing ??= this.choose().finally(() => { this.choosing = undefined; });
  }
  private async choose(): Promise<Now> {
    const rows = await this.db.publicLive();
    const live = (await Promise.all(rows.map((row) => this.load(row)))).filter((o) => !o.b.replay && !o.b.over);
    const fights = live.filter((o) => o.b.fighting);
    const pool = fights.length ? fights : live;
    const next = pool.find((s) => s.address === this.featured) ?? pool.at(-1);
    let p = this.playing;
    const t = Date.now();
    // Remember the end of the current attempt even if polling skips the gap between attempts.
    if (p?.kind === "replay" && next && p.switchAt === undefined) {
      const at = (t - p.since) * SPEED / 1000;
      const fight = p.run.attempts.find((a) => a.start <= at && at < a.start + a.length);
      p.switchAt = fight ? p.since + (fight.start + fight.length) * 1000 / SPEED : t;
    }
    if (next && t >= (p?.switchAt ?? t)) {
      this.playing = undefined;
      this.featured = next.address;
      const run = bare(next.b.run());
      return { kind: "live", address: next.address, run, at: run.length, speed: 1, when: "" };
    }
    this.featured = undefined;
    if (p && !next) p.switchAt = undefined;
    if (!p || t - p.since >= (p.run.length / SPEED + REST) * 1000) {
      const old = await this.db.forReplay(p?.address);
      const run = bare(old?.run ?? made());
      const since = Date.now() - (run.attempts[0]?.start ?? 0) * 1000 / SPEED;
      this.playing = p = old ? { run, kind: "replay", key: `${old.server_id}/${old.key}`, address: old.address, when: ago(run.startedAt, t), since } : { run, kind: "sample", when: "", since };
    }
    return { playing: String(p.since), kind: p.kind, ...(p.address ? { address: p.address } : {}), run: p.run, at: Math.min(p.run.length, ((Date.now() - p.since) / 1000) * SPEED), speed: SPEED, when: p.when };
  }
}
/** A made-up run, for a site that has none of its own yet. */
function made(): Run {
  const b = new RunBuilder({ realm: "Sample", project: "Sample" });
  for (const e of stream(MADE[Math.floor(Math.random() * 3)], Date.now())) b.push(e);
  return { ...b.run(), startedAt: 0 };
}
