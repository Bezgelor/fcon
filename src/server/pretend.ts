import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import type { Event } from "../lib/build.ts";
import { MADE, stream, type Made } from "./sample.ts";

const ONE_ANSWER = 1024 * 1024, MOST_READERS = 8, MOST_WAIT = 25;
const sha = (s: string) => createHash("sha256").update(s).digest();

/**
 * The feed of a pretend game server: a list with numbers, and two addresses to read it at. A real one has to do no more than this
 * (protocol/README.md), but it keeps its list in a database.
 */
export class Feed {
  private readonly realm: string; private readonly key: string; private readonly most: number;
  private lines: { seq: number; text: string }[] = [];
  /** Starts at the clock, so the numbers go up even when the list begins again. */
  private seq = Date.now();
  private readonly waiting = new Set<() => void>();
  private readers = 0;
  constructor(o: { realm: string; key: string; most?: number }) { this.realm = o.realm; this.key = o.key; this.most = o.most ?? 50_000; }

  add(x: { run: string; n: number; events: Event[] } | { run: string; public: boolean } | { forget: string } | { renamed: string; was: string; now?: string }): number {
    this.lines.push({ seq: ++this.seq, text: JSON.stringify({ seq: this.seq, ...x }) });
    if (this.lines.length > this.most) this.lines.splice(0, this.lines.length - this.most);
    for (const go of this.waiting) go();
    return this.seq;
  }
  answer = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const u = new URL(req.url ?? "/", "http://feed"), say = (status: number, x: object) => void res.writeHead(status, { "content-type": "application/json", ...(status === 429 ? { "retry-after": "5" } : {}) }).end(JSON.stringify(x));
    if (!timingSafeEqual(sha(req.headers.authorization ?? ""), sha(`Bearer ${this.key}`))) return say(401, { error: "This key isn't known." });
    if (req.method !== "GET") return say(405, { error: "This can only be read." });
    if (u.pathname === "/hello") return say(200, { protocol: 1, realm: this.realm, project: "Sample", latest: this.seq });
    if (u.pathname !== "/feed") return say(404, { error: "There's nothing here." });
    const after = Number(u.searchParams.get("after") ?? 0), seconds = Number(u.searchParams.get("wait") ?? 0);
    if (!Number.isSafeInteger(after) || after < 0 || !(seconds >= 0)) return say(400, { error: "`after` and `wait` are whole numbers." });
    if (this.readers >= MOST_READERS) return say(429, { error: "Too many are reading." });
    this.readers++;
    try { if (this.seq <= after || !this.lines.length) await this.news(Math.min(seconds, MOST_WAIT) * 1000, res); } finally { this.readers--; }
    let body = "";
    for (let i = this.lines.findIndex((l) => l.seq > after); i >= 0 && i < this.lines.length; i++) { const { text } = this.lines[i]; if (body && body.length + text.length > ONE_ANSWER) break; body += text + "\n"; }
    const zip = /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
    res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store", "feed-latest": this.seq, ...(zip ? { "content-encoding": "gzip" } : {}) }).end(zip ? gzipSync(body) : body);
  };
  /** Until something new is in the list, the time is up, or the reader has gone. */
  private news(ms: number, res: ServerResponse): Promise<void> {
    return new Promise((r) => { const done = () => { clearTimeout(t); this.waiting.delete(done); res.off("close", done); r(); }, t = setTimeout(done, ms); this.waiting.add(done); res.once("close", done); });
  }
}

/** Plays one run into the feed. At speed Infinity it's there at once, as if it had happened `daysAgo`. Returns the run's id. */
export async function play(f: Feed, m: Made, speed: number, stop?: AbortSignal, begun?: (run: string) => void): Promise<string> {
  const old = speed === Infinity, began = Date.now(), events = stream(m, old ? began - m.daysAgo * 86_400_000 : began), run = randomUUID();
  let at = 0;
  for (let n = 0; at < events.length; ) {
    const until = old ? Infinity : (Date.now() - began) * speed, from = at;
    while (at < events.length && events[at].t <= until && (!old || at - from < 4000)) at++;
    if (at > from) { f.add({ run, n, events: events.slice(from, at) }); if (!n++) begun?.(run); }
    if (!old) await wait(1000, undefined, { signal: stop });
  }
  return run;
}
/** The older runs, so there's something to look at. */
export async function seed(f: Feed): Promise<void> { for (const m of [...MADE].sort((a, b) => b.daysAgo - a.daysAgo)) await play(f, m, Infinity); }

if (import.meta.main) {
  const arg = (n: string) => { const i = process.argv.indexOf("--" + n); return i < 0 ? undefined : process.argv[i + 1]; }, stop = new AbortController(), { signal } = stop;
  const key = process.env.FCON_KEY ?? "", speed = Number(arg("speed") ?? 1), port = Number(process.env.FCON_FEED_PORT ?? 4681), log = (m: string) => console.log(new Date().toISOString(), m);
  if (key.length < 20) { console.error("Set FCON_KEY to the key FCON has for this server."); process.exit(1); }
  const feed = new Feed({ realm: "Sample", key }), server = createServer((q, a) => void feed.answer(q, a)).listen(port, "127.0.0.1", () => log(`The feed is at http://127.0.0.1:${port}/`));
  for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, () => { stop.abort(); server.close(); server.closeAllConnections(); });
  /** What a game server's site does to show its players their pages. */
  const ask = async (method: string, path: string, tries = 60): Promise<string> => {
    for (; tries > 0; tries--) {
      const r = await fetch(new URL(`/server/v1/${path}`, process.env.FCON_URL ?? "http://localhost:4680"), { method, headers: { authorization: `Bearer ${key}` } }).catch(() => undefined);
      if (r?.ok) return (await r.json() as any).page;
      await wait(1000, undefined, { signal });
    }
    return "FCON doesn't answer";
  };
  const show = (what: string, method: string, path: string) => void ask(method, path).then((page) => log(`${what}: ${page}`)).catch(() => {});
  try {
    if (process.argv.includes("--seed")) await seed(feed);
    show("Player", "PUT", "players/sample-huck-ironside"); show("Guild", "PUT", "guilds/sample-paper-tigers");
    for (let i = 0; ; i++) { const m = MADE[i % 3]; await play(feed, { ...m, seed: Date.now() % 100_000 }, speed, signal, (run) => show(m.place, "GET", `runs/${run}`)); await wait(Number(arg("rest") ?? 60) * 1000, undefined, { signal }); }
  } catch (e) { if (!signal.aborted) throw e; }
}
