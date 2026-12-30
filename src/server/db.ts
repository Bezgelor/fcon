import { createHash, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import pg from "pg";
import { readRecording } from "../lib/read.ts";
import type { Run } from "../lib/types.ts";

export interface User { id: string; label: string }
export interface Stored { id: string; mine: boolean; sample: boolean; listed: boolean; project: string | null; version: string | null; realm: string; run: Run }

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest();
const secret = () => randomBytes(24).toString("base64url");
/** Run addresses are the only lock on an unlisted run, so they're long enough not to be guessed. */
const runId = () => randomBytes(9).toString("base64url").replace(/[-_]/g, "x");
export const KEEP_DAYS = 90, SESSION_DAYS = 30;

export class Store {
  readonly pool: pg.Pool;
  constructor(url: string) { this.pool = new pg.Pool({ connectionString: url, max: 10 }); this.pool.on("error", (e) => console.error("database:", e.message)); }
  close() { return this.pool.end(); }

  /** Applies new files from migrations/, each once, in order. Two servers starting together wait for each other. */
  async migrate(folder: URL): Promise<void> {
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(7126001)");
      await c.query("CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())");
      const done = new Set((await c.query("SELECT name FROM migrations")).rows.map((r) => r.name));
      for (const name of (await readdir(folder)).filter((f) => f.endsWith(".sql")).sort()) {
        if (done.has(name)) continue;
        await c.query(await readFile(new URL(name, folder), "utf8"));
        await c.query("INSERT INTO migrations (name) VALUES ($1)", [name]);
      }
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
  }

  async signIn(provider: string, subject: string, label: string): Promise<{ user: User; token: string }> {
    const user = (await this.pool.query("INSERT INTO users (provider, subject, label) VALUES ($1, $2, $3) ON CONFLICT (provider, subject) DO UPDATE SET label = excluded.label RETURNING id, label", [provider, subject, label.slice(0, 60)])).rows[0];
    const token = secret();
    await this.pool.query("INSERT INTO sessions (hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))", [sha(token), user.id, SESSION_DAYS]);
    return { user, token };
  }
  async userOf(token: string): Promise<User | undefined> {
    return (await this.pool.query("SELECT u.id, u.label FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = $1 AND s.expires_at > now()", [sha(token)])).rows[0];
  }
  async signOut(token: string) { await this.pool.query("DELETE FROM sessions WHERE hash = $1", [sha(token)]); }

  /** One key for each player. A new one replaces the old one. Only its hash is kept. */
  async newKey(user: string): Promise<string> {
    const key = "fcon_" + secret();
    await this.pool.query("WITH gone AS (DELETE FROM upload_keys WHERE user_id = $1) INSERT INTO upload_keys (user_id, hash) VALUES ($1, $2)", [user, sha(key)]);
    return key;
  }
  async userOfKey(key: string): Promise<User | undefined> {
    return (await this.pool.query("UPDATE upload_keys k SET used_at = now() FROM users u WHERE k.hash = $1 AND u.id = k.user_id RETURNING u.id, u.label", [sha(key)])).rows[0];
  }
  async hasKey(user: string): Promise<boolean> { return !!(await this.pool.query("SELECT 1 FROM upload_keys WHERE user_id = $1", [user])).rowCount; }

  /** Reads and keeps a recording. Without `showName`, the player's own name is cut out before anything is stored. */
  async addRun(owner: string | null, text: string, o: { listed: boolean; showName: boolean }): Promise<{ id: string; again: boolean }> {
    if (!o.showName) text = text.replace(/^(\d+\|\d+\|PLAYER\|\d+\|\w+\|\w+\|1)\|.*$/m, "$1");
    const run = readRecording(text), digest = sha(text), at = new Date(run.startedAt), id = runId();
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN");
      const ver = (await c.query("SELECT project, version FROM realm_versions WHERE realm = $1 AND from_at <= $2 AND (to_at IS NULL OR to_at > $2) ORDER BY from_at DESC LIMIT 1", [run.realm, at])).rows[0];
      const made = await c.query("INSERT INTO runs (id, user_id, sample, listed, place, players, realm, project, version, started_at, digest, run) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING",
        [id, owner, owner === null, o.listed, run.place, run.players.length, run.realm, ver?.project ?? null, ver?.version ?? null, at, digest, JSON.stringify(run)]);
      if (!made.rowCount) {
        await c.query("ROLLBACK");
        return { id: (await this.pool.query("SELECT id FROM runs WHERE user_id IS NOT DISTINCT FROM $1 AND digest = $2", [owner, digest])).rows[0].id, again: true };
      }
      await c.query("INSERT INTO recordings (run_id, body) VALUES ($1, $2)", [id, gzipSync(text)]);
      await c.query("COMMIT");
      return { id, again: false };
    } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
  }

  private static row = (viewer?: string) => (r: any): Stored => ({ id: r.id, mine: !!viewer && r.user_id === viewer, sample: r.sample, listed: r.listed, project: r.project, version: r.version, realm: r.realm, run: r.run });
  async run(id: string, viewer?: string): Promise<Stored | undefined> {
    return (await this.pool.query("SELECT * FROM runs WHERE id = $1", [id])).rows.map(Store.row(viewer))[0];
  }
  /** The public list. `server` is "project version", or "?" for runs without a known version. */
  async latest(server: string | undefined, viewer?: string): Promise<Stored[]> {
    return (await this.pool.query("SELECT * FROM runs WHERE listed AND ($1::text IS NULL OR coalesce(project || ' ' || version, '?') = $1) ORDER BY started_at DESC LIMIT 50", [server ?? null])).rows.map(Store.row(viewer));
  }
  async servers(): Promise<string[]> {
    return (await this.pool.query("SELECT DISTINCT coalesce(project || ' ' || version, '?') AS s FROM runs WHERE listed ORDER BY s DESC")).rows.map((r) => r.s);
  }
  async mine(user: string): Promise<Stored[]> {
    return (await this.pool.query("SELECT * FROM runs WHERE user_id = $1 ORDER BY started_at DESC LIMIT 200", [user])).rows.map(Store.row(user));
  }
  /** Runs that may stand beside this one: same place, group size, server, and version. Listed ones and the viewer's own. */
  async alike(s: Stored, viewer?: string): Promise<Stored[]> {
    if (!s.version) return [];
    return (await this.pool.query("SELECT * FROM runs WHERE place = $1 AND players = $2 AND project = $3 AND version = $4 AND id <> $5 AND (listed OR user_id = $6) ORDER BY started_at DESC LIMIT 12",
      [s.run.place, s.run.players.length, s.project, s.version, s.id, viewer ?? null])).rows.map(Store.row(viewer));
  }

  /* Everything below only touches the player's own runs, and says whether it found one. */
  async setListed(id: string, user: string, on: boolean) { return !!(await this.pool.query("UPDATE runs SET listed = $3 WHERE id = $1 AND user_id = $2", [id, user, on])).rowCount; }
  async remove(id: string, user: string) { return !!(await this.pool.query("DELETE FROM runs WHERE id = $1 AND user_id = $2", [id, user])).rowCount; }
  async removeAll(user: string) { return (await this.pool.query("DELETE FROM runs WHERE user_id = $1", [user])).rowCount ?? 0; }
  /** Takes the player's name out of the page and out of the kept recording. */
  async hideName(id: string, user: string): Promise<boolean> {
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN");
      const r = (await c.query("SELECT r.run, k.body FROM runs r LEFT JOIN recordings k ON k.run_id = r.id WHERE r.id = $1 AND r.user_id = $2 FOR UPDATE OF r", [id, user])).rows[0];
      if (r) {
        for (const p of (r.run as Run).players) delete p.name;
        const text = r.body && gunzipSync(r.body).toString().replace(/^(\d+\|\d+\|PLAYER\|\d+\|\w+\|\w+\|1)\|.*$/m, "$1");
        await c.query("UPDATE runs SET run = $2 WHERE id = $1", [id, JSON.stringify(r.run)]);
        if (text) await c.query("UPDATE recordings SET body = $2 WHERE run_id = $1", [id, gzipSync(text)]);
      }
      await c.query("COMMIT");
      return !!r;
    } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
  }
  async report(id: string, reason: string) { await this.pool.query("INSERT INTO reports (run_id, reason) VALUES ($1, $2)", [id, reason]); }

  /** Old recordings and expired sessions. The results of a run stay. */
  async tidy(): Promise<void> {
    await this.pool.query("DELETE FROM recordings WHERE created_at < now() - make_interval(days => $1)", [KEEP_DAYS]);
    await this.pool.query("DELETE FROM sessions WHERE expires_at < now()");
  }
}
