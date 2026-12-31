import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import pg from "pg";
import type { Event } from "../src/lib/build.ts";
import { makeApp } from "../src/server/app.ts";
import { readConfig } from "../src/server/config.ts";
import { Store } from "../src/server/db.ts";
import { Live } from "../src/server/live.ts";
import { play, seed } from "../src/server/pretend.ts";
import { MADE, stream } from "../src/server/sample.ts";

/** Needs a PostgreSQL where it may create and drop databases: FCON_TEST_DATABASE. */
const admin = process.env.FCON_TEST_DATABASE, skip = admin ? false : "FCON_TEST_DATABASE isn't set";
const name = `fcon_test_${process.pid}`;
let db: Store, live: Live, server: Server, base = "", port = 0, url = "", key = "", other = "";
const start = async () => { db = new Store(url); live = new Live(db); server = makeApp(readConfig({ FCON_PORT: String(port), FCON_BASE_URL: base, FCON_DATABASE: url }), db, live).listen(port, "127.0.0.1"); await new Promise((r) => server.once("listening", r)); };
const stop = async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); await db.close(); };
before(async () => {
  if (!admin) return;
  const a = new pg.Client(admin); await a.connect(); await a.query(`CREATE DATABASE ${name}`); await a.end();
  const u = new URL(admin); u.pathname = "/" + name; url = u.href;
  const probe = createServer().listen(0, "127.0.0.1"); await new Promise((r) => probe.once("listening", r));
  port = (probe.address() as AddressInfo).port; await new Promise((r) => probe.close(r)); base = `http://127.0.0.1:${port}`;
  await start(); const folder = new URL("../../migrations/", import.meta.url); await Promise.all([db.migrate(folder), db.migrate(folder)]);
  key = await db.addServer("Alpha", "Test"); other = await db.addServer("Beta", "Test");
});
after(async () => { if (!admin) return; await stop(); const a = new pg.Client(admin); await a.connect(); await a.query(`DROP DATABASE ${name}`); await a.end(); });

/** A restart closes the connections that were kept open, so one more try is fair. */
const reach = (u: string | URL, o?: RequestInit) => fetch(u, o).catch(() => fetch(u, o));
const get = (p: string) => reach(new URL(p, base)), text = async (p: string) => { const r = await get(p); assert.equal(r.status, 200, p); return r.text(); }, json = async (p: string): Promise<any> => JSON.parse(await text(p));
const ask = (method: string, p: string, body?: string | Uint8Array, k = key, headers: Record<string, string> = {}) => reach(`${base}/stream/v1/${p}`, { method, headers: { authorization: `Bearer ${k}`, ...headers }, body: body as BodyInit });
const batch = async (run: string, n: number, events: Event[] | string, k = key) => { const r = await ask("POST", `runs/${run}/batches/${n}`, new Uint8Array(gzipSync(typeof events === "string" ? events : events.map((e) => JSON.stringify(e)).join("\n"))), k, { "content-type": "application/x-ndjson", "content-encoding": "gzip" }); return { status: r.status, body: await r.json() as any }; };
const parts = (l: Event[], n: number) => Array.from({ length: n }, (_, i) => l.slice(Math.floor((i * l.length) / n), Math.floor(((i + 1) * l.length) / n)));
const old = (i: number, days = 5) => stream(MADE[i], Date.now() - days * 86_400_000), hide = (e: Event[]) => e.filter((x) => x.e !== "public");

test("keys, and what isn't a batch", { skip }, async () => {
  assert.equal((await ask("GET", "hello")).status, 200); assert.equal((await (await ask("GET", "hello")).json() as any).realm, "Alpha");
  for (const k of ["", "fcon_wrong-wrong-wrong-wrong", key.slice(0, -1)]) assert.equal((await ask("GET", "hello", undefined, k)).status, 401);
  const id = randomUUID();
  assert.equal((await batch("nope", 0, [])).status, 400); assert.equal((await batch(id, 0, "")).status, 422); assert.equal((await batch(id, 0, "{}")).body.line, 1); assert.equal((await batch(id, 1, "")).body.next, 0);
  assert.equal((await ask("POST", `runs/${id}/batches/0`, "x", key, { "content-type": "text/plain" })).status, 400);
  assert.equal((await batch(id, 0, " ".repeat(1_100_000))).status, 413, "small when zipped, too large unpacked");
  assert.equal((await ask("PUT", "players/short")).status, 400); assert.equal((await get("/stream/v1/hello")).status, 401);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM runs")).rows[0].n, 0);
  assert.equal((await batch(randomUUID(), 0, readFileSync(new URL("../../protocol/example.ndjson", import.meta.url), "utf8"))).status, 200, "the published example works as it is");
});

test("a run comes in, survives a restart, and ends", { skip }, async () => {
  const id = randomUUID(), p = parts(hide(old(0)), 9), one = await batch(id, 0, p[0]);
  assert.equal(one.body.next, 1); assert.match(one.body.page, new RegExp(`^${base}/r/[\\w-]{22}$`));
  const page = new URL(one.body.page).pathname, api = new URL(one.body.api).pathname;
  assert.deepEqual((await batch(id, 0, p[0])).body, one.body, "twice is once"); assert.deepEqual([(await batch(id, 3, p[3])).status, (await batch(id, 3, p[3])).body.next], [409, 1]);
  assert.equal((await batch(id, 1, p[1], other)).status, 409, "another server's run has its own numbers");
  for (const i of [1, 2, 3]) await batch(id, i, p[i]);
  assert.match(await text(page), /data-live/); const before = await json(api); assert.equal(before.live, true);
  await stop(); await start();
  assert.deepEqual(await json(api), before, "put together again from what was kept");
  assert.equal((await batch(id, 2, p[2])).body.next, 4);
  for (const i of [4, 5, 6, 7, 8]) assert.equal((await batch(id, i, p[i])).status, 200);
  const done = await json(api); assert.equal(done.live, false); assert.equal(done.finished, true); assert.equal(done.attempts.length, 5); assert.ok(done.attempts[0].detail.did.length > 5);
  assert.equal((await batch(id, 9, [{ t: 9e6, e: "beat" }])).status, 410); assert.equal((await batch(id, 8, p[8])).body.next, 9);
  assert.deepEqual(Object.keys(done).sort(), ["api", "attempts", "deaths", "difficulty", "finished", "health", "length", "live", "page", "place", "players", "project", "public", "realm", "sends", "started", "version"], "nothing of ours gets out");
  // Private: nowhere but at its address, and the page doesn't lead to its players.
  const html = await text(page); assert.match(html, /This run is private/); assert.match(html, /Huck Ironside/); assert.doesNotMatch(html, /\/p\/|\/g\/|sample-huck/); assert.doesNotMatch(JSON.stringify(done), /\/players\/|\/guilds\/|sample-|"who"/);
  const address = page.slice(3); assert.ok(!(await text("/")).includes(address)); assert.ok(!(await text("/api/v1/runs")).includes(address));
  assert.equal((await ask("PUT", `runs/${id}/public`, '{"on":true}', other, { "content-type": "application/json" })).status, 404);
  assert.equal((await ask("PUT", `runs/${id}/public`, '{"on":true}', key, { "content-type": "application/json" })).status, 204); assert.ok((await text("/")).includes(address));
  assert.equal((await ask("PUT", `runs/${id}/public`, '{"on":false}', key, { "content-type": "application/json" })).status, 204); assert.ok(!(await text("/")).includes(address));
});

test("a broken batch or silence ends the run at its last good moment", { skip }, async () => {
  const p = parts(hide(old(1)), 6), id = randomUUID(), { body } = await batch(id, 0, p[0]); await batch(id, 1, p[1]);
  const good = await json(new URL(body.api).pathname), bad = await batch(id, 2, [p[2][0], { t: 1, e: "beat" }]);
  assert.equal(bad.status, 422); assert.equal(bad.body.line, 2);
  const cut = await json(new URL(body.api).pathname); assert.equal(cut.live, false); assert.equal(cut.missing, true); assert.equal(cut.length, good.length); assert.equal((await batch(id, 2, p[2])).status, 410);
  const quiet = randomUUID(), q = await batch(quiet, 0, p[0]); await live.sweep(); assert.equal((await json(new URL(q.body.api).pathname)).live, true);
  await db.pool.query("UPDATE runs SET last_at = now() - interval '6 minutes' WHERE key = $1", [quiet]); await live.sweep();
  assert.match(await text(new URL(q.body.page).pathname), /Cut off/); assert.equal((await batch(quiet, 1, p[1])).status, 410);
});

test("watching a run", { skip }, async () => {
  const id = randomUUID(), p = parts(hide(old(2)), 5), { body } = await batch(id, 0, p[0]), res = await fetch(body.api + "/live"), reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  assert.match(res.headers.get("content-type")!, /event-stream/);
  let got = ""; const until = async (s: string) => { while (!got.includes(s)) { const r = await reader.read(); if (r.done) break; got += r.value; } assert.ok(got.includes(s), s); };
  await until("event: run"); for (let i = 1; i < 5; i++) await batch(id, i, p[i]); await until("event: over");
  assert.ok(got.split("event: more").length > 2); assert.doesNotMatch(got, /sample-huck|"detail"/); assert.match(await (await fetch(body.api + "/live")).text(), /^event: over/);
});

test("players and guilds have their own pages", { skip }, async () => {
  const player = await (await ask("PUT", "players/sample-huck-ironside")).json() as any, guild = await (await ask("PUT", "guilds/sample-paper-tigers")).json() as any;
  assert.deepEqual(await (await ask("PUT", "players/sample-huck-ironside")).json(), player, "always the same address");
  const elsewhere = await (await ask("PUT", "players/sample-huck-ironside", undefined, other)).json() as any; assert.notEqual(elsewhere.page, player.page); assert.match(await text(new URL(elsewhere.page).pathname), /No runs yet/);
  const p = await json(new URL(player.api).pathname), g = await json(new URL(guild.api).pathname);
  assert.equal(p.name, "Huck Ironside"); assert.ok(p.runs.length >= 3); assert.ok(p.deaths > 0); assert.equal(g.name, "Paper Tigers"); assert.equal(g.members.length, 5);
  assert.match(await text(new URL(player.page).pathname), /Compare the last two/); assert.match(await text(new URL(guild.page).pathname), /Marla Finch/); assert.doesNotMatch(await text(new URL(guild.page).pathname), new RegExp(new URL(player.page).pathname));
  // Exactly half isn't more than half.
  const half = hide(old(0)).map((e) => (e.e === "player" && Number(e.id.slice(1)) > 2 ? { t: 0, e: "player", id: e.id, class: e.class } : e)); await batch(randomUUID(), 0, half);
  assert.equal((await json(new URL(guild.api).pathname)).runs.length, g.runs.length); assert.equal((await json(new URL(player.api).pathname)).runs.length, p.runs.length + 1);
  // Two of that player's private runs can stand side by side for someone who knows both addresses.
  const done = p.runs.filter((r: any) => r.finished); const [a, b] = done.map((r: any) => new URL(r.page).pathname);
  assert.match(await text(`${a}/compare?with=${b.slice(3)}`), /Side by side/); assert.match(await text(`${a}/compare`), /no other public run/);
});

test("a player says no, and is gone from everything", { skip }, async () => {
  const id = randomUUID(), p = parts(hide(old(0)), 4), { body } = await batch(id, 0, p[0]), page = await (await ask("PUT", "players/sample-huck-ironside")).json() as any;
  await batch(id, 1, p[1]); assert.equal((await ask("DELETE", "players/never-heard-of")).status, 204); assert.equal((await ask("DELETE", "players/sample-huck-ironside")).status, 204);
  assert.equal((await get(new URL(page.page).pathname)).status, 404); await batch(id, 2, p[2]);
  const kept = await db.pool.query("SELECT r.run::text AS run, (SELECT array_agg(body) FROM batches WHERE run_id = r.id) AS bodies FROM runs r JOIN servers s ON s.id = r.server_id WHERE s.realm = 'Alpha'");
  for (const r of kept.rows) { assert.doesNotMatch(r.run ?? "", /Huck/); for (const b of r.bodies ?? []) assert.doesNotMatch(gunzipSync(b).toString(), /Huck|sample-huck/); }
  const live = await json(new URL(body.api).pathname); assert.equal(live.players[0].name, undefined); assert.equal(live.players[0].guild, undefined); assert.equal(live.players[1].name, "Marla Finch");
  assert.ok(!("key" in live)); await stop(); await start(); assert.deepEqual((await json(new URL(body.api).pathname)).players, live.players, "also after a restart");
});

test("the front page: live, a replay without names, or a sample that says so", { skip }, async () => {
  // Every older run has somebody who said no by now, so none of them is played.
  let now = await json("/api/v1/now"); assert.equal(now.kind, "sample"); assert.match(await text("/"), /made up/);
  for (const [i, days] of [[1, 1], [0, 8]]) await batch(randomUUID(), 0, hide(old(i, days)).filter((e) => e.e !== "hit" && e.e !== "heal" && e.e !== "miss"), other);
  live = new Live(db); await stop(); await start();
  now = await json("/api/v1/now"); assert.equal(now.kind, "replay"); assert.equal(now.when, "a week ago"); assert.equal(now.run.length, MADE[0].length); assert.equal(now.page, undefined);
  const html = await text("/"); assert.match(html, /Replay/); assert.match(html, /a week ago, with other names/);
  for (const t of [html, JSON.stringify(now)]) assert.doesNotMatch(t, /Huck|Marla|Vesna|Paper Tigers|sample-|"startedAt":[1-9]/);
  assert.equal((await json("/api/v1/now")).run.players[0].name, now.run.players[0].name, "everyone sees the same one");
  const id = randomUUID(), p = parts(old(0), 3), { body } = await batch(id, 0, p[0]); now = await json("/api/v1/now"); assert.equal(now.kind, "live"); assert.equal(now.page, body.page); assert.match(await text("/"), /data-live/);
});

test("the pretend server, and pages that say it's made up", { skip }, async () => {
  const k = await db.addServer("Sample", "Sample", true); await seed({ url: base, key: k, speed: 1 });
  const r = await play({ url: base, key: k, speed: Infinity }, MADE[3]), page = await text(new URL(r.page).pathname); assert.match(page, /made up/); assert.match(page, /Not finished/); assert.match(page, /Name hidden/);
  for (const x of (await json("/api/v1/runs")).runs) for (const p of [x.page, x.api, ...(x.live ? [] : [x.page + "/compare", x.api + "/compare"]), x.page + "?attempt=2", x.page + "?attempt=999", x.page + "?attempt=x"]) assert.doesNotMatch(await text(new URL(p).pathname + new URL(p).search), /undefined|NaN|\[object/, p);
  await db.tidy();
});

test("other sites can read, nobody can write, and addresses don't get out", { skip }, async () => {
  const a = await get("/api/v1/runs"); assert.equal(a.headers.get("access-control-allow-origin"), "*"); assert.equal(a.headers.get("cross-origin-resource-policy"), "cross-origin");
  const h = await get("/"); assert.equal(h.headers.get("referrer-policy"), "no-referrer"); assert.match(h.headers.get("x-robots-tag")!, /noindex/); assert.equal(h.headers.get("access-control-allow-origin"), null); assert.match(h.headers.get("content-security-policy")!, /default-src 'none'/);
  for (const m of ["POST", "PUT", "DELETE"]) for (const p of ["/", "/api/v1/runs"]) assert.equal((await fetch(base + p, { method: m })).status, 405);
  for (const p of ["/r/nope", "/r/" + "a".repeat(22), "/p/" + "a".repeat(22), "/g/x", "/api/v1/runs/" + "a".repeat(22), "/r/" + "a".repeat(22) + "/compare", "/api/v1/runs/" + "a".repeat(22) + "/live", "/mine", "/sign-in"]) assert.equal((await get(p)).status, 404, p);
  assert.equal((await get("/r/%00")).status, 400); assert.equal((await get("/r/%E0%A4%A")).status, 400); assert.match(await text("/protocol/README.md"), /stream protocol/); assert.equal(await text("/healthz"), "ok\n"); assert.match(await text("/how"), /no accounts/);
});
