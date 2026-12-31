import { bare, BadStream, RunBuilder } from "../lib/build.ts";
import { ago, anonymous, more } from "../lib/play.ts";
import type { Run } from "../lib/types.ts";
import { readBatch, wrong } from "./check.ts";
import type { Row, Server, Store } from "./db.ts";
import { MADE, stream } from "./sample.ts";

/** What a page gets while it's open: the whole run once, then only what's new. */
export type Tell = (event: "run" | "more" | "over", data: unknown) => void;
interface Open { id: string; address: string; b: RunBuilder; next: number; watchers: Map<Tell, { health: number }> }
export type Answer = { status: 200; next: number; address: string } | { status: 409; next: number } | { status: 410 } | { status: 422; error: string; line?: number };
export interface Now { kind: "live" | "replay" | "sample"; address?: string; run: Run; at: number; speed: number; when: string }

export const QUIET_MINUTES = 5, SPEED = 10;
const REST = 15;

/** The runs that are going on, kept in memory. If FCON restarts, they're put together again from their batches. One FCON at a time. */
export class Live {
  private readonly db: Store;
  private readonly open = new Map<string, Open>();
  private readonly turn = new Map<string, Promise<unknown>>();
  private playing: { run: Run; kind: "replay" | "sample"; when: string; since: number } | undefined;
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

  take(server: Server, key: string, n: number, text: string): Promise<Answer> {
    const k = `${server.id}/${key}`;
    return this.inTurn(k, async () => {
      let o = this.open.get(k);
      if (!o) {
        const row = await this.db.byKey(server.id, key);
        if (row && n < row.next) return { status: 200, next: row.next, address: row.address };
        if (row && row.state !== "live") return { status: 410 };
        if (row) o = await this.load(row);
      }
      const next = o?.next ?? 0;
      if (n < next) return { status: 200, next, address: o!.address };
      if (n > next) return { status: 409, next };
      const b = o?.b ?? new RunBuilder(server);
      let who = false;
      try {
        readBatch(text).forEach((e, i) => { try { b.push(e); } catch (x) { throw x instanceof BadStream ? wrong(i, x.message) : x; } who ||= e.e === "player" || e.e === "guild"; });
        if (n === 0 && b.run().startedAt > Date.now() + 600_000) throw wrong(0, "The run starts in the future.");
      } catch (x) {
        if (!(x instanceof BadStream)) throw x;
        // The sender gives up on this run now, so it ends where the last good batch left it.
        if (o) { this.open.delete(k); const row = await this.db.byKey(server.id, key); if (row) await this.cut(await this.load(row), k, o.watchers); }
        return { status: 422, error: x.message, line: x.line };
      }
      let kept: { id: string; address: string };
      try { kept = await this.db.keep(server.id, key, n, text, b, who); } catch (x) { this.open.delete(k); this.tellAll(o, true); throw x; }
      if (!o) this.open.set(k, (o = { ...kept, b, next: 0, watchers: new Map() }));
      o.next = n + 1;
      this.tellAll(o, b.over);
      if (b.over) this.open.delete(k);
      return { status: 200, next: o.next, address: o.address };
    });
  }
  private async cut(o: Open, k: string, watchers = o.watchers): Promise<void> {
    o.b.cut();
    let run: Run | null = null;
    try { run = o.b.run(); } catch { /* It never had a player. */ }
    await this.db.closeRun(o.id, run);
    this.open.delete(k);
    for (const tell of watchers.keys()) tell("over", {});
  }
  /** Ends the runs nobody has heard from. */
  async sweep(minutes = QUIET_MINUTES): Promise<void> {
    for (const row of await this.db.quiet(minutes)) { const k = `${row.server_id}/${row.key}`; await this.inTurn(k, async () => this.cut(await this.load(row), k)); }
  }
  /** After an opt-out. What's in memory has to forget as well. */
  async forget(server: Server, who: string): Promise<void> {
    // Every run of this server waits, so no batch slips in between the two.
    let go = () => {};
    const done = new Promise<void>((r) => { go = r; }), mine = [...this.open.keys()].filter((k) => k.startsWith(server.id + "/"));
    await Promise.all(mine.map((k) => new Promise<void>((here) => void this.inTurn(k, async () => { here(); await done; }))));
    try { await this.db.forget(server.id, who); for (const k of mine) this.open.get(k)?.b.forget(who); } finally { go(); }
    this.playing = undefined;
  }

  private tellAll(o: Open | undefined, over: boolean): void {
    if (!o?.watchers.size) return;
    if (over) { for (const tell of o.watchers.keys()) tell("over", {}); o.watchers.clear(); return; }
    const run = bare(o.b.run());
    for (const [tell, seen] of o.watchers) { tell("more", more(run, seen.health)); seen.health = run.health.length; }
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

  /** What the front page plays: a public run that's going on, or an older one with nobody's name in it. Everyone sees the same. */
  async now(): Promise<Now> {
    const live = (await this.db.publicLive()).at(-1);
    if (live) { const s = await this.full(live); return { kind: "live", address: s.address, run: bare(s.run), at: s.run.length, speed: 1, when: "" }; }
    let p = this.playing;
    if (!p || Date.now() - p.since > (p.run.length / SPEED + REST) * 1000) {
      const old = await this.db.forReplay();
      this.playing = p = old ? { run: anonymous(old), kind: "replay", when: ago(old.startedAt, Date.now()), since: Date.now() } : { run: bare(made()), kind: "sample", when: "", since: Date.now() };
    }
    return { kind: p.kind, run: p.run, at: Math.min(p.run.length, ((Date.now() - p.since) / 1000) * SPEED), speed: SPEED, when: p.when };
  }
}
/** A made-up run, for a site that has none of its own yet. */
function made(): Run {
  const b = new RunBuilder({ realm: "Sample", project: "Sample" });
  for (const e of stream(MADE[Math.floor(Math.random() * 3)], Date.now())) b.push(e);
  return { ...b.run(), startedAt: 0 };
}
