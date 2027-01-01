import { createHash, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import pg from "pg";
import type { RunBuilder } from "../lib/build.ts";
import { marks, RULES, type Kind } from "../lib/marks.ts";
import type { Curves } from "../lib/curves.ts";
import type { Player, Run, Words } from "../lib/types.ts";

export interface Server { id: string; realm: string; project: string }
/** A game server whose feed we read. `place` is how far we are; PostgreSQL gives it as text. */
export interface Source extends Server { feed: string; key: string; place: string }
export interface Row { id: string; server_id: string; key: string; address: string; public: boolean; state: "live" | "over" | "cut"; next: number; realm: string; project: string; sample: boolean; run: Run | null }
export interface Found extends Row { slot?: number }
/** What has to be the same before two results may be ranked together. */
export interface Same { realm: string; place: string; difficulty: string; players: number; version: string }
export interface Listed extends Same { sample: boolean; runs: number; latest: Date }
/** A place in a ranking. Two with the same value share a place. */
export interface Placed { boss: string; value: number; place: number; of: number; address: string; started_at: Date }
export interface Group extends Placed { kind: "run" | "deaths" | "kill"; players: Player[]; guild: string | null }
/** One class at one boss, for each second of a won fight. Half of its players are between `low` and `high`. */
export interface Spread { cls: string; kind: "damage" | "healing"; players: number; low: number; middle: number; high: number; best: number }
export interface One extends Placed { player: Player }
/** A player's best result, and how many of the others with the same class are behind it. */
export interface Standing extends Same { boss: string; kind: "damage" | "healing"; cls: string; value: number; below: number; others: number; latest: Date }

const sha = (s: string) => createHash("sha256").update(s).digest();
/**
 * A page's address is the id its server has for it, so that server's site can link here without asking. It's the only lock on the page.
 * Another server that sends the same id gets a random address: nobody's page can be taken over.
 */
const pageAddress = (table: "runs" | "people" | "guilds", id: string) => `CASE WHEN EXISTS (SELECT 1 FROM ${table} WHERE address = ${id}) THEN replace(gen_random_uuid()::text, '-', '') ELSE ${id} END`;
export const newKey = () => "fcon_" + randomBytes(24).toString("base64url");
/** Two slots of the same person count once. Somebody without an id is always somebody new. */
const WHO_IS = "coalesce(q.person_id::text, r.id || '/' || m.slot)";
const SAME = "r.public AND s.realm = $1 AND r.place = $2 AND r.difficulty = $3 AND r.players = $4 AND r.version = $5";
const keyOf = (k: Same) => [k.realm, k.place, k.difficulty, k.players, k.version];
export const KEEP_DAYS = 90, KEEP_SAMPLES = 16;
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
   * A game server, with the address of its feed. We read the feed with its key.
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

  /* ---------- the stream ---------- */
  async byKey(server: string, key: string): Promise<Row | undefined> { return (await this.pool.query(`${ROW} WHERE r.server_id = $1 AND r.key = $2`, [server, key])).rows[0]; }
  async batches(run: string): Promise<string[]> { return (await this.pool.query("SELECT body FROM batches WHERE run_id = $1 ORDER BY n", [run])).rows.map((r) => gunzipSync(r.body).toString()); }

  /** Keeps a batch, and with the first one the run. `who` is set when the players changed. */
  async keep(server: string, key: string, n: number, text: string, b: RunBuilder, who: boolean): Promise<{ id: string; address: string }> {
    const run = b.run();
    return this.all(async (c) => {
      if (n === 0) await c.query(`INSERT INTO runs (server_id, key, address, place, players, version, difficulty, started_at) VALUES ($1, $2::uuid, ${pageAddress("runs", "$2::uuid::text")}, $3, $4, $5, $6, $7)`, [server, key, run.place, run.players.length, run.version, run.difficulty, new Date(run.startedAt)]);
      const { id, address } = (await c.query("UPDATE runs SET next = $3, last_at = now(), players = $4, public = coalesce($5, public), state = $6, run = $7 WHERE server_id = $1 AND key = $2 RETURNING id, address",
        [server, key, n + 1, run.players.length, b.isPublic ?? null, b.over ? "over" : "live", b.over ? JSON.stringify(run) : null])).rows[0];
      b.isPublic = undefined;
      await c.query("INSERT INTO batches (run_id, n, body, t0, t1) VALUES ($1, $2, $3, $4, $5)", [id, n, gzipSync(text), ...span(text)]);
      if (who) await this.who(c, server, id, b);
      if (b.over) await this.mark(c, id, run, b.words(), graphs(b, run));
      return { id, address };
    });
  }
  private async who(c: pg.PoolClient, server: string, run: string, b: RunBuilder): Promise<void> {
    const all = b.whos(), names = b.guildNames(), count = new Map<string, number>();
    for (const p of all) {
      if (p.guild) count.set(p.guild, (count.get(p.guild) ?? 0) + 1);
      if (p.who) await c.query("INSERT INTO run_people (run_id, slot, person_id, guild) VALUES ($1, $2, $3, $4) ON CONFLICT (run_id, slot) DO UPDATE SET person_id = excluded.person_id, guild = excluded.guild", [run, p.slot, (await this.person(server, p.who, c)).id, p.guild ?? null]);
    }
    await c.query("DELETE FROM run_guilds WHERE run_id = $1", [run]);
    // It's a guild's run when more than half the group is from there.
    for (const [who, n] of count) if (n * 2 > all.length) await c.query("INSERT INTO run_guilds (run_id, guild_id) VALUES ($1, $2)", [run, (await this.guild(server, who, names.get(who), c)).id]);
  }
  /** The server went quiet, or sent something broken. */
  async closeRun(id: string, run: Run | null, words?: Words, over?: Curves[]): Promise<void> {
    if (!run) return void await this.pool.query("DELETE FROM runs WHERE id = $1", [id]);
    await this.all(async (c) => { if ((await c.query("UPDATE runs SET state = 'cut', run = $2 WHERE id = $1 AND state = 'live'", [id, JSON.stringify(run)])).rowCount) await this.mark(c, id, run, words, over); });
  }
  /** What a finished run can be ranked by, the names its recording needs, and its fights over time. */
  private async mark(c: pg.PoolClient, id: string, run: Run, words?: Words, over?: Curves[]): Promise<void> {
    if (over) { await c.query("DELETE FROM graphs WHERE run_id = $1", [id]); for (const [i, x] of over.entries()) await c.query("INSERT INTO graphs (run_id, attempt, body) VALUES ($1, $2, $3)", [id, i, gzipSync(JSON.stringify(x))]); }
    await c.query("DELETE FROM marks WHERE run_id = $1", [id]);
    await c.query(`INSERT INTO marks (run_id, kind, attempt, slot, boss, cls, value, tie)
      SELECT $1, kind, attempt, slot, boss, cls, value, tie FROM jsonb_to_recordset($2::jsonb) AS x(kind text, attempt int, slot int, boss text, cls text, value float8, tie float8)`, [id, JSON.stringify(marks(run))]);
    await c.query(`UPDATE runs SET marked = $2, words = coalesce($3, words), team = (SELECT CASE WHEN count(*) = $4 THEN md5(string_agg(DISTINCT person_id::text, ',' ORDER BY person_id::text)) END FROM run_people WHERE run_id = $1) WHERE id = $1`, [id, RULES, words ? JSON.stringify(words) : null, run.players.length]);
  }
  /** Finished runs from before the rules we have now. */
  async unmarked(limit = 20): Promise<Row[]> { return (await this.pool.query(`${ROW} WHERE r.state <> 'live' AND r.marked < $1 ORDER BY r.id LIMIT $2`, [RULES, limit])).rows; }
  /** A run that was worked out again from its whole recording, or only marked when that's gone. */
  async again(id: string, run: Run, words?: Words, texts: string[] = [], over?: Curves[]): Promise<void> {
    await this.all(async (c) => {
      // It may have been tidied away in the meantime.
      if (!(await c.query("SELECT 1 FROM runs WHERE id = $1 FOR UPDATE", [id])).rowCount) return;
      for (const [n, text] of texts.entries()) await c.query("UPDATE batches SET t0 = $3, t1 = $4 WHERE run_id = $1 AND n = $2", [id, n, ...span(text)]);
      if (words) await c.query("UPDATE runs SET run = $2 WHERE id = $1", [id, JSON.stringify(run)]);
      await this.mark(c, id, run, words, over);
    });
  }
  async graph(run: string, attempt: number): Promise<Curves | undefined> { const x = (await this.pool.query("SELECT body FROM graphs WHERE run_id = $1 AND attempt = $2", [run, attempt])).rows[0]; return x && JSON.parse(gunzipSync(x.body).toString()); }
  async wordsOf(id: string): Promise<Words | null> { return (await this.pool.query("SELECT words FROM runs WHERE id = $1", [id])).rows[0]?.words ?? null; }
  /** A few batches of a recording, from batch `n` on, that have something between two moments (in seconds). */
  async recording(run: string, n: number, from: number, until: number, limit: number): Promise<{ n: number; text: string }[]> {
    return (await this.pool.query("SELECT n, body FROM batches WHERE run_id = $1 AND n >= $2 AND (t1 IS NULL OR t1 >= $3) AND (t0 IS NULL OR t0 <= $4) ORDER BY n LIMIT $5", [run, n, Math.floor(from * 1000), Math.ceil(until * 1000), limit])).rows.map((r) => ({ n: r.n, text: gunzipSync(r.body).toString() }));
  }
  async hasRecording(run: string): Promise<boolean> { return !!(await this.pool.query("SELECT 1 FROM batches WHERE run_id = $1 LIMIT 1", [run])).rowCount; }
  async quiet(minutes: number): Promise<(Row & { quiet: number })[]> { return (await this.pool.query(`${ROW.replace("r.run FROM", "r.run, (extract(epoch FROM now() - r.last_at) / 60)::float AS quiet FROM")} WHERE r.state = 'live' AND r.last_at < now() - make_interval(mins => $1)`, [minutes])).rows; }

  /* ---------- players and guilds ---------- */
  async person(server: string, who: string, c: pg.Pool | pg.PoolClient = this.pool): Promise<{ id: string; address: string }> {
    return (await c.query(`INSERT INTO people (server_id, who, address) VALUES ($1, $2::text, ${pageAddress("people", "$2::text")}) ON CONFLICT (server_id, who) DO UPDATE SET who = excluded.who RETURNING id, address`, [server, who])).rows[0];
  }
  async guild(server: string, who: string, name?: string, c: pg.Pool | pg.PoolClient = this.pool): Promise<{ id: string; address: string }> {
    return (await c.query(`INSERT INTO guilds (server_id, who, name, address) VALUES ($1, $2::text, $3, ${pageAddress("guilds", "$2::text")}) ON CONFLICT (server_id, who) DO UPDATE SET name = coalesce(excluded.name, guilds.name) RETURNING id, address`, [server, who, name ?? null])).rows[0];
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
  /* ---------- rankings: public runs only, and only like with like ---------- */
  /** Everything that has a ranking, the newest first. Real servers come before made-up ones. */
  async ranked(): Promise<Listed[]> {
    return (await this.pool.query(`SELECT s.realm, s.sample, r.place, r.difficulty, r.players, r.version, count(*)::int AS runs, max(r.started_at) AS latest FROM runs r JOIN servers s ON s.id = r.server_id
      WHERE r.public AND EXISTS (SELECT 1 FROM marks m WHERE m.run_id = r.id) GROUP BY s.realm, s.sample, r.place, r.difficulty, r.players, r.version ORDER BY s.sample, max(r.started_at) DESC LIMIT 500`)).rows;
  }
  /** The best groups, each with its best run only. */
  async groups(k: Same, limit = 10): Promise<Group[]> {
    return (await this.pool.query(`WITH best AS (
        SELECT DISTINCT ON (m.kind, m.boss, coalesce(r.team, r.id::text)) m.kind, m.boss, m.value, m.tie, r.id, r.address, r.started_at FROM marks m JOIN runs r ON r.id = m.run_id JOIN servers s ON s.id = r.server_id
        WHERE ${SAME} AND m.slot = -1 ORDER BY m.kind, m.boss, coalesce(r.team, r.id::text), m.value, m.tie, r.started_at),
      placed AS (SELECT *, (rank() OVER (PARTITION BY kind, boss ORDER BY value))::int AS place, (row_number() OVER (PARTITION BY kind, boss ORDER BY value, tie, started_at))::int AS n, count(*) OVER (PARTITION BY kind, boss)::int AS of FROM best)
      SELECT p.kind, p.boss, p.value, p.place, p.of, p.address, p.started_at, r.run->'players' AS players, (SELECT g.name FROM run_guilds q JOIN guilds g ON g.id = q.guild_id WHERE q.run_id = p.id LIMIT 1) AS guild
      FROM placed p JOIN runs r ON r.id = p.id WHERE p.n <= $6 ORDER BY p.kind, p.boss, p.n`, [...keyOf(k), limit])).rows;
  }
  /** The bosses somebody has defeated there, in the order they're met. */
  async bosses(k: Same): Promise<string[]> { return (await this.pool.query(`SELECT m.boss FROM marks m JOIN runs r ON r.id = m.run_id JOIN servers s ON s.id = r.server_id WHERE ${SAME} AND m.kind = 'kill' GROUP BY m.boss ORDER BY avg(m.attempt), m.boss`, keyOf(k))).rows.map((r) => r.boss); }
  async classes(k: Same, boss: string): Promise<string[]> { return (await this.pool.query(`SELECT DISTINCT m.cls FROM marks m JOIN runs r ON r.id = m.run_id JOIN servers s ON s.id = r.server_id WHERE ${SAME} AND m.boss = $6 AND m.cls IS NOT NULL ORDER BY m.cls`, [...keyOf(k), boss])).rows.map((r) => r.cls); }
  /**
   * How a boss goes for each class: everyone once, with their best. Whoever healed more than they hurt counts as a healer there, and the others don't,
   * so a class that can do both isn't measured by the wrong half.
   */
  async spread(k: Same, boss: string): Promise<Spread[]> {
    return (await this.pool.query(`WITH best AS (
        SELECT m.cls, m.kind, max(m.value) AS v FROM marks m JOIN runs r ON r.id = m.run_id JOIN servers s ON s.id = r.server_id LEFT JOIN run_people q ON q.run_id = m.run_id AND q.slot = m.slot
        WHERE ${SAME} AND m.boss = $6 AND m.kind IN ('damage', 'healing') AND NOT EXISTS (SELECT 1 FROM marks o WHERE o.run_id = m.run_id AND o.attempt = m.attempt AND o.slot = m.slot AND o.kind IN ('damage', 'healing') AND o.kind <> m.kind AND o.value > m.value)
        GROUP BY m.cls, m.kind, ${WHO_IS})
      SELECT cls, kind, count(*)::int AS players, percentile_cont(0.25) WITHIN GROUP (ORDER BY v) AS low, percentile_cont(0.5) WITHIN GROUP (ORDER BY v) AS middle, percentile_cont(0.75) WITHIN GROUP (ORDER BY v) AS high, max(v) AS best
      FROM best GROUP BY cls, kind ORDER BY kind, middle DESC`, [...keyOf(k), boss])).rows;
  }
  /** The best players on one boss, each with their best result only. The name is the one from that run. */
  async players(k: Same, boss: string, kind: Kind, cls?: string, limit = 25): Promise<One[]> {
    return (await this.pool.query(`WITH best AS (
        SELECT DISTINCT ON (${WHO_IS}) m.boss, m.value, m.tie, m.slot, r.id, r.address, r.started_at FROM marks m JOIN runs r ON r.id = m.run_id JOIN servers s ON s.id = r.server_id LEFT JOIN run_people q ON q.run_id = m.run_id AND q.slot = m.slot
        WHERE ${SAME} AND m.boss = $6 AND m.kind = $7 AND ($8::text IS NULL OR m.cls = $8) ORDER BY ${WHO_IS}, m.value DESC, m.tie),
      placed AS (SELECT *, (rank() OVER (ORDER BY value DESC))::int AS place, count(*) OVER ()::int AS of FROM best ORDER BY value DESC, tie LIMIT $9)
      SELECT p.boss, p.value, p.place, p.of, p.address, p.started_at, r.run->'players'->p.slot AS player FROM placed p JOIN runs r ON r.id = p.id ORDER BY p.value DESC, p.tie`, [...keyOf(k), boss, kind, cls ?? null, limit])).rows;
  }
  /** Where a player stands among public runs, for each boss. Their own runs count even when they're private: only their own page shows this. */
  async standings(address: string): Promise<Standing[]> {
    return (await this.pool.query(`WITH me AS (SELECT id FROM people WHERE address = $1), mine AS (
        SELECT r.server_id, r.place, r.difficulty, r.players, r.version, m.boss, m.kind, m.cls, max(m.value) AS value, max(r.started_at) AS latest FROM run_people q JOIN marks m ON m.run_id = q.run_id AND m.slot = q.slot JOIN runs r ON r.id = q.run_id
        WHERE q.person_id = (SELECT id FROM me) GROUP BY 1, 2, 3, 4, 5, 6, 7, 8 ORDER BY latest DESC LIMIT 60)
      SELECT s.realm, x.place, x.difficulty, x.players, x.version, x.boss, x.kind, x.cls, x.value, x.latest, f.below, f.others FROM mine x JOIN servers s ON s.id = x.server_id CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE v < x.value)::int AS below, count(*)::int AS others FROM (SELECT max(m.value) AS v FROM marks m JOIN runs r ON r.id = m.run_id LEFT JOIN run_people q ON q.run_id = m.run_id AND q.slot = m.slot
          WHERE r.public AND r.server_id = x.server_id AND r.place = x.place AND r.difficulty = x.difficulty AND r.players = x.players AND r.version = x.version AND m.boss = x.boss AND m.kind = x.kind AND m.cls = x.cls
            AND q.person_id IS DISTINCT FROM (SELECT id FROM me) GROUP BY ${WHO_IS}) o) f ORDER BY x.latest DESC`, [address])).rows;
  }
  /** Pick among recent renamed copies. Avoid repeating the last one when an alternative exists. */
  async forReplay(last?: string): Promise<(Row & { run: Run }) | undefined> {
    return (await this.pool.query(`${ROW} WHERE r.public AND r.state = 'over' AND NOT s.sample
      AND r.started_at BETWEEN now() - interval '14 days' AND now() - interval '1 day'
      AND r.run->'replay' = 'true'::jsonb AND jsonb_array_length(r.run->'attempts') > 0
      ORDER BY (r.address = $1), random() LIMIT 1`, [last ?? null])).rows[0];
  }
  async tidy(): Promise<void> {
    // Of the made-up runs, only the newest stay.
    await this.pool.query("DELETE FROM runs WHERE state <> 'live' AND id IN (SELECT r.id FROM runs r JOIN servers s ON s.id = r.server_id WHERE s.sample ORDER BY r.started_at DESC OFFSET $1)", [KEEP_SAMPLES]);
    await this.pool.query("DELETE FROM batches b USING runs r WHERE r.id = b.run_id AND r.state <> 'live' AND b.created_at < now() - make_interval(days => $1)", [KEEP_DAYS]);
  }
}
/** Every fight over time. */
export const graphs = (b: RunBuilder, run: Run): Curves[] => run.attempts.flatMap((_, i) => b.curves(i) ?? []);
/** The first and last moment in a batch, in milliseconds from the start of the run. Its lines are in order. */
function span(text: string): [number, number] {
  const lines = text.split("\n").filter(Boolean);
  return [JSON.parse(lines[0]).t, JSON.parse(lines[lines.length - 1]).t];
}
