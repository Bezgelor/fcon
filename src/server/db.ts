import { createHash, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import pg from "pg";
import type { RunBuilder } from "../lib/build.ts";
import type { Run } from "../lib/types.ts";

export interface Server { id: string; realm: string; project: string }
/** A game server whose feed we read. `place` is how far we are; PostgreSQL gives it as text. */
export interface Source extends Server { feed: string; key: string; place: string }
export interface Row { id: string; server_id: string; key: string; address: string; public: boolean; state: "live" | "over" | "cut"; next: number; realm: string; project: string; sample: boolean; run: Run | null }
export interface Found extends Row { slot?: number }

const sha = (s: string) => createHash("sha256").update(s).digest();
/** 128 random bits. An address is the only lock on its page. */
const newAddress = () => randomBytes(16).toString("base64url");
export const newKey = () => "fcon_" + randomBytes(24).toString("base64url");
export const KEEP_DAYS = 90, REPLAY_DAYS = 3, KEEP_SAMPLES = 16;
const ROW = "SELECT r.id, r.server_id, r.key, r.address, r.public, r.state, r.next, s.realm, s.project, s.sample, r.run FROM runs r JOIN servers s ON s.id = r.server_id";

export class Store {
  readonly pool: pg.Pool;
  constructor(url: string) { this.pool = new pg.Pool({ connectionString: url, max: 10 }); this.pool.on("error", (e) => console.error("database:", e.message)); }
  close() { return this.pool.end(); }

  /** Applies new files from migrations/, each once, in order. Two starting together wait for each other. */
  async migrate(folder: URL): Promise<void> {
    await this.all(async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(7126001)");
      await c.query("CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())");
      const done = new Set((await c.query("SELECT name FROM migrations")).rows.map((r) => r.name));
      for (const name of (await readdir(folder)).filter((f) => f.endsWith(".sql")).sort()) {
        if (done.has(name)) continue;
        await c.query(await readFile(new URL(name, folder), "utf8"));
        await c.query("INSERT INTO migrations (name) VALUES ($1)", [name]);
      }
    });
  }
  /** Everything or nothing. */
  private async all<T>(work: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try { await c.query("BEGIN"); const r = await work(c); await c.query("COMMIT"); return r; } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
  }

  /**
   * A game server, with the address of its feed. The key is for both sides: we read the feed with it, and the server asks us for addresses with it.
   * For a realm that's already here the key stays, unless there's another one. With another feed we start from its beginning.
   */
  async addServer(realm: string, project: string, o: { feed?: string; sample?: boolean; key?: string } = {}): Promise<string> {
    return this.all(async (c) => {
      const old = (await c.query("SELECT key FROM servers WHERE realm = $1 FOR UPDATE", [realm])).rows[0], key = o.key ?? old?.key ?? newKey();
      await c.query(`INSERT INTO servers (realm, project, hash, key, feed, sample) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (realm) DO UPDATE SET project = excluded.project, hash = excluded.hash, key = excluded.key, sample = excluded.sample,
        feed = excluded.feed, place = CASE WHEN servers.feed IS DISTINCT FROM excluded.feed THEN 0 ELSE servers.place END`, [realm, project, sha(key), key, o.feed ?? null, !!o.sample]);
      return key;
    });
  }
  async sources(): Promise<Source[]> { return (await this.pool.query("SELECT id, realm, project, feed, key, place FROM servers WHERE feed IS NOT NULL ORDER BY id")).rows; }
  async source(id: string): Promise<Source | undefined> { return (await this.pool.query("SELECT id, realm, project, feed, key, place FROM servers WHERE id = $1 AND feed IS NOT NULL", [id])).rows[0]; }
  async setPlace(id: string, place: number): Promise<void> { await this.pool.query("UPDATE servers SET place = $2 WHERE id = $1", [id, place]); }
  async serverOf(key: string): Promise<Server | undefined> {
    return (await this.pool.query("UPDATE servers SET used_at = now() WHERE hash = $1 AND (used_at IS NULL OR used_at < now() - interval '1 minute') RETURNING id, realm, project", [sha(key)])).rows[0]
      ?? (await this.pool.query("SELECT id, realm, project FROM servers WHERE hash = $1", [sha(key)])).rows[0];
  }

  /* ---------- the stream ---------- */
  async byKey(server: string, key: string): Promise<Row | undefined> { return (await this.pool.query(`${ROW} WHERE r.server_id = $1 AND r.key = $2`, [server, key])).rows[0]; }
  async batches(run: string): Promise<string[]> { return (await this.pool.query("SELECT body FROM batches WHERE run_id = $1 ORDER BY n", [run])).rows.map((r) => gunzipSync(r.body).toString()); }

  /** Keeps a batch, and with the first one the run. `who` is set when the players changed. */
  async keep(server: string, key: string, n: number, text: string, b: RunBuilder, who: boolean): Promise<{ id: string; address: string }> {
    const run = b.run();
    return this.all(async (c) => {
      if (n === 0) await c.query("INSERT INTO runs (server_id, key, address, place, players, version, difficulty, started_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [server, key, newAddress(), run.place, run.players.length, run.version, run.difficulty, new Date(run.startedAt)]);
      const { id, address } = (await c.query("UPDATE runs SET next = $3, last_at = now(), players = $4, public = coalesce($5, public), state = $6, run = $7 WHERE server_id = $1 AND key = $2 RETURNING id, address",
        [server, key, n + 1, run.players.length, b.isPublic ?? null, b.over ? "over" : "live", b.over ? JSON.stringify(run) : null])).rows[0];
      b.isPublic = undefined;
      await c.query("INSERT INTO batches (run_id, n, body) VALUES ($1, $2, $3)", [id, n, gzipSync(text)]);
      if (who) await this.who(c, server, id, b);
      return { id, address };
    });
  }
  private async who(c: pg.PoolClient, server: string, run: string, b: RunBuilder): Promise<void> {
    const all = b.whos(), names = b.guildNames(), count = new Map<string, number>();
    for (const p of all) {
      if (p.guild) count.set(p.guild, (count.get(p.guild) ?? 0) + 1);
      if (p.who) await c.query("INSERT INTO run_people (run_id, slot, person_id) VALUES ($1, $2, $3) ON CONFLICT (run_id, slot) DO UPDATE SET person_id = excluded.person_id", [run, p.slot, (await this.person(server, p.who, c)).id]);
    }
    await c.query("DELETE FROM run_guilds WHERE run_id = $1", [run]);
    // It's a guild's run when more than half the group is from there.
    for (const [who, n] of count) if (n * 2 > all.length) await c.query("INSERT INTO run_guilds (run_id, guild_id) VALUES ($1, $2)", [run, (await this.guild(server, who, names.get(who), c)).id]);
  }
  /** The server went quiet, or sent something broken. */
  async closeRun(id: string, run: Run | null): Promise<void> {
    if (run) await this.pool.query("UPDATE runs SET state = 'cut', run = $2 WHERE id = $1 AND state = 'live'", [id, JSON.stringify(run)]);
    else await this.pool.query("DELETE FROM runs WHERE id = $1", [id]);
  }
  async quiet(minutes: number): Promise<(Row & { quiet: number })[]> { return (await this.pool.query(`${ROW.replace("r.run FROM", "r.run, (extract(epoch FROM now() - r.last_at) / 60)::float AS quiet FROM")} WHERE r.state = 'live' AND r.last_at < now() - make_interval(mins => $1)`, [minutes])).rows; }

  /* ---------- players and guilds ---------- */
  async person(server: string, who: string, c: pg.Pool | pg.PoolClient = this.pool): Promise<{ id: string; address: string }> {
    return (await c.query("INSERT INTO people (server_id, who, address) VALUES ($1, $2, $3) ON CONFLICT (server_id, who) DO UPDATE SET who = excluded.who RETURNING id, address", [server, who, newAddress()])).rows[0];
  }
  async guild(server: string, who: string, name?: string, c: pg.Pool | pg.PoolClient = this.pool): Promise<{ id: string; address: string }> {
    return (await c.query("INSERT INTO guilds (server_id, who, name, address) VALUES ($1, $2, $3, $4) ON CONFLICT (server_id, who) DO UPDATE SET name = coalesce(excluded.name, guilds.name) RETURNING id, address", [server, who, name ?? null, newAddress()])).rows[0];
  }
  /** A player said no. Their page goes, and their name and id leave every run and every kept batch. */
  async forget(server: string, who: string): Promise<void> {
    await this.all(async (c) => {
      const id = await this.rewrite(c, server, who, (p) => { delete p.name; delete p.guild; }, (e) => { delete e.who; delete e.name; delete e.guild; });
      if (id) await c.query("DELETE FROM people WHERE id = $1", [id]);
    });
  }
  /** One of a player's characters has another name, or is gone. Their page and the run stay. */
  async rename(server: string, who: string, was: string, now?: string): Promise<void> {
    const change = (p: { name?: string; guild?: string }) => { if (p.name !== was) return; if (now) p.name = now; else { delete p.name; delete p.guild; } };
    await this.all((c) => this.rewrite(c, server, who, change, change));
  }
  /** Changes what's said about a player in every run and every kept batch. Returns the player's id. */
  private async rewrite(c: pg.PoolClient, server: string, who: string, inRun: (p: Run["players"][number]) => void, inEvent: (e: any) => void): Promise<string | undefined> {
    const p = (await c.query("SELECT id FROM people WHERE server_id = $1 AND who = $2 FOR UPDATE", [server, who])).rows[0];
    if (!p) return;
    for (const { run_id, slots, run } of (await c.query("SELECT p.run_id, array_agg(p.slot) AS slots, (SELECT run FROM runs WHERE id = p.run_id) AS run FROM run_people p WHERE p.person_id = $1 GROUP BY p.run_id", [p.id])).rows) {
      if (run) { for (const s of slots) inRun(run.players[s]); await c.query("UPDATE runs SET run = $2 WHERE id = $1", [run_id, JSON.stringify(run)]); }
      for (const b of (await c.query("SELECT n, body FROM batches WHERE run_id = $1 ORDER BY n", [run_id])).rows) {
        const text = gunzipSync(b.body).toString();
        if (!text.includes(who)) continue;
        const clean = text.split("\n").map((l) => { if (!l.includes(who)) return l; const e = JSON.parse(l); if (e.e === "player" && e.who === who) inEvent(e); return JSON.stringify(e); }).join("\n");
        await c.query("UPDATE batches SET body = $3 WHERE run_id = $1 AND n = $2", [run_id, b.n, gzipSync(clean)]);
      }
    }
    return p.id;
  }
  async setPublic(server: string, key: string, on: boolean): Promise<boolean> { return !!(await this.pool.query("UPDATE runs SET public = $3 WHERE server_id = $1 AND key = $2", [server, key, on])).rowCount; }

  /* ---------- pages ---------- */
  async at(address: string): Promise<Row | undefined> { return (await this.pool.query(`${ROW} WHERE r.address = $1`, [address])).rows[0]; }
  async publicRuns(limit = 50): Promise<Row[]> { return (await this.pool.query(`${ROW} WHERE r.public ORDER BY r.started_at DESC LIMIT $1`, [limit])).rows; }
  async publicLive(): Promise<Row[]> { return (await this.pool.query(`${ROW} WHERE r.public AND r.state = 'live' ORDER BY r.started_at`)).rows; }
  async ofPerson(address: string): Promise<{ realm: string; runs: Found[] } | undefined> {
    const p = (await this.pool.query("SELECT p.id, s.realm FROM people p JOIN servers s ON s.id = p.server_id WHERE p.address = $1", [address])).rows[0];
    return p && { realm: p.realm, runs: (await this.pool.query(`SELECT DISTINCT ON (x.started_at, x.id) x.* FROM (${ROW.replace("r.run FROM", "r.run, r.started_at, q.slot FROM")} JOIN run_people q ON q.run_id = r.id WHERE q.person_id = $1) x ORDER BY x.started_at DESC, x.id, x.slot DESC LIMIT 100`, [p.id])).rows };
  }
  async ofGuild(address: string): Promise<{ realm: string; name: string | null; runs: Row[] } | undefined> {
    const g = (await this.pool.query("SELECT g.id, g.name, s.realm FROM guilds g JOIN servers s ON s.id = g.server_id WHERE g.address = $1", [address])).rows[0];
    return g && { realm: g.realm, name: g.name, runs: (await this.pool.query(`${ROW} JOIN run_guilds q ON q.run_id = r.id WHERE q.guild_id = $1 ORDER BY r.started_at DESC LIMIT 100`, [g.id])).rows };
  }
  /** Public runs that may stand beside this one: same server, version, place, difficulty, and group size. */
  async alike(s: Row & { run: Run }): Promise<(Row & { run: Run })[]> {
    return (await this.pool.query(`${ROW} WHERE r.public AND r.state <> 'live' AND r.server_id = $1 AND r.place = $2 AND r.players = $3 AND r.version = $4 AND r.difficulty = $5 AND r.id <> $6 ORDER BY r.started_at DESC LIMIT 12`, [s.server_id, s.run.place, s.run.players.length, s.run.version, s.run.difficulty, s.id])).rows;
  }
  /** Any finished run that's a few days old, unless somebody in it said no. */
  async forReplay(): Promise<Run | undefined> {
    return (await this.pool.query("SELECT run FROM runs r WHERE NOT (SELECT sample FROM servers WHERE id = r.server_id) AND state = 'over' AND started_at < now() - make_interval(days => $1) AND (run->>'finished')::boolean AND jsonb_array_length(run->'attempts') > 0 AND (SELECT count(*) FROM run_people p WHERE p.run_id = r.id) = players ORDER BY random() LIMIT 1", [REPLAY_DAYS])).rows[0]?.run;
  }
  async tidy(): Promise<void> {
    // Of the made-up runs, only the newest stay.
    await this.pool.query("DELETE FROM runs WHERE state <> 'live' AND id IN (SELECT r.id FROM runs r JOIN servers s ON s.id = r.server_id WHERE s.sample ORDER BY r.started_at DESC OFFSET $1)", [KEEP_SAMPLES]);
    await this.pool.query("DELETE FROM batches b USING runs r WHERE r.id = b.run_id AND r.state <> 'live' AND b.created_at < now() - make_interval(days => $1)", [KEEP_DAYS]);
  }
}
