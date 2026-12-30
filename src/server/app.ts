import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import * as oidc from "openid-client";
import { BadRecording } from "../lib/read.ts";
import type { Config } from "./config.ts";
import { KEEP_DAYS, SESSION_DAYS, type Store, type User } from "./db.ts";
import * as pages from "./pages.ts";

const unzip = promisify(gunzip);
/** A shared run should be well under a megabyte. */
export const MAX_UPLOAD = 2 * 1024 * 1024, MAX_TEXT = 24 * 1024 * 1024;

export function makeApp(c: Config, db: Store) {
  const app = express(), secure = c.baseUrl.protocol === "https:", root = new URL("../../../", import.meta.url);
  const session = secure ? "__Host-fcon" : "fcon", flow = secure ? "__Host-fcon-flow" : "fcon-flow";
  const kept = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
  app.disable("x-powered-by");
  app.set("trust proxy", c.proxies);
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], fontSrc: ["'self'"], imgSrc: ["'self'"], connectSrc: ["'self'"], formAction: ["'self'", ...(c.oidc ? [c.oidc.issuer.origin] : [])], baseUri: ["'none'"], frameAncestors: ["'none'"] } },
    referrerPolicy: { policy: "same-origin" }, hsts: secure,
  }));
  // PostgreSQL can't store a zero byte, and no honest address has one.
  app.use((req, res, next) => (/%00/.test(req.url) ? void res.status(400).type("text").send("That request isn't valid.\n") : next()));
  app.get("/healthz", async (_, res) => { await db.pool.query("SELECT 1"); res.type("text").send("ok\n"); });
  app.use(express.static(fileURLToPath(new URL("public/", root)), { maxAge: "1h", index: false }));
  app.use("/js/client", express.static(fileURLToPath(new URL("dist/src/client/", root)), { index: false }));
  app.use("/js/lib", express.static(fileURLToPath(new URL("dist/src/lib/", root)), { index: false }));
  const limit = (perMinute: number) => rateLimit({ windowMs: 60_000, limit: perMinute, standardHeaders: "draft-7", legacyHeaders: false, message: "Too many requests. Try again in a minute.\n" });
  app.use(limit(240));

  /* ---------- DRED's side: one address, one key, one gzipped recording ---------- */
  app.post("/api/v1/runs", limit(30), async (req, res, next) => {
    const user = await db.userOfKey(/^Bearer (fcon_[\w-]{32})$/.exec(req.get("authorization") ?? "")?.[1] ?? "");
    if (!user) return void res.status(401).json({ error: "This key isn't known. Make a new one on the FCON site." });
    res.locals.user = user;
    next();
  }, express.raw({ type: "application/gzip", limit: MAX_UPLOAD, inflate: false }), async (req, res) => {
    if (!Buffer.isBuffer(req.body)) return void res.status(415).json({ error: "Send a gzipped recording as application/gzip." });
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(await unzip(req.body, { maxOutputLength: MAX_TEXT })); } catch { return void res.status(400).json({ error: "The file can't be unpacked, or it's too large." }); }
    try {
      const made = await db.addRun((res.locals.user as User).id, text, { listed: req.query.listed === "1", showName: req.query.name === "1" });
      res.status(made.again ? 200 : 201).json({ id: made.id, url: new URL(`/r/${made.id}`, c.baseUrl).href });
    } catch (e) { if (e instanceof BadRecording) return void res.status(422).json({ error: e.message }); throw e; }
  });

  /* ---------- pages ---------- */
  app.use(express.urlencoded({ extended: false, limit: "4kb", parameterLimit: 10 }));
  app.use(async (req, res, next) => {
    // Forms may only come from our own pages.
    if (req.method !== "GET" && req.method !== "HEAD" && req.get("origin") !== c.baseUrl.origin) return void res.status(403).type("text").send("This form didn't come from FCON.\n");
    const jar = cookies(req), token = jar[session];
    res.locals.view = { user: token ? await db.userOf(token) : undefined, zone: goodZone(jar.zone), signInLabel: c.demo ? "test player" : c.oidc?.label } satisfies pages.View;
    res.set("Cache-Control", "private, no-cache");
    next();
  });
  const view = (res: Response) => res.locals.view as pages.View;
  const signedIn = (_: Request, res: Response, next: NextFunction) => (view(res).user ? next() : res.redirect(303, "/sign-in"));
  const me = (res: Response) => view(res).user!.id;
  const lost = (res: Response) => void res.status(404).send(pages.message(view(res), "Not found", "There's no run here. It may have been deleted."));

  app.param("id", (_, res, next, id) => (/^\w{12}$/.test(id) ? next() : lost(res)));
  app.get("/", async (req, res) => {
    const server = typeof req.query.server === "string" ? req.query.server.slice(0, 80) : undefined;
    res.send(pages.home(view(res), await db.latest(server, view(res).user?.id), await db.servers(), server));
  });
  app.get("/how", (_, res) => void res.send(pages.howPage(view(res), KEEP_DAYS)));
  app.get("/r/:id", async (req, res) => {
    const s = await db.run(req.params.id, view(res).user?.id);
    if (!s) return lost(res);
    const last = s.run.attempts.length - 1, asked = Number(req.query.attempt) - 1;
    res.send(pages.runPage(view(res), s, Number.isInteger(asked) && asked >= 0 && asked <= last ? asked : last));
  });
  app.get("/r/:id/compare", async (req, res) => {
    const viewer = view(res).user?.id, a = await db.run(req.params.id, viewer);
    if (!a) return lost(res);
    const others = await db.alike(a, viewer), asked = typeof req.query.with === "string" ? req.query.with : undefined;
    let b = asked ? others.find((o) => o.id === asked) : others[0];
    // An unlisted run may be compared by someone who knows its address, under the same fair conditions.
    if (asked && !b) { b = await db.run(asked, viewer); if (b && (b.id === a.id || !a.version || b.run.place !== a.run.place || b.run.players.length !== a.run.players.length || b.project !== a.project || b.version !== a.version)) b = undefined; if (b) others.unshift(b); }
    res.send(pages.comparePage(view(res), a, others, b));
  });
  app.post("/r/:id/report", limit(5), async (req, res) => {
    const s = await db.run(String(req.params.id)), reason = String(req.body?.reason ?? "").replaceAll("\0", "").trim().slice(0, 500);
    if (!s) return lost(res);
    if (reason) await db.report(s.id, reason);
    res.send(pages.message(view(res), "Thank you", "Your report was saved. Somebody will look at this run."));
  });

  app.post("/r/:id/listed", signedIn, async (req, res) => ((await db.setListed(String(req.params.id), me(res), req.body?.on === "1")) ? res.redirect(303, `/r/${req.params.id}`) : lost(res)));
  app.post("/r/:id/hide-name", signedIn, async (req, res) => ((await db.hideName(String(req.params.id), me(res))) ? res.redirect(303, `/r/${req.params.id}`) : lost(res)));
  app.get("/r/:id/delete", signedIn, async (req, res) => { const s = await db.run(String(req.params.id), me(res)); if (!s?.mine) return lost(res); res.send(pages.confirmDelete(view(res), s)); });
  app.post("/r/:id/delete", signedIn, async (req, res) => ((await db.remove(String(req.params.id), me(res))) ? res.redirect(303, "/mine") : lost(res)));
  app.get("/mine", signedIn, async (_, res) => void res.send(pages.minePage(view(res), await db.mine(me(res)), await db.hasKey(me(res)))));
  app.post("/mine/key", signedIn, async (_, res) => { const key = await db.newKey(me(res)); res.set("Cache-Control", "no-store").send(pages.minePage(view(res), await db.mine(me(res)), true, key)); });
  app.get("/mine/delete", signedIn, (_, res) => void res.send(pages.confirmDelete(view(res), null)));
  app.post("/mine/delete", signedIn, async (_, res) => { await db.removeAll(me(res)); res.redirect(303, "/mine"); });

  /* ---------- sign-in ---------- */
  const enter = async (res: Response, provider: string, subject: string, label: string) => {
    const { token } = await db.signIn(provider, subject, label);
    res.cookie(session, token, { ...kept, maxAge: SESSION_DAYS * 86_400_000 }).redirect(303, "/mine");
  };
  app.get("/sign-in", (_, res) => (view(res).user ? res.redirect(303, "/mine") : c.demo || c.oidc ? void res.send(pages.signInPage(view(res), c.demo)) : lost(res)));
  app.post("/sign-out", async (req, res) => { const t = cookies(req)[session]; if (t) await db.signOut(t); res.clearCookie(session, kept).redirect(303, "/"); });
  if (c.demo) app.post("/demo/sign-in", async (req, res) => { const as = req.body?.as === "Another Player" ? "Another Player" : "Test Player"; await enter(res, "demo", as, as); });
  if (c.oidc) {
    const o = c.oidc, back = new URL("/sign-in/back", c.baseUrl).href;
    let found: Promise<oidc.Configuration> | undefined;
    // Asked for on first use, so FCON starts even while the sign-in server is down.
    const issuer = () => (found ??= oidc.discovery(o.issuer, o.clientId, undefined, oidc.ClientSecretBasic(o.clientSecret), o.issuer.protocol === "http:" ? { execute: [oidc.allowInsecureRequests] } : undefined).catch((e) => { found = undefined; throw e; }));
    app.post("/sign-in/start", limit(20), async (_, res) => {
      const f = { state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier() };
      const to = oidc.buildAuthorizationUrl(await issuer(), { redirect_uri: back, scope: "openid profile", state: f.state, nonce: f.nonce, code_challenge: await oidc.calculatePKCECodeChallenge(f.verifier), code_challenge_method: "S256" });
      res.cookie(flow, JSON.stringify(f), { ...kept, maxAge: 600_000 }).redirect(303, to.href);
    });
    app.get("/sign-in/back", limit(20), async (req, res) => {
      res.clearCookie(flow, kept);
      try {
        const f = JSON.parse(cookies(req)[flow] ?? "null");
        const t = await oidc.authorizationCodeGrant(await issuer(), new URL(req.originalUrl, c.baseUrl), { pkceCodeVerifier: f.verifier, expectedState: f.state, expectedNonce: f.nonce, idTokenExpected: true });
        const who = t.claims()!;
        await enter(res, o.issuer.href, who.sub, String(who.preferred_username ?? who.name ?? "Player"));
      } catch (e) { console.error("sign-in:", (e as Error).message); res.status(400).send(pages.message(view(res), "Sign-in didn't work", "Nothing was changed. Please try again.")); }
    });
  }

  app.use((_, res) => lost(res));
  app.use((e: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(e);
    const status = e.status >= 400 && e.status < 500 ? e.status : 500;
    if (status === 500) console.error(req.method, req.path, e);
    const text = status === 413 ? "That's too large." : status === 500 ? "Something broke on our side." : "That request isn't valid.";
    req.path.startsWith("/api/") ? res.status(status).json({ error: text }) : res.status(status).type("text").send(text + "\n");
  });
  return app;
}

function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  for (const part of (req.get("cookie") ?? "").split(";")) { const i = part.indexOf("="); if (i > 0) try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* not one of ours */ } }
  return out;
}
/** The browser tells us its time zone, so dates match the player's calendar. */
function goodZone(z: string | undefined): string { try { return z && z.length < 50 ? new Intl.DateTimeFormat("en-US", { timeZone: z }).resolvedOptions().timeZone : "UTC"; } catch { return "UTC"; } }
