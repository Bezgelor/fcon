import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer as serve, type Server } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { gunzipSync } from "node:zlib";
import pg from "pg";
import type { Event } from "../src/lib/build.ts";
import { makeApp } from "../src/server/app.ts";
import { readConfig } from "../src/server/config.ts";
import { Store } from "../src/server/db.ts";
import { Live } from "../src/server/live.ts";
import { feedAddress, readOnce, Readers } from "../src/server/feed.ts";
import { Feed, play, seed } from "../src/server/pretend.ts";
import { MADE, stream } from "../src/server/sample.ts";

/** Needs a PostgreSQL where it may create and drop databases: FCON_TEST_DATABASE. */
const admin = process.env.FCON_TEST_DATABASE, skip = admin ? false : "FCON_TEST_DATABASE isn't set";
const name = `fcon_test_${process.pid}`;
let db: Store, live: Live, server: Server, base = "", port = 0, url = "";
interface Game { feed: Feed; key: string; realm: string; http: Server }
let alpha: Game, beta: Game;
const start = async () => { db = new Store(url); live = new Live(db); server = makeApp(readConfig({ FCON_PORT: String(port), FCON_BASE_URL: base, FCON_DATABASE: url }), db, live).listen(port, "127.0.0.1"); await new Promise((r) => server.once("listening", r)); };
const stop = async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); await db.close(); };
before(async () => {
  if (!admin) return;
  const a = new pg.Client(admin); await a.connect(); await a.query(`CREATE DATABASE ${name}`); await a.end();
  const u = new URL(admin); u.pathname = "/" + name; url = u.href;
  const probe = createServer().listen(0, "127.0.0.1"); await new Promise((r) => probe.once("listening", r));
  port = (probe.address() as AddressInfo).port; await new Promise((r) => probe.close(r)); base = `http://127.0.0.1:${port}`;
  await start(); const folder = new URL("../../migrations/", import.meta.url); await Promise.all([db.migrate(folder), db.migrate(folder)]);
  alpha = await game("Alpha"); beta = await game("Beta");
});
const addressOf = (h: Server) => `http://127.0.0.1:${(h.address() as AddressInfo).port}/`;
/** A game server with a feed, known to FCON. */
async function game(realm: string, sample = false): Promise<Game> {
  const g = { realm, key: await db.addServer(realm, "Test", { sample }) } as Game; g.feed = new Feed({ realm, key: g.key });
  g.http = serve((q, a) => void g.feed.answer(q, a)).listen(0, "127.0.0.1"); await new Promise((r) => g.http.once("listening", r));
  assert.equal(await db.addServer(realm, "Test", { sample, feed: addressOf(g.http) }), g.key, "another address, the same key"); return g;
}
const source = async (g: Game) => (await db.sources()).find((s) => s.realm === g.realm)!;
/** FCON reads what's new, until there's nothing left. */
const read = async (g = alpha) => { while (await readOnce(db, live, await source(g), undefined, 0)); };
after(async () => { if (!admin) return; for (const g of [alpha, beta]) { g.http.closeAllConnections(); g.http.close(); } await stop(); const a = new pg.Client(admin); await a.connect(); await a.query(`DROP DATABASE ${name}`); await a.end(); });

/** A restart closes the connections that were kept open, so one more try is fair. */
const reach = (u: string | URL, o?: RequestInit) => fetch(u, o).catch(() => fetch(u, o));
const get = (p: string) => reach(new URL(p, base)), text = async (p: string) => { const r = await get(p); assert.equal(r.status, 200, p); return r.text(); }, json = async (p: string): Promise<any> => JSON.parse(await text(p));
const ask = (method: string, p: string, g: Game | string = alpha) => reach(`${base}/server/v1/${p}`, { method, headers: { authorization: `Bearer ${typeof g === "string" ? g : g.key}` } });
/** One batch through the feed. The answer is the run's row, as FCON has it now. */
const batch = async (run: string, n: number, events: Event[], g = alpha) => { g.feed.add({ run, n, events }); await read(g); return (await db.byKey((await source(g)).id, run))!; };
const events = (text: string): Event[] => text.trim().split("\n").map((l) => JSON.parse(l));
/** What FCON says in its log while `work` goes on. */
const said = async (work: () => Promise<unknown>) => { const was = console.error, l: string[] = []; console.error = (...a) => void l.push(a.join(" ")); try { await work(); } finally { console.error = was; } return l.join("\n"); };
const parts = (l: Event[], n: number) => Array.from({ length: n }, (_, i) => l.slice(Math.floor((i * l.length) / n), Math.floor(((i + 1) * l.length) / n)));
const old = (i: number, days = 5) => stream(MADE[i], Date.now() - days * 86_400_000), hide = (e: Event[]) => e.filter((x) => x.e !== "public");

test("keys, and what a game server's site may ask", { skip }, async () => {
  for (const k of ["", "fcon_wrong-wrong-wrong-wrong", alpha.key.slice(0, -1)]) assert.equal((await ask("PUT", "players/sample-somebody", k)).status, 401);
  assert.equal((await ask("PUT", "players/short")).status, 400); assert.equal((await ask("GET", "runs/nope")).status, 400); assert.equal((await ask("GET", `runs/${randomUUID()}`)).status, 404); assert.equal((await ask("GET", "nothing")).status, 404);
  for (const bad of ["http://example.org/", "ftp://localhost/", "https://key@example.org/", "https://example.org/?a=1", "example.org"]) assert.throws(() => feedAddress(bad), bad);
  assert.equal(new URL("feed", feedAddress("https://example.org/fcon")).href, "https://example.org/fcon/feed");
  const wrong = { ...(await source(alpha)), key: "fcon_wrong-wrong-wrong-wrong" }; await assert.rejects(readOnce(db, live, wrong, undefined, 0), /doesn't know our key/);
  assert.equal(await db.addServer("Gamma", "Test", { feed: "https://a.example/" }), await db.addServer("Gamma", "Test", { feed: "https://a.example/" })); await db.setPlace((await db.sources()).find((s) => s.realm === "Gamma")!.id, 9);
  const k = await db.addServer("Gamma", "Test", { feed: "https://a.example/", key: "fcon_another-key-another-key" }); assert.equal(k, "fcon_another-key-another-key"); assert.equal((await db.sources()).find((s) => s.realm === "Gamma")!.place, "9");
  await db.addServer("Gamma", "Test", { feed: "https://b.example/" }); assert.equal((await db.sources()).find((s) => s.realm === "Gamma")!.place, "0"); await db.pool.query("DELETE FROM servers WHERE realm = 'Gamma'");
});

test("what isn't a run", { skip }, async () => {
  const id = randomUUID(), count = async () => (await db.pool.query("SELECT count(*)::int AS n FROM runs")).rows[0].n;
  for (const x of [{ run: "nope", n: 0, events: [] }, { run: id, n: 0, events: [] }, { run: id, n: 0, events: [{}] }, { run: id, n: 1, events: old(0) }, { run: id, n: -1, events: old(0) }, { run: id, public: true }, { run: id, n: 0, events: "x" }, { x_new: 1 }, { player: "never-heard-of", name: "B" }]) alpha.feed.add(x as any);
  assert.match(await said(() => read()), new RegExp(`Alpha: Run ${id}, batch 0: Event 1: `)); assert.equal(await count(), 0);
  assert.match(await said(() => batch(id, 0, [...old(0), { t: 9e6, e: "x_much", x: " ".repeat(1_100_000) }])), /too large/); assert.equal(await count(), 0);
  const late = hide(stream(MADE[0], Date.now() + 3_600_000)); assert.match(await said(() => batch(id, 0, late)), /in the future/); assert.equal(await count(), 0);
  const run = await batch(randomUUID(), 0, events(readFileSync(new URL("../../protocol/example.ndjson", import.meta.url), "utf8"))); assert.equal(run.state, "over", "the published example works as it is");
});

test("a run comes in, survives a restart, and ends", { skip }, async () => {
  const id = randomUUID(), p = parts(hide(old(0)), 9), row = await batch(id, 0, p[0]), page = `/r/${row.address}`, api = `/api/v1/runs/${row.address}`;
  assert.equal(row.next, 1); assert.deepEqual(await (await ask("GET", `runs/${id.toUpperCase()}`)).json(), { page: base + page, api: base + api }); assert.equal((await ask("GET", `runs/${id}`, beta)).status, 404);
  assert.deepEqual(await batch(id, 0, p[0]), row, "twice is once");
  assert.equal(await batch(id, 1, p[1], beta), undefined, "another server's run has its own numbers");
  for (const i of [1, 2, 3]) await batch(id, i, p[i]);
  assert.match(await text(page), /data-live/); const before = await json(api); assert.equal(before.live, true);
  await stop(); await start();
  assert.deepEqual(await json(api), before, "put together again from what was kept");
  // Back to the beginning, as if FCON's database came from a backup: nothing is counted twice.
  await db.setPlace((await source(alpha)).id, 0); await said(() => read()); assert.deepEqual(await json(api), before);
  assert.equal((await batch(id, 2, p[2])).next, 4);
  for (const i of [4, 5, 6, 7, 8]) assert.equal((await batch(id, i, p[i])).next, i + 1);
  const done = await json(api); assert.equal(done.live, false); assert.equal(done.finished, true); assert.equal(done.attempts.length, 5); assert.ok(done.attempts[0].detail.did.length > 5);
  assert.equal((await batch(id, 9, [{ t: 9e6, e: "beat" }])).next, 9); assert.deepEqual(await json(api), done);
  assert.deepEqual(Object.keys(done).sort(), ["api", "attempts", "deaths", "difficulty", "finished", "health", "length", "live", "page", "place", "players", "project", "public", "realm", "sends", "started", "version"], "nothing of ours gets out");
  // Private: nowhere but at its address, and the page doesn't lead to its players.
  const html = await text(page); assert.match(html, /This run is private/); assert.match(html, /Huck Ironside/); assert.doesNotMatch(html, /\/p\/|\/g\/|sample-huck/); assert.doesNotMatch(JSON.stringify(done), /\/players\/|\/guilds\/|sample-|"who"/);
  const { address } = row; assert.ok(!(await text("/")).includes(address)); assert.ok(!(await text("/api/v1/runs")).includes(address));
  beta.feed.add({ run: id, public: true }); await read(beta); assert.ok(!(await text("/")).includes(address), "not somebody else's to say");
  alpha.feed.add({ run: id, public: true }); await read(); assert.ok((await text("/")).includes(address));
  alpha.feed.add({ run: id, public: false }); await read(); assert.ok(!(await text("/")).includes(address));
});

test("a broken batch, a missing one, or silence ends the run at its last good moment", { skip }, async () => {
  const p = parts(hide(old(1)), 6), id = randomUUID(), row = await batch(id, 0, p[0]), api = `/api/v1/runs/${row.address}`; await batch(id, 1, p[1]);
  const good = await json(api); assert.match(await said(() => batch(id, 2, [p[2][0], { t: 1, e: "beat" }])), /batch 2: Event 2: The clock runs backward/);
  const cut = await json(api); assert.equal(cut.live, false); assert.equal(cut.missing, true); assert.equal(cut.length, good.length); await batch(id, 2, p[2]); assert.deepEqual(await json(api), cut);
  const hole = randomUUID(), h = await batch(hole, 0, p[0]); assert.match(await said(() => batch(hole, 2, p[2])), /Batch 1 is missing/); assert.equal((await json(`/api/v1/runs/${h.address}`)).missing, true);
  const quiet = randomUUID(), q = await batch(quiet, 0, p[0]), going = async () => (await json(`/api/v1/runs/${q.address}`)).live, silent = (minutes: number) => db.pool.query("UPDATE runs SET last_at = now() - make_interval(mins => $2) WHERE key = $1", [quiet, minutes]);
  await live.sweep(); assert.equal(await going(), true);
  // A server we can't reach may well go on with its run, so that one gets an hour.
  await silent(6); live = new Live(db); await live.sweep(); assert.equal((await db.at(q.address))!.state, "live"); await silent(61); await live.sweep(); assert.equal((await db.at(q.address))!.state, "cut");
  const two = randomUUID(), w = await batch(two, 0, p[0]); await db.pool.query("UPDATE runs SET last_at = now() - interval '6 minutes' WHERE key = $1", [two]); await live.sweep(); assert.equal((await db.at(w.address))!.state, "cut");
  await stop(); await start(); assert.match(await text(`/r/${q.address}`), /Cut off/);
});

test("reading all the time: at once, and again after trouble", { skip }, async (t) => {
  const id = randomUUID(), p = parts(hide(old(2)), 3), readers = new Readers(db, live), at = async () => (await db.byKey((await source(alpha)).id, id))?.next;
  const soon = async (n: number, within: number) => { const from = Date.now(); while ((await at()) !== n) { assert.ok(Date.now() - from < within, `batch ${n} within ${within} ms`); await new Promise((r) => setTimeout(r, 20)); } };
  t.after(() => readers.stop()); await readers.look(); await new Promise((r) => setTimeout(r, 300)); alpha.feed.add({ run: id, n: 0, events: p[0] }); await soon(1, 1000);
  const { port } = alpha.http.address() as AddressInfo, log = await said(async () => {
    alpha.http.closeAllConnections(); await new Promise((r) => alpha.http.close(r)); alpha.feed.add({ run: id, n: 1, events: p[1] }); await new Promise((r) => setTimeout(r, 1500));
    alpha.http = serve((q, a) => void alpha.feed.answer(q, a)).listen(port, "127.0.0.1"); await soon(2, 5000); alpha.feed.add({ run: id, n: 2, events: p[2] }); await soon(3, 1000);
  });
  assert.equal(log.split("can't read the feed").length, 2, "said once"); assert.match(log, /Alpha: The feed is back/);
});

test("answers that aren't a feed", { skip }, async () => {
  let answer: (res: import("node:http").ServerResponse) => void = () => {};
  const h = serve((_, res) => answer(res)).listen(0, "127.0.0.1"); await new Promise((r) => h.once("listening", r)); await db.addServer("Odd", "Test", { feed: addressOf(h) });
  const odd = () => source({ realm: "Odd" } as Game), once = async () => readOnce(db, live, await odd(), undefined, 0);
  answer = (r) => r.end("<html>"); await said(() => assert.rejects(once(), /Nothing in its answer/)); answer = (r) => r.end('{"seq":5,"x":1}\n{"seq":5,"x":1}\n'); await assert.rejects(once(), /don't go up/); assert.equal((await odd()).place, "5", "what was good is behind us");
  answer = (r) => { r.write('{"seq":6,"x":1}\n'); setTimeout(() => r.destroy(), 50); }; await assert.rejects(once()); assert.equal((await odd()).place, "5", "nothing from half an answer");
  answer = (r) => r.end('{"seq":7,"x":1}\nnot json\n{"seq":8}\n'); await said(once); assert.equal((await odd()).place, "8"); answer = (r) => r.end(" ".repeat(5_000_000)); await assert.rejects(once(), /too large/);
  answer = (r) => r.writeHead(302, { location: "https://example.org/" }).end(); await assert.rejects(once()); answer = (r) => r.writeHead(503, { "retry-after": "7" }).end(); await assert.rejects(once(), (e: any) => e.after === 7);
  h.closeAllConnections(); h.close(); await db.pool.query("DELETE FROM servers WHERE realm = 'Odd'");
});

test("watching a run", { skip }, async () => {
  const id = randomUUID(), p = parts(hide(old(2)), 5), row = await batch(id, 0, p[0]), at = `${base}/api/v1/runs/${row.address}/live`, res = await fetch(at), reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  assert.match(res.headers.get("content-type")!, /event-stream/);
  let got = ""; const until = async (s: string) => { while (!got.includes(s)) { const r = await reader.read(); if (r.done) break; got += r.value; } assert.ok(got.includes(s), s); };
  await until("event: run"); for (let i = 1; i < 5; i++) await batch(id, i, p[i]); await until("event: over");
  assert.ok(got.split("event: more").length > 2); assert.doesNotMatch(got, /sample-huck|"detail"/); assert.match(await (await fetch(at)).text(), /^event: over/);
});

test("players and guilds have their own pages", { skip }, async () => {
  const player = await (await ask("PUT", "players/sample-huck-ironside")).json() as any, guild = await (await ask("PUT", "guilds/sample-paper-tigers")).json() as any;
  assert.deepEqual(await (await ask("PUT", "players/sample-huck-ironside")).json(), player, "always the same address");
  const elsewhere = await (await ask("PUT", "players/sample-huck-ironside", beta)).json() as any; assert.notEqual(elsewhere.page, player.page); assert.match(await text(new URL(elsewhere.page).pathname), /No runs yet/);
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

const everything = async () => (await db.pool.query("SELECT r.run::text AS run, (SELECT array_agg(body) FROM batches WHERE run_id = r.id) AS bodies FROM runs r JOIN servers s ON s.id = r.server_id WHERE s.realm = 'Alpha'")).rows.map((r) => (r.run ?? "") + (r.bodies ?? []).map((b: Buffer) => gunzipSync(b).toString()).join("\n")).join("\n");
test("a player gets another name, everywhere, and stays the same player", { skip }, async () => {
  const id = randomUUID(), p = parts(hide(old(0)), 4), row = await batch(id, 0, p[0]), api = `/api/v1/runs/${row.address}`, page = await (await ask("PUT", "players/sample-huck-ironside")).json() as any, them = async () => json(new URL(page.api).pathname);
  await batch(id, 1, p[1]); const runs = (await them()).runs.length; assert.match(await everything(), /Huck Ironside/);
  beta.feed.add({ player: "sample-huck-ironside", name: "X" }); await read(beta); assert.equal((await them()).name, "Huck Ironside", "another server's player is somebody else");
  for (const x of [{ player: "sample-huck-ironside" }, { player: "sample-huck-ironside", name: "" }, { player: "sample-huck-ironside", name: "A\nB" }, { player: "sample-huck-ironside", name: "x".repeat(61) }, { player: "sample-huck-ironside", name: null, guild: null }]) { alpha.feed.add(x as any); assert.match(await said(() => read()), /new name/); }
  assert.equal((await them()).name, "Huck Ironside");
  alpha.feed.add({ player: "sample-huck-ironside", name: "Huck Hawk" }); await read(); assert.doesNotMatch(await everything(), /Huck Ironside/); assert.deepEqual([(await json(api)).players[0].name, (await json(api)).players[0].guild], ["Huck Hawk", "Paper Tigers"]); assert.equal((await them()).name, "Huck Hawk");
  alpha.feed.add({ player: "sample-huck-ironside", name: "Anonymous 482137", guild: null }); await read(); assert.doesNotMatch(await everything(), /Huck/);
  const now = await json(api); assert.deepEqual([now.players[0].name, now.players[0].guild, now.players[1].name, now.players[1].guild], ["Anonymous 482137", undefined, "Marla Finch", "Paper Tigers"]);
  assert.equal((await them()).name, "Anonymous 482137"); assert.equal((await them()).runs.length, runs, "the same page with the same runs"); assert.deepEqual(await (await ask("PUT", "players/sample-huck-ironside")).json(), page);
  await stop(); await start(); assert.deepEqual((await json(api)).players, now.players, "also after a restart"); assert.equal((await batch(id, 2, p[2])).next, 3);
});

test("a run leaves its guild's page when no more than half the group is from there", { skip }, async () => {
  const id = randomUUID(), all = hide(old(0)), row = await batch(id, 0, all), guild = await (await ask("PUT", "guilds/sample-paper-tigers")).json() as any;
  const there = async () => (await text(new URL(guild.page).pathname)).includes(row.address), of = async () => (await db.pool.query("SELECT count(*)::int AS all, count(*) FILTER (WHERE p.guild = 'sample-paper-tigers')::int AS n FROM run_people p JOIN runs r ON r.id = p.run_id WHERE r.key = $1", [id])).rows[0];
  const whos = all.filter((e: any) => e.e === "player" && e.guild).map((e: any) => e.who); let left = await of(); assert.ok(left.n * 2 > left.all && await there());
  for (const [i, who] of whos.entries()) { alpha.feed.add({ player: who, name: `Anonymous 10000${i}`, guild: null }); await read(); left = await of(); assert.equal(left.n, whos.length - i - 1); assert.equal(await there(), left.n * 2 > left.all); }
  assert.equal(await there(), false);
});

test("the front page: live, an older public run, or a sample that says so", { skip }, async () => {
  let now = await json("/api/v1/now"); assert.equal(now.kind, "sample"); assert.match(await text("/"), /made up/);
  // A private one is never played, and neither is one from today.
  const quick = (i: number, days: number) => hide(old(i, days)).filter((e) => e.e !== "hit" && e.e !== "heal" && e.e !== "miss");
  const mine = randomUUID(), open = randomUUID(), today = randomUUID(); await batch(mine, 0, quick(1, 9), beta); await batch(today, 0, quick(2, 0), beta); beta.feed.add({ run: today, public: true }); await read(beta);
  live = new Live(db); assert.equal((await live.now()).kind, "sample"); const row = await batch(open, 0, quick(0, 8), beta); beta.feed.add({ run: open, public: true }); await read(beta);
  live = new Live(db); await stop(); await start();
  now = await json("/api/v1/now"); assert.equal(now.kind, "replay"); assert.equal(now.when, "a week ago"); assert.equal(now.run.length, MADE[0].length); assert.equal(now.page, `${base}/r/${row.address}`);
  const html = await text("/"); assert.match(html, /Replay/); assert.match(html, /a week ago/); assert.match(html, new RegExp(`class="cover" href="/r/${row.address}"`)); assert.doesNotMatch(html, /data-live/);
  assert.equal(now.run.players[0].name, "Huck Ironside", "as it came"); for (const t of [html, JSON.stringify(now)]) assert.doesNotMatch(t, /sample-/);
  beta.feed.add({ run: open, public: false }); await read(beta); assert.equal((await json("/api/v1/now")).kind, "sample", "taken back, and gone at once");
  const id = randomUUID(), p = parts(old(0), 3), going = await batch(id, 0, p[0]); now = await json("/api/v1/now"); assert.equal(now.kind, "live"); assert.equal(now.page, `${base}/r/${going.address}`); assert.match(await text("/"), /data-live/);
});

test("the pretend server, and pages that say it's made up", { skip }, async () => {
  const g = await game("Sample", true); await seed(g.feed);
  const id = await play(g.feed, MADE[3], Infinity); await read(g); const page = await text(new URL((await (await ask("GET", `runs/${id}`, g)).json() as any).page).pathname); g.http.closeAllConnections(); g.http.close(); assert.match(page, /made up/); assert.match(page, /Not finished/); assert.match(page, /Name hidden/);
  for (const x of (await json("/api/v1/runs")).runs) for (const p of [x.page, x.api, ...(x.live ? [] : [x.page + "/compare", x.api + "/compare"]), x.page + "?attempt=2", x.page + "?attempt=999", x.page + "?attempt=x"]) assert.doesNotMatch(await text(new URL(p).pathname + new URL(p).search), /undefined|NaN|\[object/, p);
  await db.tidy();
});

test("other sites can read, nobody can write, and addresses don't get out", { skip }, async () => {
  const a = await get("/api/v1/runs"); assert.equal(a.headers.get("access-control-allow-origin"), "*"); assert.equal(a.headers.get("cross-origin-resource-policy"), "cross-origin");
  const h = await get("/"); assert.equal(h.headers.get("referrer-policy"), "no-referrer"); assert.match(h.headers.get("x-robots-tag")!, /noindex/); assert.equal(h.headers.get("access-control-allow-origin"), null); assert.match(h.headers.get("content-security-policy")!, /default-src 'none'/);
  for (const m of ["POST", "PUT", "DELETE"]) for (const p of ["/", "/api/v1/runs"]) assert.equal((await fetch(base + p, { method: m })).status, 405);
  for (const p of ["/r/nope", "/r/" + "a".repeat(22), "/p/" + "a".repeat(22), "/g/x", "/api/v1/runs/" + "a".repeat(22), "/r/" + "a".repeat(22) + "/compare", "/api/v1/runs/" + "a".repeat(22) + "/live", "/mine", "/sign-in"]) assert.equal((await get(p)).status, 404, p);
  assert.equal((await get("/r/%00")).status, 400); assert.equal((await get("/r/%E0%A4%A")).status, 400); assert.match(await text("/protocol/README.md"), /FCON feed/); assert.equal(await text("/healthz"), "ok\n"); assert.match(await text("/how"), /no accounts/);
});
