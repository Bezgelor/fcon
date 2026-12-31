import { setTimeout as wait } from "node:timers/promises";
import type { Source, Store } from "./db.ts";
import type { Live } from "./live.ts";

/** The most FCON takes in one answer. A feed sends about 1 MB at a time (protocol/README.md). */
const MOST = 4 * 1024 * 1024, WAIT = 20;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** A `who` as the protocol has it. */
export const WHO = /^[\w-]{8,80}$/;
/** And a name (protocol/schema.json). */
const NAME = /^[^\u0000-\u001f\u007f]{1,60}$/u;
class Trouble extends Error { after = 0 }

/** Only HTTPS, except on this computer: the key goes with every request. */
export function feedAddress(s: string): URL {
  const u = new URL(s.endsWith("/") ? s : s + "/");
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname))) throw new Error("A feed's address starts with https://.");
  if (u.username || u.password || u.search || u.hash) throw new Error("A feed's address is only an address, without a key or a question mark.");
  return u;
}

/** Asks a game server once for what's new, and keeps it. Returns how many lines came. */
export async function readOnce(db: Store, live: Live, s: Source, stop?: AbortSignal, seconds = WAIT): Promise<number> {
  const u = new URL("feed", feedAddress(s.feed));
  u.search = `after=${s.place}&wait=${seconds}`;
  const res = await fetch(u, { headers: { authorization: `Bearer ${s.key}`, accept: "application/x-ndjson" }, redirect: "error", signal: AbortSignal.any([AbortSignal.timeout((seconds + 30) * 1000), ...(stop ? [stop] : [])]) });
  if (res.status !== 200) { await res.body?.cancel(); throw Object.assign(new Trouble(res.status === 401 ? "It doesn't know our key." : `It answered ${res.status}.`), { after: Number(res.headers.get("retry-after")) || 0 }); }
  // Nothing is kept from an answer that breaks off: then this throws, and we ask again from the same place.
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const p of res.body ?? []) { if ((size += p.length) > MOST) throw new Trouble("Its answer is too large."); parts.push(p); }
  const lines = new TextDecoder().decode(Buffer.concat(parts)).split("\n").filter((l) => l.trim());
  let place = Number(s.place);
  const first = place;
  try {
    for (const l of lines) {
      let x: any;
      try { x = JSON.parse(l); } catch { x = undefined; }
      if (!Number.isSafeInteger(x?.seq)) { say(s, "A line isn't what the protocol says. Left out."); continue; }
      if (x.seq <= place) throw new Trouble("Its numbers don't go up.");
      await keep(live, s, x);
      place = x.seq;
    }
  } finally { if (place > first) await db.setPlace(s.id, place); }
  if (lines.length && place === first) throw new Trouble("Nothing in its answer can be read.");
  if (place >= Number(res.headers.get("feed-latest") ?? place)) live.upToDate(s.id);
  return lines.length;
}
/** One line. What this version doesn't know is left out, so a feed can grow. */
async function keep(live: Live, s: Source, x: any): Promise<void> {
  if (typeof x.player === "string") return WHO.test(x.player) && typeof x.name === "string" && NAME.test(x.name) ? live.call(s, x.player, x.name, x.guild === null) : say(s, "A player's new name isn't what the protocol says. Left out.");
  if (typeof x.run !== "string" || !UUID.test(x.run)) return;
  const run = x.run.toLowerCase();
  if (typeof x.public === "boolean") return live.setPublic(s, run, x.public);
  if (!Array.isArray(x.events) || !Number.isSafeInteger(x.n) || x.n < 0) return;
  const wrong = await live.take(s, run, x.n, x.events.map((e: unknown) => JSON.stringify(e)).join("\n"));
  if (wrong) say(s, `Run ${run}, batch ${x.n}: ${wrong} The run ends here.`);
}
const say = (s: Source, m: string) => console.error(`${s.realm}: ${m}`);

/** Reads every server's feed, all the time. A server that's added or changed is noticed within half a minute. */
export class Readers {
  private readonly db: Store;
  private readonly live: Live;
  private readonly going = new Map<string, Promise<void>>();
  private readonly end = new AbortController();
  constructor(db: Store, live: Live) { this.db = db; this.live = live; }
  async look(): Promise<void> { for (const { id } of await this.db.sources()) if (!this.going.has(id) && !this.end.signal.aborted) this.going.set(id, this.follow(id).finally(() => this.going.delete(id))); }
  private async follow(id: string): Promise<void> {
    const stop = this.end.signal;
    let pause = 0, said = "";
    while (!stop.aborted) {
      let s: Source | undefined;
      try {
        if (!(s = await this.db.source(id))) return;
        await readOnce(this.db, this.live, s, stop);
        if (said) say(s, "The feed is back.");
        pause = 0; said = "";
      } catch (e: any) {
        if (stop.aborted) return;
        // Said once, not once a minute. A connection can fail in several ways, and that's one trouble.
        const away = e instanceof TypeError || e.name === "TimeoutError", why = away ? "It can't be reached." : e.message;
        if (why !== said) console.error(`${s?.realm ?? id}: can't read the feed. ${why}${away && e.cause?.message ? ` (${e.cause.message})` : ""}`);
        said = why;
        pause = Math.min(60, Math.max(pause * 2 || 1, Math.min(60, e.after ?? 0)));
        await wait(pause * 1000, undefined, { signal: stop }).catch(() => {});
      }
    }
  }
  async stop(): Promise<void> { this.end.abort(); await Promise.all(this.going.values()); }
}
