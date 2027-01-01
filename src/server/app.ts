import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { WHICH, type Which } from "../lib/sums.ts";
import type { Run } from "../lib/types.ts";
import { bossesOf } from "../lib/words.ts";
import { Api } from "./api.ts";
import type { Config } from "./config.ts";
import { KEEP_DAYS, type Row, type Same, type Store } from "./db.ts";
import { events, KINDS, type Ask, type Kind } from "./events.ts";
import { WHO as ADDRESS } from "./feed.ts";
import { MOST_BATCH, type Live } from "./live.ts";
import { notes, version } from "./notes.ts";
import * as pages from "./pages.ts";

const READY = 24, MOST_WATCHERS = 1000, MOST_FROM_ONE = 40;

export function makeApp(c: Config, db: Store, live: Live) {
  const app = express(), secure = c.baseUrl.protocol === "https:", root = new URL("../../../", import.meta.url), api = new Api(c.baseUrl), folder = (p: string) => fileURLToPath(new URL(p, root));
  app.disable("x-powered-by");
  app.set("trust proxy", c.proxies);
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], fontSrc: ["'self'"], imgSrc: ["'self'"], connectSrc: ["'self'"], formAction: ["'self'"], baseUri: ["'none'"], frameAncestors: ["'none'"] } },
    // An address is the only lock, so it's never passed on to another site, and no search engine may keep it.
    referrerPolicy: { policy: "no-referrer" }, hsts: secure,
  }));
  app.use((_, res, next) => { res.set("X-Robots-Tag", "noindex, nofollow"); next(); });
  // PostgreSQL can't store a zero byte, and no honest address has one.
  app.use((req, res, next) => (/%00/.test(req.url) ? void res.status(400).type("text").send("That request isn't valid.\n") : next()));
  app.get("/healthz", async (_, res) => { await db.pool.query("SELECT 1"); res.type("text").send("ok\n"); });
  app.use(express.static(folder("public/"), { maxAge: "1h", index: false }));
  for (const [at, from] of [["/js/client", "dist/src/client/"], ["/js/lib", "dist/src/lib/"], ["/protocol", "protocol/"]]) app.use(at, express.static(folder(from), { index: false, setHeaders: (res, p) => { if (/\.(md|ndjson)$/.test(p)) res.setHeader("Content-Type", "text/plain; charset=utf-8"); } }));
  const limit = (perMinute: number) => rateLimit({ windowMs: 60_000, limit: perMinute, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many requests. Try again in a minute." } });

  /* ---------- reading: pages, and the same as JSON ---------- */
  app.use(limit(400));
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") return void res.status(405).json({ error: "This can only be read." });
    res.locals.view = { zone: goodZone(cookie(req, "zone")) } satisfies pages.View;
    res.set("Cache-Control", "private, no-cache");
    // Other sites may show this data. There's nothing to steal here: no sign-in, and no cookie that matters.
    if (req.path.startsWith("/api/")) { res.set({ "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" }); if (req.method === "OPTIONS") return void res.status(204).end(); }
    next();
  });
  const view = (res: Response) => res.locals.view as pages.View;
  const lost = (req: Request, res: Response) => void (req.path.startsWith("/api/") ? res.status(404).json({ error: "There's nothing at this address." }) : res.status(404).send(pages.message(view(res), "Not found", /^\/(player|guild|run)\//.test(req.path) ? "There's nothing at this address yet. If the game's website sent you here, it fills in with the first run." : "There's nothing at this address.")));
  app.param("a", (req, res, next, a) => (ADDRESS.test(a) ? next() : lost(req, res)));

  const both = <T>(path: string, name: string, find: (req: Request) => Promise<T | undefined>, page: (res: Response, x: T, req: Request) => string, json: (x: T) => unknown) => {
    app.get(path, async (req, res) => { const x = await find(req); x === undefined ? lost(req, res) : void res.send(page(res, x, req)); });
    app.get(`/api/v1/${name}`, async (req, res) => { const x = await find(req); x === undefined ? lost(req, res) : void res.json(json(x)); });
  };
  const full = <T extends Row>(rows: T[]) => Promise.all(rows.map((r) => live.full(r)));
  const run = async (a: string) => { const r = await db.at(a); return r && live.full(r); };

  /** `sum` is all, won, or failed, and `boss` the place of a boss in the run, from 1. */
  const sumOf = (r: Run, { query: q }: Pick<Request, "query">): pages.Of | undefined => {
    if (typeof q.sum !== "string" || !Object.hasOwn(WHICH, q.sum)) return undefined;
    const boss = typeof q.boss === "string" && /^\d{1,3}$/.test(q.boss) ? bossesOf(r)[Number(q.boss) - 1] : undefined;
    return q.boss !== undefined && boss === undefined ? undefined : { which: q.sum as Which, boss };
  };
  app.get("/", async (_, res) => { const now = await live.now(), runs = await full(await db.publicRuns()); res.send(pages.home(view(res), now, runs, now.kind === "sample")); });
  app.get("/api/v1/runs", async (_, res) => void res.json({ runs: (await full(await db.publicRuns())).map((r) => api.brief(r)) }));
  app.get("/api/v1/now/selection", async (_, res) => {
    const { kind, address, playing } = await live.now();
    res.json({ kind, address: address ?? "", playing: playing ?? "" });
  });
  app.get("/api/v1/now", async (_, res) => { const n = await live.now(), { startedAt: _s, ...r } = n.run; res.json({ kind: n.kind, ...(n.address ? api.to("runs", n.address) : {}), ...(n.when ? { when: n.when } : {}), at: n.at, speed: n.speed, run: r }); });
  app.get("/how", (_, res) => void res.send(pages.howPage(view(res), KEEP_DAYS)));

  both("/release-notes", "release-notes", async () => notes, (res, x) => pages.notesPage(view(res), x), (x) => ({ version, notes: x }));
  both("/run/:a", "runs/:a", (req) => run(String(req.params.a)), (res, x, req) => pages.runPage(view(res), x, /^\d{1,4}$/.test(String(req.query.attempt)) ? Number(req.query.attempt) - 1 : undefined, sumOf(x.run, req)), (x) => api.run(x));
  // The numbers behind the run page's "Added up".
  app.get("/api/v1/runs/:a/totals", async (req, res) => { const s = await run(String(req.params.a)), of = s && sumOf(s.run, { query: { sum: "all", ...req.query } }); s && of ? void res.json(api.totals(s, of)) : lost(req, res); });
  both("/run/:a/compare", "runs/:a/compare", async (req) => {
    const a = await run(String(req.params.a)), asked = typeof req.query.with === "string" ? req.query.with : undefined;
    if (!a || a.run.live) return undefined;
    const others: pages.Full[] = await db.alike(a);
    let b = asked ? others.find((o) => o.address === asked) : others[0];
    // Someone who knows the address of a private run may compare it as well, by the same rules.
    if (asked && !b && ADDRESS.test(asked)) { const o = await run(asked), same = (x: pages.Full) => [x.server_id, x.run.place, x.run.players.length, x.run.version, x.run.difficulty].join("|"); if (o && o.id !== a.id && !o.run.live && same(o) === same(a)) others.unshift((b = o)); }
    return { a, others, b };
  }, (res, x) => pages.comparePage(view(res), x.a, x.others, x.b), (x) => (x.b ? api.compare(x.a, x.b) : { a: api.brief(x.a), b: null }));
  // Reading a recording is the most work a page can ask for.
  app.use(["/run/:a/events", "/api/v1/runs/:a/events"], limit(60));
  both("/run/:a/events", "runs/:a/events", async (req): Promise<pages.Events | undefined> => {
    const s = await run(String(req.params.a));
    if (!s) return undefined;
    const q = req.query, r = s.run, among = (x: unknown, n: number) => (typeof x === "string" && /^\d{1,4}$/.test(x) && Number(x) >= 1 && Number(x) <= n ? Number(x) - 1 : undefined), text = (x: unknown) => (typeof x === "string" && x && x.length <= 200 ? x : undefined);
    const death = among(q.death, r.deaths.length), attempt = death === undefined ? among(q.attempt, r.attempts.length) : undefined, a = attempt === undefined ? undefined : r.attempts[attempt], [since, till] = a ? stretch(q, a.length) : [], d = death === undefined ? undefined : r.deaths[death];
    const player = among(q.player, r.players.length), kind = text(q.kind) && Object.hasOwn(KINDS, String(q.kind)) ? (q.kind as Kind) : undefined, ability = text(q.ability);
    const asked: Ask = { ...(d ? { from: Math.max(0, d.t - 10), until: d.t, to: d.player } : { from: (a?.start ?? 0) + (since ?? 0), until: a ? a.start + (till ?? a.length) : r.length, player, kind, ability }), at: text(q.at) };
    const query = new URLSearchParams(Object.entries(d ? { death: death! + 1 } : { attempt: attempt === undefined ? undefined : attempt + 1, from: since, to: till, player: player === undefined ? undefined : player + 1, kind, ability }).flatMap(([k, x]) => (x === undefined ? [] : [[k, String(x)]]))).toString();
    const words = (await db.hasRecording(s.id)) ? await live.words(s) : null;
    return { run: s, asked, attempt, death, stretch: since === undefined ? undefined : [since, till!], query, found: words ? await events(db, s.id, r, words, asked) : undefined };
  }, (res, x) => pages.eventsPage(view(res), x), (x) => api.events(x));

  // One fight, blow by blow. A finished one never changes, so the last few are kept ready.
  const ready = new Map<string, Buffer>();
  const sendFight = (req: Request, res: Response, body: Buffer) => { res.type("json").vary("Accept-Encoding"); if (/\bgzip\b/.test(req.get("accept-encoding") ?? "")) res.set("Content-Encoding", "gzip").end(body); else res.end(gunzipSync(body)); };
  const fights = limit(60);
  app.get("/api/v1/runs/:a/fights/:n", fights, async (req, res) => {
    const s = await run(String(req.params.a)), n = /^\d{1,4}$/.test(String(req.params.n)) ? Number(req.params.n) - 1 : -1, a = s?.run.attempts[n];
    if (!s || !a || a.going) return lost(req, res);
    const k = `${s.id}/${n}`;
    let body = ready.get(k);
    if (!body) {
      const f = await live.fight(s, n);
      if (!f) return lost(req, res);
      body = gzipSync(JSON.stringify(f));
      if (!s.run.live) { ready.set(k, body); if (ready.size > READY) ready.delete(ready.keys().next().value!); }
    }
    sendFight(req, res, body);
  });
  // One fight over time, for its graphs.
  app.get("/api/v1/runs/:a/graphs/:n", limit(60), async (req, res) => {
    const s = await run(String(req.params.a)), n = /^\d{1,4}$/.test(String(req.params.n)) ? Number(req.params.n) - 1 : -1, x = s?.run.attempts[n] && await live.graph(s, n);
    s && x ? void res.json(api.graph(s, n, x)) : lost(req, res);
  });
  app.get("/api/v1/now/fights/:n", fights, (req, res) => { const f = live.sampleFight(String(req.query.playing), Number(req.params.n) - 1); f ? res.json(f) : lost(req, res); });

  both("/rankings", "rankings", () => db.ranked(), (res, x) => pages.rankingsPage(view(res), x), (x) => api.rankings(x));
  both("/rankings/board", "rankings/board", async (req): Promise<pages.Board | undefined> => {
    const q = req.query, text = (x: unknown) => (typeof x === "string" && x.length <= 200 ? x : ""), same: Same = { realm: text(q.realm), place: text(q.place), difficulty: text(q.difficulty), players: Number(text(q.players)), version: text(q.version) };
    const alike = (await db.ranked()).filter((x) => x.realm === same.realm && x.place === same.place && x.difficulty === same.difficulty && x.players === same.players), here = alike.find((x) => x.version === same.version);
    if (!here) return undefined;
    const groups = await db.groups(same), bosses = await db.bosses(same), boss = bosses.find((x) => x === q.boss) ?? bosses.at(-1), classes = boss === undefined ? [] : await db.classes(same, boss), cls = classes.find((c) => c === q.class);
    const [damage, healing] = boss === undefined ? [[], []] : await Promise.all([db.players(same, boss, "damage", cls), db.players(same, boss, "healing", cls)]);
    return { same, sample: here.sample, versions: alike, groups, bosses, boss, cls, classes, damage, healing };
  }, (res, x) => pages.boardPage(view(res), x), (x) => api.ranking(x));
  both("/player/:a", "players/:a", async (req) => {
    const address = String(req.params.a), p = await db.ofPerson(address);
    if (!p) return undefined;
    const runs = (await full(p.runs)) as (pages.Full & { slot: number })[];
    return { address, realm: p.realm, runs, seen: runs.map((r) => ({ run: r.run, me: r.slot })), standings: await db.standings(address) };
  }, (res, x) => pages.playerPage(view(res), x), (x) => api.player(x));
  both("/guild/:a", "guilds/:a", async (req) => { const address = String(req.params.a), g = await db.ofGuild(address); return g && { address, ...g, runs: await full(g.runs) }; }, (res, x) => pages.guildPage(view(res), x), (x) => api.guild(x));

  /* A run while it's going on, as server-sent events: `run` once, then `more` and `beats` (src/lib/fight.ts), then `over`. */
  const watchers = new Map<string, number>();
  let all = 0;
  app.get("/api/v1/runs/:a/live", async (req, res) => {
    const row = await db.at(String(req.params.a)), ip = req.ip ?? "", here = watchers.get(ip) ?? 0;
    if (!row) return lost(req, res);
    if (all >= MOST_WATCHERS || here >= MOST_FROM_ONE) return void res.status(429).json({ error: "Too many people are watching. Try again later." });
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" }).flushHeaders();
    const tell = (event: string, x: unknown) => {
      // Someone too slow to keep up starts again instead of filling the memory.
      if (res.writableLength > 4 * MOST_BATCH) return void res.destroy();
      res.write(`event: ${event}\ndata: ${JSON.stringify(x)}\n\n`);
      if (event === "over") res.end();
    };
    if (row.state !== "live") return tell("over", {});
    all++; watchers.set(ip, here + 1);
    const beat = setInterval(() => void res.write(": still here\n\n"), 20_000);
    let stop: (() => void) | undefined, gone = false;
    res.once("close", () => { gone = true; clearInterval(beat); stop?.(); all--; const n = watchers.get(ip)! - 1; n ? watchers.set(ip, n) : watchers.delete(ip); });
    stop = await live.watch(row, tell);
    if (gone) stop();
  });

  app.use((req, res) => lost(req, res));
  app.use((e: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(e);
    const status = e.status >= 400 && e.status < 500 ? e.status : 500;
    // The path isn't logged: it can hold an address.
    if (status === 500) console.error(req.method, e);
    const text = status === 413 ? "That's too large." : status === 500 ? "Something broke on our side." : "That request isn't valid.";
    /^\/api\//.test(req.originalUrl) ? res.status(status).json({ error: text }) : res.status(status).type("text").send(text + "\n");
  });
  return app;
}

/** A part of an attempt, as `from` and `to` in seconds from the pull. */
function stretch(q: Request["query"], length: number): [number, number] | [] {
  const num = (x: unknown) => (typeof x === "string" && /^\d{1,5}(\.\d{1,3})?$/.test(x) ? Number(x) : NaN), a = num(q.from), b = Math.min(length, num(q.to));
  return a < b ? [a, b] : [];
}
function cookie(req: Request, name: string): string | undefined {
  const v = (req.get("cookie") ?? "").split(";").map((p) => p.trim()).find((p) => p.startsWith(name + "="))?.slice(name.length + 1);
  try { return v && decodeURIComponent(v); } catch { return undefined; }
}
/** The browser tells us its time zone, so dates match the player's calendar. */
function goodZone(z: string | undefined): string { try { return z && z.length < 50 ? new Intl.DateTimeFormat("en-US", { timeZone: z }).resolvedOptions().timeZone : "UTC"; } catch { return "UTC"; } }
