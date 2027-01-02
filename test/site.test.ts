import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer as serve, type Server } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import pg from "pg";
import type { Event } from "../src/lib/build.ts";
import { makeApp } from "../src/server/app.ts";
import { addressOf as guideFor, ADDRESSES, FIELDS, LISTS } from "../src/server/guide.ts";
import { readConfig } from "../src/server/config.ts";
import { Store } from "../src/server/db.ts";
import { AFTER } from "../src/lib/fight.ts";
import { reel } from "../src/lib/play.ts";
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
const start = async () => { db = new Store(url); live = new Live(db); server = makeApp(readConfig({ FCON_PORT: String(port), FCON_BASE_URL: base, FCON_DATABASE: url, FCON_PROXIES: "1" }), db, live).listen(port, "127.0.0.1"); await new Promise((r) => server.once("listening", r)); };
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
/** Each test is a visitor of its own, so that all of them together don't run into the limit for one. */
let visitor = 0;
beforeEach(() => { visitor++; });
const reach = (u: string | URL, o: RequestInit = {}) => { const x = { ...o, headers: { ...o.headers, "x-forwarded-for": `10.0.0.${visitor}` } }; return fetch(u, x).catch(() => fetch(u, x)); };
const get = (p: string) => reach(new URL(p, base)), text = async (p: string) => { const r = await get(p); assert.equal(r.status, 200, p); return r.text(); }, json = async (p: string): Promise<any> => JSON.parse(await text(p));
/** A run as FCON has it inside, the way its own pages use it. */
const inner = async (address: string) => (await live.full((await db.at(address))!)).run;
/** Where a game server's own site links to: made from the id in its feed. */
const at = (kind: "player" | "guild" | "run", id: string) => ({ page: `${base}/${kind}/${id}`, api: `${base}/api/v1/${kind}s/${id}` });
/** One batch through the feed. The answer is the run's row, as FCON has it now. */
const batch = async (run: string, n: number, events: Event[], g = alpha) => { g.feed.add({ run, n, events }); await read(g); return (await db.byKey((await source(g)).id, run))!; };
const events = (text: string): Event[] => text.trim().split("\n").map((l) => JSON.parse(l));
/** What FCON says in its log while `work` goes on. */
const said = async (work: () => Promise<unknown>) => { const was = console.error, l: string[] = []; console.error = (...a) => void l.push(a.join(" ")); try { await work(); } finally { console.error = was; } return l.join("\n"); };
const parts = (l: Event[], n: number) => Array.from({ length: n }, (_, i) => l.slice(Math.floor((i * l.length) / n), Math.floor(((i + 1) * l.length) / n)));
const old = (i: number, days = 5) => stream(MADE[i], Date.now() - days * 86_400_000), hide = (e: Event[]) => e.filter((x) => x.e !== "public");

test("game servers and their feeds", { skip }, async () => {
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
  // Keep the protocol example out of later public listings.
  assert.ok(await db.setPublic(run.server_id, run.key, false));
});

test("a run comes in, survives a restart, and ends", { skip }, async () => {
  const id = randomUUID(), p = parts(hide(old(0)), 9), row = await batch(id, 0, p[0]), page = `/run/${id}`, api = `/api/v1/runs/${id}`;
  assert.equal(row.next, 1); assert.equal(row.address, id); assert.equal((await json(api)).page, base + page);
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
  const done = await json(api); assert.equal(done.live, false); assert.equal(done.finished, true); assert.equal(done.attempts.length, 5); assert.ok(done.abilities.filter((u: any) => u.attempt === 1).length > 5);
  assert.equal((await batch(id, 9, [{ t: 9e6, e: "beat" }])).next, 9); assert.deepEqual(await json(api), done);
  assert.deepEqual(Object.keys(done).sort(), ["abilities", "api", "armor_broken", "attempt_players", "attempts", "boss_health", "buffs", "buffs_given", "deaths", "difficulty", "dispels", "finished", "guide", "health", "hits_taken", "interrupts", "length_seconds", "live", "loot", "moment_players", "moments", "page", "place", "players", "project", "public", "realm", "recorded", "started", "summary", "targets", "version"], "nothing of ours gets out");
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
  const cut = await json(api); assert.equal(cut.live, false); assert.equal(cut.missing, true); assert.equal(cut.length_seconds, good.length_seconds); await batch(id, 2, p[2]); assert.deepEqual(await json(api), cut);
  const hole = randomUUID(), h = await batch(hole, 0, p[0]); assert.match(await said(() => batch(hole, 2, p[2])), /Batch 1 is missing/); assert.equal((await json(`/api/v1/runs/${h.address}`)).missing, true);
  const quiet = randomUUID(), q = await batch(quiet, 0, p[0]), going = async () => (await json(`/api/v1/runs/${q.address}`)).live, silent = (minutes: number) => db.pool.query("UPDATE runs SET last_at = now() - make_interval(mins => $2) WHERE key = $1", [quiet, minutes]);
  await live.sweep(); assert.equal(await going(), true);
  // A server we can't reach may well go on with its run, so that one gets an hour.
  await silent(6); live = new Live(db); await live.sweep(); assert.equal((await db.at(q.address))!.state, "live"); await silent(61); await live.sweep(); assert.equal((await db.at(q.address))!.state, "cut");
  const two = randomUUID(), w = await batch(two, 0, p[0]); await db.pool.query("UPDATE runs SET last_at = now() - interval '6 minutes' WHERE key = $1", [two]); await live.sweep(); assert.equal((await db.at(w.address))!.state, "cut");
  await stop(); await start(); assert.match(await text(`/run/${q.address}`), /Cut off/);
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
  const final = got.split("event: more\ndata: ").at(-1)!;
  assert.equal(JSON.parse(final.split("\n")[0]).length, MADE[2].length);
  assert.ok(got.split("event: more").length > 2); assert.doesNotMatch(got, /sample-huck|"detail"/); assert.match(await (await fetch(at)).text(), /^event: over/);
});

test("a fight blow by blow: as it happens, and later", { skip }, async () => {
  const id = randomUUID(), l = hide(old(0)), cut = (i: number) => l.findIndex((e) => e.e === "over" && e.fight === i) + 1, mid = l.findIndex((e) => e.e === "pull" && e.fight === 2) + 400, p = [l.slice(0, mid), l.slice(mid, cut(2)), l.slice(cut(2))], api = `/page/runs/${id}/fights`;
  await batch(id, 0, p[0]); assert.equal((await get(`${api}/2`)).status, 404, "still going on"); const first = await json(`${api}/1`); assert.equal(first.attempt, 0); assert.deepEqual(first.cast, [0, 1, 2, 3, 4]);
  await stop(); await start();
  const res = await reach(`${base}/api/v1/runs/${id}/live`), reader = res.body!.pipeThrough(new TextDecoderStream()).getReader(); let got = "";
  const until = async (s: string) => { while (!got.includes(s)) { const r = await reader.read(); if (r.done) break; got += r.value; } }; await until("event: beats"); await batch(id, 1, p[1]); await batch(id, 2, p[2]); await until("event: over");
  const told = got.split("event: beats\ndata: ").slice(1).map((x) => JSON.parse(x.split("\n")[0])); assert.equal(told[0].whole, true); assert.equal(told[0].attempt, 1);
  const later = await json(`${api}/2`); assert.deepEqual(told.slice(0, 2).flatMap((x) => x.beats), later.beats, "the same, also for somebody who came after a restart"); assert.deepEqual(await json(`${api}/2`), later);
  const plain = await reach(`${base}${api}/2`, { headers: { "accept-encoding": "identity" } }); assert.equal(plain.headers.get("content-encoding"), null); assert.deepEqual(await plain.json(), later);
  for (const x of ["0", "9", "x", "-1", "1.5"]) assert.equal((await get(`${api}/${x}`)).status, 404, x); assert.doesNotMatch(JSON.stringify(later), /sample-/);
  const page = await text(`/run/${id}?attempt=2`); assert.match(page, /data-watch="\/page\/runs\/[\w-]+\/fights\/2"/); assert.match(page, /aria-label="Healer"/);
  await db.pool.query("DELETE FROM batches b USING runs r WHERE r.id = b.run_id AND r.key = $1", [id]); await stop(); await start(); assert.equal((await get(`${api}/2`)).status, 404, "the recording is gone");
});

test("players and guilds have their own pages", { skip }, async () => {
  const player = at("player", "sample-huck-ironside"), guild = at("guild", "sample-paper-tigers");
  // The first server has the address. Another one with the same id takes nothing over.
  const elsewhere = await db.person((await source(beta)).id, "sample-huck-ironside"); assert.match(elsewhere.address, /^[0-9a-f]{32}$/); assert.deepEqual(await db.person((await source(beta)).id, "sample-huck-ironside"), elsewhere, "always the same address"); assert.match(await text(`/player/${elsewhere.address}`), /No runs yet/);
  const nobody = await get("/player/" + randomUUID()); assert.equal(nobody.status, 404); assert.match(await nobody.text(), /fills in with the first run/);
  const p = await json(new URL(player.api).pathname), g = await json(new URL(guild.api).pathname);
  assert.equal(p.name, "Huck Ironside"); assert.ok(p.runs.length >= 3); assert.ok(p.deaths > 0); assert.equal(g.name, "Paper Tigers"); assert.equal(g.roster.length, 5);
  assert.match(await text(new URL(player.page).pathname), /Compare the last two/); assert.match(await text(new URL(guild.page).pathname), /Marla Finch/); assert.doesNotMatch(await text(new URL(guild.page).pathname), new RegExp(new URL(player.page).pathname));
  // Exactly half isn't more than half.
  const half = hide(old(0)).map((e) => (e.e === "player" && Number(e.id.slice(1)) > 2 ? { t: 0, e: "player", id: e.id, class: e.class } : e)); await batch(randomUUID(), 0, half);
  assert.equal((await json(new URL(guild.api).pathname)).runs.length, g.runs.length); assert.equal((await json(new URL(player.api).pathname)).runs.length, p.runs.length + 1);
  // Two of that player's private runs can stand side by side for someone who knows both addresses.
  const done = p.runs.filter((r: any) => r.finished); const [a, b] = done.map((r: any) => new URL(r.page).pathname);
  assert.match(await text(`${a}/compare?with=${b.slice(5)}`), /Side by side/); assert.match(await text(`${a}/compare`), /no other public run/);
});

const quick = (i: number, days = 5) => hide(old(i, days)).filter((e) => !["hit", "heal", "miss"].includes(e.e));
test("privacy changes keep the original names, batches and guild membership after restart", { skip }, async () => {
  const named = quick(0), anon = named.map((e) => {
    if (e.e !== "player") return e;
    const { guild, ...rest } = e;
    return { ...rest, name: "Anonymous " + e.id };
  });
  const raw = async (id: string) => db.batches(id);
  const first = await batch(randomUUID(), 0, named), before = await raw(first.id);
  const second = await batch(randomUUID(), 0, anon), hidden = await raw(second.id);
  alpha.feed.add({ player: "sample-huck-ironside", name: "Huck Hawk" } as any);
  await read();
  const third = await batch(randomUUID(), 0, named);
  await stop(); await start();
  assert.deepEqual(await raw(first.id), before);
  assert.deepEqual(await raw(second.id), hidden);
  const guild = (await db.ofGuild("sample-paper-tigers"))!.runs.map((r) => r.id);
  for (const row of [first, second, third]) {
    const player = (await json(`/api/v1/runs/${row.address}`)).players[0];
    assert.deepEqual([player.name, player.guild], row === second ? ["Anonymous p1", undefined] : ["Huck Ironside", "Paper Tigers"]);
    assert.equal(guild.includes(row.id), row !== second);
  }
});

const renamedCopy = (days: number) => quick(0, days).map((e) => {
  if (e.e === "run") return { ...e, replay: true };
  if (e.e === "player" || e.e === "guild") return { ...e, name: "Baker " + e.id, who: randomUUID() };
  return e;
});
test("the front page only replays recent public copies, from the first pull", { skip }, async () => {
  await batch(randomUUID(), 0, renamedCopy(3), beta);
  for (const stream of [quick(0), renamedCopy(0), renamedCopy(20)]) {
    const run = randomUUID(); await batch(run, 0, stream, beta); beta.feed.add({ run, public: true }); await read(beta);
  }
  assert.equal((await json("/api/v1/now")).kind, "sample"); const made = await json("/page/now"), film = await json(`/page/now/fights/1?playing=${made.playing}`); assert.ok(film.beats.length > 100); assert.equal((await get("/page/now/fights/1?playing=1")).status, 404); assert.match(await text("/"), /Sample.*made-up run/);
  const run = randomUUID(), row = await batch(run, 0, renamedCopy(2), beta);
  beta.feed.add({ run, public: true }); await read(beta);
  const now = await json("/api/v1/now");
  assert.equal(now.kind, "replay"); assert.equal(now.when, "2 days ago");
  assert.ok(Math.abs(now.at_seconds - now.attempts[0].start_seconds) < 2);
  assert.equal(now.page, `${base}/run/${row.address}`); assert.equal(now.players[0].name, "Baker p1");
  const page = await text("/");
  assert.match(page, /Replay · 2 days ago/);
  assert.doesNotMatch(page, /Every player and number here is made up/);
  const selection = await json("/page/now");
  assert.deepEqual(selection, { kind: "replay", address: run, playing: (await live.now()).playing });
  assert.ok(page.includes(`data-playing="${selection.playing}"`));
  beta.feed.add({ run, public: false }); await read(beta);
  assert.equal((await json("/page/now")).kind, "sample");
  assert.equal((await json(`/api/v1/runs/${row.address}`)).public, false);
});

test("the front page rotates copies together, even when there is only one left", { skip }, async (t) => {
  const a = randomUUID(), b = randomUUID();
  for (const run of [a, b]) { await batch(run, 0, renamedCopy(3)); alpha.feed.add({ run, public: true }); await read(); }
  let clock = Date.now();
  t.mock.method(Date, "now", () => clock);
  const [first, together] = await Promise.all([live.now(), live.now()]);
  assert.equal(first.kind, "replay");
  assert.equal(first.playing, together.playing);
  assert.equal(first.address, together.address);
  const advance = () => { clock += (reel(first.run).length + 20) * 1000; };
  advance();
  const second = await live.now();
  assert.equal(second.address, first.address === a ? b : a);
  alpha.feed.add({ run: first.address!, public: false }); await read();
  advance();
  const repeat = await live.now();
  assert.equal(repeat.address, second.address);
  assert.notEqual(repeat.playing, second.playing);
  alpha.feed.add({ run: repeat.address!, public: false }); await read();
});

test("the front page keeps a fight to its outcome and drops an unlisted run", { skip }, async (t) => {
  const copy = randomUUID(), replay = renamedCopy(2);
  await batch(copy, 0, replay); alpha.feed.add({ run: copy, public: true }); await read();
  const clock = Date.now();
  let elapsed = 0;
  t.mock.method(Date, "now", () => clock + elapsed);
  const now = await live.now(), fight = now.run.attempts[0];
  assert.equal(now.kind, "replay");
  const first = randomUUID(), next = randomUUID(), events = quick(0, 0);
  const pull = events.findIndex((e) => e.e === "pull"), over = events.findIndex((e) => e.e === "over");
  await batch(first, 0, events.slice(0, pull + 1)); alpha.feed.add({ run: first, public: true }); await read();
  assert.equal((await live.now()).kind, "replay");
  const tape = reel(now.run); elapsed = (tape.wall(fight.start + fight.length + AFTER) - tape.wall(fight.start) + 1) * 1000;
  assert.equal((await live.now()).kind, "replay");
  // Its server went quiet for a while, so the fight isn't shown until it's back.
  await batch(first, 1, [{ t: events[pull].t, e: "beat" }]);
  await batch(next, 0, events.slice(0, pull)); alpha.feed.add({ run: next, public: true }); await read();
  assert.equal((await live.now()).address, first);
  await batch(next, 1, events.slice(pull, pull + 1));
  assert.equal((await live.now()).address, first);
  await batch(first, 2, events.slice(pull + 1, over + 1));
  // The outcome stays for a moment, then it's the other fight's turn.
  assert.equal((await live.now()).address, first); elapsed += AFTER * 1000;
  assert.deepEqual(await json("/page/now"), { kind: "live", address: next, playing: "" });
  assert.match(await text("/"), /data-live/);
  alpha.feed.add({ run: next, public: false }); await read();
  // The first group walks on. That's nothing to watch, so a copy plays until the next fight.
  const between = await live.now(); assert.equal(between.kind, "replay"); assert.equal(between.address, copy);
  for (const run of [first, copy]) alpha.feed.add({ run, public: false });
  await read(); assert.equal((await live.now()).kind, "sample");
});

const board = (o: Record<string, string> = {}) => "/api/v1/rankings/board?" + new URLSearchParams({ realm: "Beta", place: "Ranked Place", difficulty: "normal", players: "5", version: "9.9", ...o });
/** A public run in a place of its own. `faster` shortens it, `as` gives every player another id. */
const ranked = async (i: number, o: { as?: string; who?: boolean; public?: boolean; change?: (e: Event) => Event } = {}) => {
  const id = randomUUID(), l = hide(old(i)).map((e) => (e.e === "run" ? { ...e, place: { ...e.place, name: "Ranked Place" }, version: "9.9" } : e.e === "player" ? (o.who === false ? { t: 0, e: "player", id: e.id, class: e.class } : { ...e, who: e.who + (o.as ?? "") }) : e)).map((e) => o.change?.(e) ?? e);
  await batch(id, 0, l, beta); if (o.public !== false) { beta.feed.add({ run: id, public: true }); await read(beta); } return id;
};
test("rankings: public runs only, like with like, and everyone once with their best", { skip }, async () => {
  assert.equal((await get(board())).status, 404);
  const slow = await ranked(1); let b = await json(board());
  const KIND: Record<string, string> = { run: "fastest run", kill: "fastest kill" }, of = (kind: string, x = b) => x.groups.filter((g: any) => g.kind === KIND[kind]).map((g: any) => g.run.split("/").at(-1));
  assert.deepEqual(of("run"), [slow]); assert.equal(b.bosses, "Blade-Wind the Invoker; Aethros; Stormtalon"); assert.equal(b.boss, "Stormtalon"); assert.equal(b.best_players.filter((x: any) => x.does === "damage").length, 5);
  const fast = await ranked(0); b = await json(board()); assert.deepEqual(of("run"), [fast], "the same people once, with their best"); assert.equal(b.groups.find((g: any) => g.kind === "fastest run").seconds, MADE[0].length); assert.equal(b.groups[0].guild, "Paper Tigers");
  const other = await ranked(1, { as: "-b" }), nobody = await ranked(2, { who: false }); b = await json(board());
  assert.deepEqual(of("run"), [fast, nobody, other]); assert.deepEqual(b.groups.filter((g: any) => g.kind === "fastest run").map((g: any) => g.rank), [1, 2, 3]);
  // Nobody's id, and nothing that leads to a player's page.
  for (const x of [JSON.stringify(b), await text(board().slice(7)), await text("/rankings"), await text("/api/v1/rankings")]) assert.doesNotMatch(x, /sample-huck|person_id|\/player\/|undefined|NaN|\[object/);
  // The damage is the one from the run, for each second of the fight.
  const won = (await inner(fast)).attempts.at(-1)!, m = (await json(board({ class: "Spellslinger" }))).best_players.filter((x: any) => x.does === "damage"); assert.equal(won.won, true); assert.equal(m.length, 3); assert.ok(m.every((x: any, i: number) => x.class === "Spellslinger" && (!i || x.per_second <= m[i - 1].per_second)));
  assert.ok(Math.abs(m.find((x: any) => x.run.endsWith(fast) || x.run.endsWith(slow)).per_second - Math.max(won.damage[2] / won.length, (await inner(slow)).attempts.at(-1)!.damage[2] / MADE[1].fights.at(-1)!.for)) <= 0.005);
  // Left out: private, a copy, a crowd, something missing, not finished.
  const none = [await ranked(0, { as: "-c", public: false }), await ranked(0, { as: "-d", change: (e) => (e.e === "run" ? { ...e, replay: true } : e) }), await ranked(0, { as: "-e", change: (e) => (e.e === "run" ? { ...e, kind: "world_boss" } : e) }), await ranked(0, { as: "-f", change: (e) => (e.e === "health" && e.t === 2000 ? { t: 2000, e: "gap" } : e) })];
  const now = JSON.stringify(await json(board())); for (const id of none) assert.ok(!now.includes(id)); const part = await ranked(0, { as: "-g", change: (e) => (e.e === "end" ? { ...e, finished: false } : e) }); b = await json(board()); assert.ok(!of("run").includes(part)); assert.ok(of("kill").includes(part), "a won fight counts in a run that wasn't finished");
  // Private again: gone at once.
  beta.feed.add({ run: fast, public: false }); await read(beta); b = await json(board()); assert.ok(!JSON.stringify(b).includes(fast)); assert.ok(of("run").includes(slow), "then the same people's next best counts");
  for (const bad of [{ players: "x" }, { version: "1" }, { realm: "Alpha" }, { place: "x".repeat(300) }]) assert.equal((await get(board(bad as any))).status, 404); assert.equal((await get("/rankings/board?place=a&place=b")).status, 404); assert.equal((await json(board({ boss: "Nobody", class: "Bard" }))).boss, "Stormtalon");
});

test("a player's own bests, and how far ahead of the others", { skip }, async () => {
  const who = "sample-dex-calloway", mine = async () => json(`/api/v1/players/${(await db.person((await source(beta)).id, who)).address}`), on = (p: any) => p.standings.find((x: any) => x.version === "9.9" && x.boss === "Stormtalon" && x.does === "damage");
  let p = await mine(); const own = p.bosses.find((b: any) => b.boss === "Stormtalon" && b.place === "Ranked Place"); assert.equal(own.won, 2); assert.equal(own.tries, 4); assert.equal(own.fastest_seconds, 289); assert.ok(own.best_damage_per_second > own.usual_damage_per_second);
  assert.equal(on(p).ahead_of_percent, undefined, "too few others"); for (const as of ["-h", "-i", "-j"]) await ranked(0, { as, change: (e) => (e.e === "hit" && e.from === "p3" ? { ...e, n: Math.round(e.n / 10) } : e) });
  p = await mine(); assert.ok(on(p).others >= 5); assert.ok(on(p).ahead_of_percent >= 50); const page = await text(new URL(p.page).pathname); assert.match(page, /Your own bests/); assert.match(page, /ahead of \d+% of \d+ other Spellslingers/); assert.match(await text("/guild/sample-paper-tigers"), /Boss by boss/);
});

test("older runs are ranked and worked out again after an update", { skip }, async () => {
  const id = await ranked(0, { as: "-old" }), api = `/api/v1/runs/${id}`, want = await json(api), row = (await db.at(id))!, all = (q: string) => db.pool.query(q, [row.id]).then((r) => r.rows);
  const marks = "SELECT * FROM marks WHERE run_id = $1 ORDER BY kind, attempt, slot", was = await all(marks); assert.ok(was.length > 20);
  const forget = async () => { await all("DELETE FROM marks WHERE run_id = $1"); await all("UPDATE runs SET marked = 0, words = NULL, team = NULL WHERE id = $1"); await all("UPDATE batches SET t0 = NULL, t1 = NULL WHERE run_id = $1"); };
  await forget(); await all("UPDATE runs SET run = jsonb_set(run, '{attempts,0,detail}', '{\"did\":[],\"took\":[]}') WHERE id = $1"); await live.catchUp(); assert.deepEqual(await json(api), want); assert.deepEqual(await all(marks), was); assert.ok((await json(api + "/events?attempt=1")).events.length);
  // The recording is gone after a while. The results stay, and can still be ranked.
  await forget(); await all("DELETE FROM batches WHERE run_id = $1"); await live.catchUp(); assert.deepEqual(await json(api), want); assert.deepEqual(await all(marks), was); assert.equal((await json(api + "/events")).recording_kept, false); assert.match(await text(`/run/${id}/events`), /recording behind this run is gone/); assert.equal((await db.unmarked()).length, 0);
});

test("everything that happened: filtered, page by page, and before a death", { skip }, async () => {
  const id = randomUUID(), l = hide(old(0)), p = parts(l, 40); for (let i = 0; i < 39; i++) await batch(id, i, p[i]);
  const api = `/api/v1/runs/${id}/events`, all = async (q: string) => { const out: any[] = []; for (let u: string | undefined = `${api}?${q}`; u; ) { const x: any = await json(u); assert.ok(x.events.length <= 200); out.push(...x.events); u = x.next && new URL(x.next).pathname + new URL(x.next).search; } return out; };
  assert.ok((await json(api)).next, "while it's going on"); await batch(id, 39, p[39]);
  /** How often one came that was on already: those are only listed when somebody asks for buffs. */
  const renewed = (some: Event[]) => { const on = new Map<string, Set<string>>(); let n = 0; for (const e of some) { const mine = on.get(e.to) ?? new Set(), k = `${e.from}|${e.ability}`; on.set(e.to, mine); if (e.e === "buff") { if (mine.has(k)) n++; mine.add(k); } else if (e.e === "buff_end") e.ability === undefined ? mine.clear() : mine.delete(k); } return n; };
  const count = (f: (e: Event) => boolean) => l.filter(f).length, player = (x?: string) => !!x?.startsWith("p"), every = await all("attempt=2"), f = MADE[0].fights[1], inside = (e: Event) => e.t >= f.at * 1000 && e.t <= (f.at + f.for) * 1000;
  assert.equal(every.filter((e) => e.kind !== "buff" && e.kind !== "dispel").length, count((e) => inside(e) && (["hit", "heal", "miss", "interrupt", "death"].includes(e.e) || (e.e === "armor" && !!e.by))), "armor that came back by itself isn't listed among everything");
  const armor = await all("attempt=2&kind=armor"), steps = (await json(`/api/v1/runs/${id}/graphs/2`)).armor_steps; assert.equal(armor.length, count((e) => inside(e) && e.e === "armor")); assert.ok(armor.some((e) => e.why === "2 left" && !e.from) && armor.some((e) => e.why === "0 left" && e.from)); assert.ok(steps.length > 3 && steps.length <= armor.length);
  const auraLines = every.filter((e) => e.kind === "buff" || e.kind === "dispel"), most = count((e) => inside(e) && e.e.startsWith("buff")), least = most - renewed(l.filter(inside)); assert.ok(least < most && auraLines.length >= least && auraLines.length < least + every.length / 200 * 5, "a renewal only shows as the first on a page"); assert.ok(auraLines.every((e) => e.why !== "renewed")); assert.deepEqual(every.map((e) => e.at_seconds), every.map((e) => e.at_seconds).sort((a, b) => a - b));
  assert.equal((await all("kind=taken")).length, count((e) => e.e === "hit" && player(e.to))); assert.equal((await all("kind=healing&player=2")).length, count((e) => e.e === "heal" && (e.from === "p2" || e.to === "p2")));
  const run = await inner(id), a = run.attempts[1], did = a.detail!.did.find((u: any) => u.player === 2 && !u.heal)!, same = (await all(`attempt=2&player=3&kind=damage&ability=${encodeURIComponent(did.ability)}`)); assert.equal(same.length, did.n); assert.equal(same.reduce((n, e) => n + e.amount, 0), did.total); assert.ok(same.every((e) => e.from === "Dex Calloway" && e.to === a.boss && e.health_before_percent <= 100));
  const stops = run.attempts.flatMap((x) => x.detail!.stops!); assert.ok(stops.length); assert.equal(stops.reduce((n: number, x: any) => n + x.n, 0), count((e) => e.e === "interrupt"));
  const auras = await all("attempt=2&kind=buff"), off = await all("kind=dispel"); assert.equal(auras.length, count((e) => inside(e) && (e.e === "buff" || (e.e === "buff_end" && e.why !== "dispelled")))); assert.equal(off.length, count((e) => e.why === "dispelled")); assert.ok(auras.some((e) => e.why === "renewed") && auras.some((e) => e.harmful && e.stacks === 3 && e.lasts_seconds === 9)); assert.ok(off.length > 2 && off.every((e) => e.from === "Marla Finch"));
  const ward = await all(`kind=buff&player=1&ability=${encodeURIComponent("Protection Probes")}`); assert.ok(ward.length && ward.every((e) => e.to === "Huck Ironside"));
  // The last ten seconds of somebody who died: only what reached them, and the death at the end.
  const last = await json(`${api}?death=2`), d = run.deaths[1], name = run.players[d.player].name; assert.ok(last.events.every((e: any) => e.to === name && e.at_seconds <= d.t && e.at_seconds >= d.t - 10)); assert.equal(last.events.at(-1).kind, "death"); assert.equal(last.events.at(-2).ability, d.cause);
  assert.match(await text(`/run/${id}/events?death=2`), /In the last ten seconds/); assert.match(await text(`/run/${id}?attempt=1`), /events\?death=1[\s\S]*events\?attempt=1|Interrupts/);
  for (const q of ["attempt=99", "player=0", "kind=toString", "kind=x", "ability=Nope", "at=9999999-9", "at=x", "death=0", "attempt=&player=&kind=&ability=", "attempt=1&attempt=2", "player[]=1"]) for (const u of [`/run/${id}/events?${q}`, `${api}?${q}`]) assert.doesNotMatch(await text(u), /undefined|NaN|\[object/, u);
  assert.match((await get(`/run/${id}/events`)).headers.get("content-security-policy")!, /form-action 'self'/); assert.equal((await get("/run/" + randomUUID() + "/events")).status, 404);
});

test("damage by target, and attempts added up", { skip }, async () => {
  const id = randomUUID(); await batch(id, 0, old(0)); const api = `/api/v1/runs/${id}`, run = await json(api), won = await json(`${api}/totals?sum=won`), total = (l: any[]) => l.reduce((a: number, b: any) => a + b.damage, 0);
  assert.equal(won.attempts, 3); assert.equal(total(won.players), total(run.attempt_players.filter((x: any) => run.attempts[x.attempt - 1].result === "defeated"))); assert.equal((await json(`${api}/totals`)).attempts, 5); assert.deepEqual([(await json(`${api}/totals?sum=failed&boss=3`)).boss, (await json(`${api}/totals?sum=failed&boss=2`)).attempts], ["Stormtalon", 0]);
  const last = await text(`/run/${id}?attempt=5`); for (const x of [/on the boss/, /Damage by target/, /<th>Storm Wisp<\/th>/, /Who healed whom/, /Multi-hit/, /<th>Missed<\/th>/, /Added up/]) assert.match(last, x);
  assert.doesNotMatch(await text(`/run/${id}?attempt=1`), /Damage by target|on the boss/, "the boss was the only target");
  const page = await text(`/run/${id}?sum=won`); assert.match(page, /3 won attempts, 13:13 of fighting/); assert.match(page, /totals\?sum=won"/); assert.doesNotMatch(page, /Watch this fight/); assert.match(await text(`/run/${id}?sum=failed&boss=3`), /1 failed attempt at Stormtalon/);
  for (const q of ["sum=x", "sum=toString", "sum=won&boss=9", "sum=won&boss=0", "sum=won&sum=all", "sum=failed&boss=2", "boss=1"]) { const x = await text(`/run/${id}?${q}`); assert.doesNotMatch(x, /undefined|NaN|\[object/, q); assert.match(x, /Attempt by attempt/); }
  for (const q of ["sum=x", "sum=won&boss=9", "sum=won&sum=all"]) assert.equal((await get(`${api}/totals?${q}`)).status, 404); assert.equal((await get(`/api/v1/runs/${randomUUID()}/totals`)).status, 404);
});

test("a run that's tidied away during an update doesn't stop the others", { skip }, async () => {
  const [gone, stays] = [await ranked(0, { as: "-gone" }), await ranked(0, { as: "-stays" })], ids = [(await db.at(gone))!.id, (await db.at(stays))!.id];
  await db.pool.query("UPDATE runs SET marked = 0 WHERE id = ANY($1)", [ids]); await db.pool.query("DELETE FROM graphs WHERE run_id = ANY($1)", [ids]);
  const was = db.batches; db.batches = async (id) => { const l = await was.call(db, id); if (id === ids[0]) await db.pool.query("DELETE FROM runs WHERE id = $1", [id]); return l; };
  try { await live.catchUp(); } finally { db.batches = was; }
  assert.equal((await get(`/api/v1/runs/${gone}`)).status, 404); assert.ok((await json(`/api/v1/runs/${stays}/graphs/1`)).steps.length);
});

test("one fight over time: while it goes on, later, and after the recording is gone", { skip }, async () => {
  const id = randomUUID(), l = hide(old(0)), mid = l.findIndex((e) => e.e === "pull" && e.fight === 2) + 400, api = `/api/v1/runs/${id}`, total = (l: any[], k: string) => Math.round(l.reduce((a, b) => a + b[k], 0));
  await batch(id, 0, l.slice(0, mid)); const going = await json(`${api}/graphs/2`); assert.ok(going.live && new Set(going.steps.map((x: any) => x.name)).size === 5); assert.match(await text(`/run/${id}?attempt=2`), /data-over="[^"]+\/graphs\/2" data-attempt="2" data-going="1"/);
  await stop(); await start(); assert.deepEqual(await json(`${api}/graphs/2`), going, "the same after a restart"); await batch(id, 1, l.slice(mid));
  const run = await inner(id), all = await Promise.all((await json(api)).attempts.map((a: any) => json(new URL(a.graphs).pathname)));
  const r5 = [1, 2, 3, 4, 5]; all.forEach((g, i) => { const a = run.attempts[i]; assert.equal(g.attempt, i + 1); assert.equal(g.boss, a.boss); for (const p of r5) for (const [k, was] of [["damage", a.damage], ["healing", a.healing], ["damage_taken", a.taken]] as const) { assert.equal(total(g.steps.filter((x: any) => x.player === p), k), Math.round(was[p - 1])); assert.equal(total(g.ability_steps.filter((x: any) => x.player === p && x.does === k), "amount"), Math.round(was[p - 1])); } assert.equal(g.deaths.length, run.deaths.filter((d: any) => d.attempt === i).length); });
  for (const x of ["0", "9", "x", "-1", "1.5"]) assert.equal((await get(`${api}/graphs/${x}`)).status, 404, x); assert.equal((await get(`/api/v1/runs/${randomUUID()}/graphs/1`)).status, 404); assert.doesNotMatch(JSON.stringify(all), /sample-/);
  // Buffs: what the graph has is what the tables say, and nobody had one longer than the fight.
  const held = (await json(api)).buffs; all.forEach((g, i) => { const mine = held.filter((h: any) => h.attempt === i + 1); assert.ok(mine.length > 10); for (const h of mine) { assert.ok(h.percent_on <= 100); const n = g.buff_steps.filter((x: any) => x.ability === h.ability && !x.harmful === !h.harmful && (h.on_boss ? x.on_boss : x.to === h.name)).reduce((a: number, x: any) => a + x.seconds_on, 0); assert.ok(Math.abs(n - h.seconds_on) < 0.5, `${h.ability}: ${n}, ${h.seconds_on}`); } });
  const shown = await text(`/run/${id}?attempt=2`); for (const x of ["Buffs on the group", "Debuffs on the group", "On the boss", "Given to other players", "Dispels"]) assert.ok(shown.includes(`<h3>${x}`), x); assert.doesNotMatch(shown, /undefined|NaN/);
  // Moments of Opportunity: the page, the lists, and the graph say the same.
  const full = await json(api), at2 = (k: string) => full[k].filter((x: any) => x.attempt === 2), in2 = at2("moments"); assert.ok(in2.length > 2); assert.deepEqual(all[1].moments.map((m: any) => m.attempt_seconds), in2.map((m: any) => m.attempt_seconds)); assert.equal(total(at2("moment_players"), "moment_damage"), total(in2, "damage"));
  for (const p of at2("moment_players")) assert.equal(p.moment_damage + p.other_damage, run.attempts[1].damage[p.player - 1]);
  for (const x of ["Moments of Opportunity, ", "Damage inside and outside the moments", "Interrupt armor broken"]) assert.ok(shown.includes(`<h3>${x}`), x); assert.doesNotMatch(shown, /Not recorded by this server/); const added = await text(`/run/${id}?sum=all`); assert.match(added, /2\. [^<,]+, <a href="\?attempt=2&(amp;)?from=\d+&(amp;)?to=\d+#attempts">/); assert.doesNotMatch(added, /undefined|NaN/);
  const row = (await db.at(id))!, q = (s: string) => db.pool.query(s, [row.id]), want = async () => assert.deepEqual(await json(`${api}/graphs/2`), all[1]);
  await q("DELETE FROM graphs WHERE run_id = $1"); await q("UPDATE runs SET marked = 2 WHERE id = $1"); assert.equal((await get(`${api}/graphs/2`)).status, 404); await live.catchUp(); await want();
  await q("DELETE FROM batches WHERE run_id = $1"); await q("UPDATE runs SET marked = 0 WHERE id = $1"); await live.catchUp(); await want();
});

test("everything that happened in one part of an attempt", { skip }, async () => {
  const id = randomUUID(); await batch(id, 0, old(0)); const api = `/api/v1/runs/${id}/events`, pull = (await inner(id)).attempts[1].start;
  const some = await json(`${api}?attempt=2&from=20&to=25`); assert.ok(some.events.length > 5); assert.ok(some.events.every((e: any) => e.at_seconds >= pull + 20 && e.at_seconds <= pull + 25)); assert.ok(!some.next || /from=20&to=25/.test(some.next));
  const page = await text(`/run/${id}/events?attempt=2&from=20&to=25`); assert.match(page, /from 0:20 to 0:25/); assert.match(page, /name="from" value="20"/); assert.match(page, /Show the whole attempt/);
  const whole = (await json(`${api}?attempt=2`)).events; for (const x of ["from=25&to=20", "from=x&to=9", "from=5", "from=-1&to=5", "from=99999&to=99999", "from=1&from=2&to=5"]) assert.deepEqual((await json(`${api}?attempt=2&${x}`)).events, whole, x);
  assert.deepEqual((await json(`${api}?from=5&to=6`)).events, (await json(api)).events, "only within an attempt");
});

test("the pretend server, and pages that say it's made up", { skip }, async () => {
  const g = await game("Sample", true); await seed(g.feed);
  const id = await play(g.feed, MADE[3], Infinity); await read(g); const page = await text(`/run/${id}`); g.http.closeAllConnections(); g.http.close(); assert.match(page, /made up/); assert.match(page, /Not finished/); assert.match(page, /Name hidden/);
  for (const x of (await json("/api/v1/runs")).runs) for (const p of [x.page, x.api, ...(x.live ? [] : [x.page + "/compare", x.api + "/compare"]), x.page + "?attempt=2", x.page + "?attempt=999", x.page + "?attempt=x"]) assert.doesNotMatch(await text(new URL(p).pathname + new URL(p).search), /undefined|NaN|\[object/, p);
  await db.tidy();
});

test("the version and the release notes", { skip }, async () => {
  const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")), x = await (await get("/api/v1/release-notes")).json(), page = await text("/release-notes");
  // The version that runs has notes, and they're the newest.
  assert.equal(x.version, version); assert.equal(x.notes[0].version, version);
  for (const n of x.notes) { assert.ok(n.heading && n.date && n.changes.length, n.version); assert.ok(page.includes(`id="${n.version}"`)); }
  for (const p of ["/", "/how", "/rankings", "/run/nope"]) { const t = await (await get(p)).text(); assert.ok(t.includes(`FCON ${version}`), p); assert.match(t, /href="\/release-notes"/); assert.match(t, /href="https:\/\/github\.com\/Bezgelor\/fcon"/); }
});

test("classes beside each other, and who came to a guild's runs", { skip }, async () => {
  for (const as of ["-c1", "-c2", "-c3", "-c4", "-c5"]) await ranked(0, { as });
  const b = await json(board()), all = b.class_numbers; assert.ok(all.length > 3);
  for (const x of all) assert.ok(x.lower_quarter_per_second <= x.middle_per_second && x.middle_per_second <= x.upper_quarter_per_second && x.upper_quarter_per_second <= x.best_per_second, x.class);
  // Everyone once, and a healer isn't among those who do damage.
  const people = (await db.players({ realm: "Beta", place: "Ranked Place", difficulty: "normal", players: 5, version: "9.9" }, b.boss, "damage", undefined, 10_000)).length, n = (does: string) => all.filter((x: any) => x.does === does).reduce((s: number, x: any) => s + x.players, 0);
  assert.ok(n("healing") > 0 && n("damage") < people); const best = b.best_players.find((x: any) => x.does === "healing"); assert.equal(Math.max(...all.filter((x: any) => x.does === "healing").map((x: any) => x.best_per_second)), best.per_second);
  const page = await text(board().replace("/api/v1", "")); assert.match(page, /Class by class/); assert.match(page, /data-draw="spread"/);
  const g = await json("/api/v1/guilds/sample-paper-tigers"), came = g.attendance.filter((x: any) => x.name === g.roster[0].name).length; assert.equal(came, g.roster[0].runs); assert.match(await text("/guild/sample-paper-tigers"), /The last \d+ runs/);
});

test("failed attempts can end at a death, on the page and in the data", { skip }, async () => {
  const id = await ranked(1, { as: "-gaveup" }), at = (q: string) => json(`/api/v1/runs/${id}/totals?${q}`), all = await at("sum=failed"), cut = await at("sum=failed&deaths=2"), dead = (x: any) => x.players.reduce((n: number, p: any) => n + p.deaths, 0);
  assert.equal(cut.up_to_death, 2); assert.equal(cut.attempts, all.attempts); assert.ok(cut.length_seconds < all.length_seconds); assert.ok(dead(cut) >= 2 * cut.attempts && dead(cut) < dead(all)); assert.ok(all.players.every((p: any) => p.active_percent > 0 && p.active_percent <= 100));
  const page = await text(`/run/${id}?sum=failed&deaths=2`); assert.match(page, /up to the second death/); assert.match(page, /sum=failed&#38;deaths=3|sum=failed&amp;deaths=3/); assert.match(page, /data-copy="[^"]*deaths=2/);
  for (const q of ["sum=won&deaths=2", "sum=failed&deaths=x", "sum=failed&deaths=99"]) assert.equal((await at(q)).up_to_death, undefined, q);
});

test("two players or two attempts stand side by side", { skip }, async () => {
  const id = await ranked(1, { as: "-beside" }), run = await json(`/api/v1/runs/${id}`), at = (q: string) => json(`/api/v1/runs/${id}/beside?${q}`), of = (x: any, what: string) => x.numbers.find((n: any) => n.what === what);
  const x = await at("attempt=1&player=1&with_player=3"), rows = run.attempt_players.filter((p: any) => p.attempt === 1); assert.equal(of(x, "Damage").first, rows[0].damage); assert.equal(of(x, "Damage").second, rows[2].damage); assert.equal(of(x, "Damage").better, undefined, "two players don't have the same job");
  for (const does of ["damage", "healing", "damage_taken"]) for (const [side, n] of [["first", 0], ["second", 2]] as const) assert.equal(x.both_abilities.filter((u: any) => u.does === does).reduce((s: number, u: any) => s + (u[side] ?? 0), 0), rows[n][does], `${does}, ${side}`);
  // The whole group in two attempts, and one player in two.
  const boss = run.attempts.at(-1).boss, tries = run.attempts.filter((a: any) => a.boss === boss); assert.ok(tries.length > 1);
  const g = await at(`attempt=${tries[0].attempt}&with_attempt=${tries[1].attempt}`), all = (n: number) => run.attempt_players.filter((p: any) => p.attempt === n).reduce((s: number, p: any) => s + p.damage, 0); assert.equal(of(g, "Damage").first, all(tries[0].attempt)); assert.equal(of(g, "Damage").second, all(tries[1].attempt)); assert.ok(of(g, "Length"));
  assert.match((await at(`attempt=${tries[0].attempt}&player=1&with_attempt=${tries[1].attempt}`)).first_side, /^Huck Ironside, attempt/);
  const page = await text(`/run/${id}/beside?attempt=1&player=1&with_player=3`); assert.match(page, /data-draw="twin"/); assert.match(page, /id="twins"/); assert.match(await text(`/run/${id}?attempt=1`), /\/beside\?attempt=1"/);
  for (const q of ["attempt=999&player=x", "with_player=2", "attempt=1&with_attempt=1", "player=1&with_player=1"]) assert.equal((await get(`/run/${id}/beside?${q}`)).status, 200, q);
  assert.equal((await get(`/run/${randomUUID()}/beside`)).status, 404);
  // Alone, and with a different boss each time.
  for (const r of new Map((await json("/api/v1/runs")).runs.filter((r: any) => !r.live && r.attempts).map((r: any) => [`${r.players > 1} ${Math.min(2, r.attempts)}`, r])).values() as Iterable<any>) { const linked = (await text(new URL(r.page).pathname)).includes("/beside?"); assert.equal(linked, r.players > 1 || r.attempts > 1); assert.equal((await get(new URL(r.page).pathname + "/beside")).status, linked ? 200 : 404, r.page); }
});

test("every page's numbers can be taken along, and every field is explained", { skip }, async () => {
  const id = await ranked(1, { as: "-take" }), two = await ranked(0, { as: "-take" }), [person, guild] = [(await db.person((await source(beta)).id, "sample-dex-calloway-take")).address, "sample-paper-tigers"], b = board().replace("/api/v1", "");
  // No page with numbers is forgotten: each has its data, all of its tables, and a text to copy.
  const where = new Set<string>();
  for (const p of ["/", `/run/${id}`, `/run/${id}?attempt=1`, `/run/${id}?sum=won&boss=1`, `/run/${id}?sum=failed&deaths=2`, `/run/${id}/events`, `/run/${id}/events?attempt=1&from=1&to=9`, `/run/${id}/beside`, `/run/${id}/beside?attempt=1&player=1`, `/run/${id}/compare?with=${two}`, `/player/${person}`, `/guild/${guild}`, "/rankings", b, "/release-notes"]) {
    const page = await text(p), main = page.slice(page.indexOf("<main"), page.indexOf("</main>")), un = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)), json1 = un(/href="([^"]+)" download="fcon-[a-z0-9-]+\.json"/.exec(main)?.[1] ?? ""), a = guideFor(json1); assert.ok(a, `${p} has no data`); where.add(a.path);
    const x = await json(json1); assert.equal(x.guide, `${base}/api/v1`); assert.ok(x.summary.length > 10, p); assert.doesNotMatch(JSON.stringify(x), /undefined|NaN|\[object/);
    for (const [k, v] of Object.entries(x)) if (!Array.isArray(v)) assert.ok(k === "guide" || k === "summary" || k in FIELDS, `${p}: ${k} isn't explained`);
    assert.deepEqual(Object.keys(x).filter((k) => Array.isArray(x[k])).sort(), [...a.lists].sort(), p);
    for (const l of a.lists) { for (const row of x[l]) for (const k of Object.keys(row)) assert.ok((LISTS[l as keyof typeof LISTS][1] as string[]).includes(k), `${l}.${k}`); }
    const files = [...main.matchAll(/<li><a href="([^"]+)" download>/g)].map((m) => un(m[1])); assert.ok(files.length >= a.lists.length);
    for (const f of files.filter((f) => !f.endsWith("/all"))) { const r = await get(f), t = await r.text(); assert.equal(r.status, 200, f); assert.match(r.headers.get("content-type")!, /text\/csv/); assert.match(r.headers.get("content-disposition")!, /^attachment; filename=fcon-[a-z-]+\.csv$/); const l = new URL(f, base).searchParams.get("list")!; if (x[l]) assert.equal(t.trim().split("\r\n").length, x[l].length + 1, f); assert.ok(t.startsWith((LISTS[l as keyof typeof LISTS][1] as string[]).join(","))); }
    const copy = await text(un(/data-copy="([^"]+)"/.exec(main)![1])); assert.ok(copy.startsWith(x.summary)); assert.ok(copy.includes(x.guide)); assert.doesNotMatch(copy, /undefined|NaN|\[object/);
  }
  const graphs = `/api/v1/runs/${id}/graphs/1`, g = await json(graphs); for (const l of guideFor(graphs)!.lists) for (const row of g[l]) for (const k of Object.keys(row)) assert.ok((LISTS[l as keyof typeof LISTS][1] as string[]).includes(k), `${l}.${k}`);
  where.add(guideFor(graphs)!.path); where.add(guideFor("/api/v1/now")!.path); await json("/api/v1/now"); where.add("/api/v1/runs/{run}/events/all"); assert.deepEqual(ADDRESSES.map((a) => a.path).filter((p) => !where.has(p)), [], "every address is tried here");
  for (const bad of [`/api/v1/runs/${id}?format=xml`, `/api/v1/runs/${id}?format=csv&list=toString`, `/api/v1/runs/${id}/events/all?format=text`]) assert.equal((await get(bad)).status, 400, bad); assert.equal((await get(`/api/v1/runs/${randomUUID()}?format=csv`)).status, 404);
  // Names and numbers agree, and both count from 1.
  const run = await json(`/api/v1/runs/${id}`), names = new Map(run.players.map((p: any) => [p.player, p.name])); assert.equal(names.get(1), "Huck Ironside"); for (const l of ["attempt_players", "abilities", "hits_taken", "deaths"]) for (const r of run[l]) assert.equal(r.name, names.get(r.player)); assert.equal(Math.min(...run.abilities.map((u: any) => u.attempt)), 1);
  const of = (l: any[], k: string, p: number) => l.filter((x) => x.player === p).reduce((n, x) => n + x[k], 0); for (const p of run.players) for (const k of ["damage", "healing", "damage_taken"]) assert.equal(of(run.attempt_players, k, p.player), p[k]);
});

test("every event of a run in one file", { skip }, async () => {
  const id = randomUUID(), l = hide(old(0)); await batch(id, 0, l); const n = l.filter((e) => ["hit", "heal", "miss", "interrupt", "death", "buff", "buff_end", "armor"].includes(e.e)).length, all = `/api/v1/runs/${id}/events/all`;
  const csv = (await text(all)).trim().split("\r\n"), lines = (await text(all + "?format=json")).trim().split("\n").map((x) => JSON.parse(x)); assert.equal(csv.length, n + 1); assert.equal(lines.length, n); assert.match(csv[0], /^at_seconds,kind,from,ability,to,amount/); assert.ok(lines.slice(2000).filter((e) => e.kind === "taken" || e.kind === "healing").every((e) => e.health_before_percent !== undefined), "also where one part ends and the next begins");
  let paged = 0; for (let u: string | undefined = `/api/v1/runs/${id}/events?kind=death`; u; ) { const x: any = await json(u); paged += x.events.length; u = x.next && new URL(x.next).pathname + new URL(x.next).search; } assert.equal(lines.filter((e) => e.kind === "death").length, paged);
  await db.pool.query("DELETE FROM batches b USING runs r WHERE r.id = b.run_id AND r.key = $1", [id]); assert.equal((await get(all)).status, 404);
});

test("the guide says the same everywhere", { skip }, async () => {
  const g = await json("/api/v1"), llms = await text("/llms.txt"), open = await json("/openapi.json"), page = await text("/data"); assert.match((await get("/llms.txt")).headers.get("content-type")!, /text\/plain/);
  for (const a of ADDRESSES) { assert.ok(llms.includes(a.path) && page.includes(a.path), a.path); assert.ok(open.paths[a.path]?.get.responses[200]); for (const [k] of a.params ?? []) assert.ok(open.paths[a.path].get.parameters.some((p: any) => p.name === k)); }
  for (const [k, [, fields]] of Object.entries(LISTS)) { assert.deepEqual(Object.keys(open.components.schemas[k].properties), fields); for (const f of fields) assert.ok(f in FIELDS && f in g.fields && llms.includes(`\`${f}\``), `${k}.${f}`); }
  for (const s of [JSON.stringify(g), llms, JSON.stringify(open), page]) assert.doesNotMatch(s, /undefined|NaN|\[object|%7B/); assert.equal(g.addresses.length, ADDRESSES.length); assert.match(await text("/how"), /href="\/data"/);
});

test("other sites can read, nobody can write, and addresses don't get out", { skip }, async () => {
  const a = await get("/api/v1/runs"); assert.equal(a.headers.get("access-control-allow-origin"), "*"); assert.equal(a.headers.get("cross-origin-resource-policy"), "cross-origin");
  const h = await get("/"); assert.equal(h.headers.get("referrer-policy"), "no-referrer"); assert.match(h.headers.get("x-robots-tag")!, /noindex/); assert.equal(h.headers.get("access-control-allow-origin"), null); assert.match(h.headers.get("content-security-policy")!, /default-src 'none'/);
  for (const m of ["POST", "PUT", "DELETE"]) for (const p of ["/", "/api/v1/runs"]) assert.equal((await fetch(base + p, { method: m })).status, 405);
  for (const p of ["/run/nope", "/run/" + "a".repeat(22), "/player/" + "a".repeat(22), "/guild/x", "/api/v1/runs/" + "a".repeat(22), "/run/" + "a".repeat(22) + "/compare", "/api/v1/runs/" + "a".repeat(22) + "/live", "/mine", "/sign-in", "/server/v1/runs/" + randomUUID()]) assert.equal((await get(p)).status, 404, p);
  assert.equal((await get("/run/%00")).status, 400); assert.equal((await get("/run/%E0%A4%A")).status, 400); assert.match(await text("/protocol/README.md"), /FCON feed/); assert.equal(await text("/healthz"), "ok\n"); assert.match(await text("/how"), /no accounts/);
});

test("boss loot survives a restart and repeated batches, using this run's anonymous label", { skip }, async () => {
  const id = randomUUID(), page = `/run/${id}`, api = `/api/v1/runs/${id}`;
  const lines = events(readFileSync(new URL("../../protocol/example.ndjson", import.meta.url), "utf8")).filter((e) => e.e !== "public");
  const at = lines.findIndex((e) => e.e === "award");
  for (const e of lines) {
    if (e.e === "run") e.started = new Date(Date.now() - 3600000).toISOString();
    if (e.e === "loot") e.name = "<Boots>";
  }
  await batch(id, 0, lines.slice(0, at));
  assert.match(await text(page), /Boss loot[\s\S]*&#60;Boots&#62;[\s\S]*<td>Unknown<\/td>/);
  await stop(); await start();
  for (let i = 0; i < 2; i++) await batch(id, 1, lines.slice(at));
  const content = await text(page);
  assert.doesNotMatch(content, /<Boots>/);
  assert.match(content, /Boss loot[\s\S]*&#60;Boots&#62;[\s\S]*<td>Medic<\/td>/);
  assert.doesNotMatch(await text(page + "?attempt=1"), /<h3>Boss loot/);
  const r = await json(api);
  assert.equal(r.loot.length, 1); const { attempt, player, name, received, count, item_name } = r.loot[0];
  assert.deepEqual({ attempt, player, name, received, count, item_name }, { attempt: 2, player: 2, name: "Medic", received: 1, count: 1, item_name: "<Boots>" });
});
