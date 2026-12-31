import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { MOST_PLAYERS } from "../lib/build.ts";
import { Api } from "./api.ts";
import type { Config } from "./config.ts";
import { KEEP_DAYS, type Row, type Server, type Store } from "./db.ts";
import type { Live } from "./live.ts";
import * as pages from "./pages.ts";

export const MAX_BATCH = 1024 * 1024;
const ADDRESS = /^[\w-]{22}$/, WHO = /^[\w-]{8,80}$/, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MOST_WATCHERS = 1000, MOST_FROM_ONE = 40;

export function makeApp(c: Config, db: Store, live: Live) {
  const app = express(), secure = c.baseUrl.protocol === "https:", root = new URL("../../../", import.meta.url), api = new Api(c.baseUrl), folder = (p: string) => fileURLToPath(new URL(p, root));
  app.disable("x-powered-by");
  app.set("trust proxy", c.proxies);
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], fontSrc: ["'self'"], imgSrc: ["'self'"], connectSrc: ["'self'"], formAction: ["'none'"], baseUri: ["'none'"], frameAncestors: ["'none'"] } },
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

  /* ---------- a game server's side: protocol/README.md ---------- */
  const s = express.Router(), from = (res: Response) => res.locals.server as Server;
  s.use(rateLimit({ windowMs: 60_000, limit: 30, skipSuccessfulRequests: true, requestWasSuccessful: (_, res) => res.statusCode !== 401, standardHeaders: false, legacyHeaders: false, message: { error: "Too many wrong keys. Try again in a minute." } }));
  s.use(async (req, res, next) => {
    const key = /^Bearer (fcon_[\w-]{20,80})$/.exec(req.get("authorization") ?? "")?.[1], server = key && (await db.serverOf(key));
    if (!server) return void res.status(401).json({ error: "This key isn't known." });
    res.locals.server = server;
    next();
  });
  s.param("id", (_, res, next, id) => (UUID.test(id) ? next() : void res.status(400).json({ error: "The run id isn't a UUID." })));
  s.param("who", (_, res, next, who) => (WHO.test(who) ? next() : void res.status(400).json({ error: "A `who` has 8 to 80 letters, digits, underscores, and hyphens." })));
  s.get("/hello", (_, res) => void res.json({ realm: from(res).realm, project: from(res).project, limits: { batch: MAX_BATCH, players: MOST_PLAYERS, hours: 12, quiet: 300 } }));
  s.post("/runs/:id/batches/:n", express.raw({ type: "application/x-ndjson", limit: MAX_BATCH }), async (req, res) => {
    const n = Number(req.params.n);
    if (!/^\d{1,7}$/.test(String(req.params.n))) return void res.status(400).json({ error: "The batch number isn't a whole number." });
    if (!Buffer.isBuffer(req.body)) return void res.status(400).json({ error: "Send the events as application/x-ndjson." });
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(req.body); } catch { return void res.status(400).json({ error: "This isn't UTF-8." }); }
    const { status, ...a } = await live.take(from(res), String(req.params.id).toLowerCase(), n, text);
    if ("address" in a) return void res.json({ next: a.next, ...api.to("runs", a.address) });
    res.status(status).json(status === 410 ? { error: "This run is over." } : a);
  });
  s.put("/runs/:id/public", express.json({ limit: "1kb" }), async (req, res) => {
    if (typeof req.body?.on !== "boolean") return void res.status(400).json({ error: "Send {\"on\": true} or {\"on\": false}." });
    (await db.setPublic(from(res).id, req.params.id.toLowerCase(), req.body.on)) ? res.status(204).end() : res.status(404).json({ error: "There's no such run." });
  });
  s.put("/players/:who", async (req, res) => void res.json(api.to("players", (await db.person(from(res).id, req.params.who)).address)));
  s.put("/guilds/:who", async (req, res) => void res.json(api.to("guilds", (await db.guild(from(res).id, req.params.who)).address)));
  s.delete("/players/:who", async (req, res) => { await live.forget(from(res), req.params.who); res.status(204).end(); });
  s.use((_, res) => void res.status(404).json({ error: "There's nothing here. See the protocol." }));
  app.use("/stream/v1", s);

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
  const lost = (req: Request, res: Response) => void (req.path.startsWith("/api/") ? res.status(404).json({ error: "There's nothing at this address." }) : res.status(404).send(pages.message(view(res), "Not found", "There's nothing at this address.")));
  app.param("a", (req, res, next, a) => (ADDRESS.test(a) ? next() : lost(req, res)));

  const both = <T>(path: string, name: string, find: (req: Request) => Promise<T | undefined>, page: (res: Response, x: T, req: Request) => string, json: (x: T) => unknown) => {
    app.get(path, async (req, res) => { const x = await find(req); x === undefined ? lost(req, res) : void res.send(page(res, x, req)); });
    app.get(`/api/v1/${name}`, async (req, res) => { const x = await find(req); x === undefined ? lost(req, res) : void res.json(json(x)); });
  };
  const full = <T extends Row>(rows: T[]) => Promise.all(rows.map((r) => live.full(r)));
  const run = async (a: string) => { const r = await db.at(a); return r && live.full(r); };

  app.get("/", async (_, res) => { const now = await live.now(), runs = await full(await db.publicRuns()); res.send(pages.home(view(res), now, runs, now.kind === "sample")); });
  app.get("/api/v1/runs", async (_, res) => void res.json({ runs: (await full(await db.publicRuns())).map((r) => api.brief(r)) }));
  app.get("/api/v1/now", async (_, res) => { const n = await live.now(), { startedAt: _s, ...r } = n.run; res.json({ kind: n.kind, ...(n.address ? api.to("runs", n.address) : {}), ...(n.when ? { when: n.when } : {}), at: n.at, speed: n.speed, run: r }); });
  app.get("/how", (_, res) => void res.send(pages.howPage(view(res), KEEP_DAYS)));

  both("/r/:a", "runs/:a", (req) => run(String(req.params.a)), (res, x, req) => pages.runPage(view(res), x, /^\d{1,4}$/.test(String(req.query.attempt)) ? Number(req.query.attempt) - 1 : undefined), (x) => api.run(x));
  both("/r/:a/compare", "runs/:a/compare", async (req) => {
    const a = await run(String(req.params.a)), asked = typeof req.query.with === "string" ? req.query.with : undefined;
    if (!a || a.run.live) return undefined;
    const others: pages.Full[] = await db.alike(a);
    let b = asked ? others.find((o) => o.address === asked) : others[0];
    // Someone who knows the address of a private run may compare it as well, by the same rules.
    if (asked && !b && ADDRESS.test(asked)) { const o = await run(asked), same = (x: pages.Full) => [x.server_id, x.run.place, x.run.players.length, x.run.version, x.run.difficulty].join("|"); if (o && o.id !== a.id && !o.run.live && same(o) === same(a)) others.unshift((b = o)); }
    return { a, others, b };
  }, (res, x) => pages.comparePage(view(res), x.a, x.others, x.b), (x) => (x.b ? api.compare(x.a, x.b) : { a: api.brief(x.a), b: null }));
  both("/p/:a", "players/:a", async (req) => {
    const address = String(req.params.a), p = await db.ofPerson(address);
    if (!p) return undefined;
    const runs = (await full(p.runs)) as (pages.Full & { slot: number })[];
    return { address, realm: p.realm, runs, seen: runs.map((r) => ({ run: r.run, me: r.slot })) };
  }, (res, x) => pages.playerPage(view(res), x), (x) => api.player(x));
  both("/g/:a", "guilds/:a", async (req) => { const address = String(req.params.a), g = await db.ofGuild(address); return g && { address, ...g, runs: await full(g.runs) }; }, (res, x) => pages.guildPage(view(res), x), (x) => api.guild(x));

  /* A run while it's going on, as server-sent events: `run` once, then `more`, then `over`. */
  const watchers = new Map<string, number>();
  let all = 0;
  app.get("/api/v1/runs/:a/live", async (req, res) => {
    const row = await db.at(String(req.params.a)), ip = req.ip ?? "", here = watchers.get(ip) ?? 0;
    if (!row) return lost(req, res);
    if (all >= MOST_WATCHERS || here >= MOST_FROM_ONE) return void res.status(429).json({ error: "Too many people are watching. Try again later." });
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" }).flushHeaders();
    const tell = (event: string, x: unknown) => {
      // Someone too slow to keep up starts again instead of filling the memory.
      if (res.writableLength > 4 * MAX_BATCH) return void res.destroy();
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
    /^\/(api|stream)\//.test(req.originalUrl) ? res.status(status).json({ error: text }) : res.status(status).type("text").send(text + "\n");
  });
  return app;
}

function cookie(req: Request, name: string): string | undefined {
  const v = (req.get("cookie") ?? "").split(";").map((p) => p.trim()).find((p) => p.startsWith(name + "="))?.slice(name.length + 1);
  try { return v && decodeURIComponent(v); } catch { return undefined; }
}
/** The browser tells us its time zone, so dates match the player's calendar. */
function goodZone(z: string | undefined): string { try { return z && z.length < 50 ? new Intl.DateTimeFormat("en-US", { timeZone: z }).resolvedOptions().timeZone : "UTC"; } catch { return "UTC"; } }
