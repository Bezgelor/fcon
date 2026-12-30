import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import pg from "pg";
import { makeApp } from "../src/server/app.ts";
import { readConfig } from "../src/server/config.ts";
import { Store } from "../src/server/db.ts";
import { MADE, record } from "../src/server/sample.ts";

/** Needs a PostgreSQL where it may create and drop databases: FCON_TEST_DATABASE. */
const admin = process.env.FCON_TEST_DATABASE, skip = admin ? false : "FCON_TEST_DATABASE isn't set";
const name = `fcon_test_${process.pid}`, NOW = Date.now();
let db: Store, server: Server, base = "";
before(async () => {
  if (!admin) return;
  const a = new pg.Client(admin); await a.connect(); await a.query(`CREATE DATABASE ${name}`); await a.end();
  const url = new URL(admin); url.pathname = "/" + name;
  const folder = new URL("../../migrations/", import.meta.url);
  db = new Store(url.href); await Promise.all([db.migrate(folder), db.migrate(folder)]);
  await db.pool.query("INSERT INTO realm_versions VALUES ('Bezgelor','Bezgelor','1.2.11',now() - interval '60 days', now() - interval '7.5 days'), ('Bezgelor','Bezgelor','1.2.12', now() - interval '7.5 days', NULL)");
  // The app needs to know its own address, so it learns the port first.
  const probe = (await import("node:net")).createServer().listen(0, "127.0.0.1"); await new Promise((r) => probe.once("listening", r));
  const port = (probe.address() as AddressInfo).port; await new Promise((r) => probe.close(r));
  base = `http://127.0.0.1:${port}`;
  server = makeApp(readConfig({ FCON_DEMO: "1", FCON_PORT: String(port), FCON_BASE_URL: base, FCON_DATABASE: url.href }), db).listen(port, "127.0.0.1"); await new Promise((r) => server.once("listening", r));
});
after(async () => {
  if (!admin) return;
  server.closeAllConnections(); await new Promise((r) => server.close(r)); await db.close();
  const a = new pg.Client(admin); await a.connect(); await a.query(`DROP DATABASE ${name}`); await a.end();
});
const get = (p: string, cookie = "") => fetch(base + p, { headers: { cookie }, redirect: "manual" });
const post = (p: string, body: Record<string, string> = {}, cookie = "", origin = base) => fetch(base + p, { method: "POST", headers: { cookie, origin }, body: new URLSearchParams(body), redirect: "manual" });
const signIn = async (as: string) => (await post("/demo/sign-in", { as })).headers.get("set-cookie")!.split(";")[0];
const keyFor = async (cookie: string) => /fcon_[\w-]{32}/.exec(await (await post("/mine/key", {}, cookie)).text())![0];
const upload = (key: string, body: string | Buffer, q = "", type = "application/gzip") => fetch(`${base}/api/v1/runs${q}`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": type }, body: new Uint8Array(typeof body === "string" ? gzipSync(body) : body) });

test("from an upload to a deleted run", { skip }, async () => {
  const me = await signIn("Test Player"), other = await signIn("Another Player"), key = await keyFor(me), text = record(MADE[0], NOW);
  const up = await upload(key, text); assert.equal(up.status, 201);
  const { id, url } = await up.json() as { id: string; url: string }; assert.equal(url, `${base}/r/${id}`);
  assert.equal((await (await upload(key, text)).json() as { id: string }).id, id, "the same recording twice is one run");

  // Private by default, and without the player's name, in the page and in what's kept.
  let page = await (await get(`/r/${id}`)).text();
  assert.match(page, /Bezgelor 1\.2\.12/); assert.match(page, /not confirmed by the server/); assert.match(page, /noindex/);
  assert.doesNotMatch(page, /Huck/); assert.doesNotMatch(page, /This is your run/);
  assert.doesNotMatch(gunzipSync((await db.pool.query("SELECT body FROM recordings WHERE run_id = $1", [id])).rows[0].body).toString(), /Huck/);
  assert.doesNotMatch(await (await get("/")).text(), new RegExp(id));

  // Nobody else can change it.
  for (const p of ["listed", "hide-name", "delete"]) assert.equal((await post(`/r/${id}/${p}`, { on: "1" }, other)).status, 404, p);
  assert.equal((await post(`/r/${id}/delete`)).headers.get("location"), "/sign-in");
  assert.equal((await post(`/r/${id}/delete`, {}, me, "https://elsewhere.example")).status, 403);
  assert.equal((await get(`/r/${id}`)).status, 200);

  assert.equal((await post(`/r/${id}/listed`, { on: "1" }, me)).status, 303);
  assert.match(await (await get("/")).text(), new RegExp(id));
  assert.equal((await post(`/r/${id}/delete`, {}, me)).status, 303);
  assert.equal((await get(`/r/${id}`)).status, 404);
  assert.equal((await db.pool.query("SELECT 1 FROM recordings WHERE run_id = $1", [id])).rowCount, 0);
});
test("a shown name can be taken back, also from the kept recording", { skip }, async () => {
  const me = await signIn("Test Player"), { id } = await (await upload(await keyFor(me), record(MADE[0], NOW), "?name=1&listed=1")).json() as { id: string };
  assert.match(await (await get(`/r/${id}`)).text(), /Huck Ironside/);
  await post(`/r/${id}/hide-name`, {}, me);
  assert.doesNotMatch(await (await get(`/r/${id}`)).text(), /Huck/);
  assert.doesNotMatch(gunzipSync((await db.pool.query("SELECT body FROM recordings WHERE run_id = $1", [id])).rows[0].body).toString(), /Huck/);
  await post("/mine/delete", {}, me); assert.equal((await db.mine((await db.signIn("demo", "Test Player", "Test Player")).user.id)).length, 0);
});
test("runs are compared only when it's fair", { skip }, async () => {
  const key = await keyFor(await signIn("Another Player")), ids: string[] = [];
  for (const i of [0, 1, 2, 3]) ids.push((await (await upload(key, record(MADE[i], NOW), "?listed=1")).json() as { id: string }).id);
  const [a, b, older, unknown] = ids, fair = await (await get(`/r/${a}/compare`)).text();
  assert.match(fair, new RegExp(`with=${b}`)); assert.doesNotMatch(fair, new RegExp(older)); assert.match(fair, /6:28 faster/);
  assert.match(await (await get(`/r/${a}/compare?with=${older}`)).text(), /no other run/);
  assert.match(await (await get(`/r/${unknown}/compare`)).text(), /version isn&#39;t known/);
});
test("the upload address refuses what it should", { skip }, async () => {
  const cookie = await signIn("Test Player"), old = await keyFor(cookie), key = await keyFor(cookie), text = record(MADE[5], NOW);
  assert.equal((await upload("fcon_" + "x".repeat(32), text)).status, 401);
  assert.equal((await upload(old, text)).status, 401, "a replaced key stops working");
  assert.equal((await upload(key, text, "", "text/plain")).status, 415);
  assert.equal((await upload(key, Buffer.from("not gzip"))).status, 400);
  assert.equal((await upload(key, gzipSync(Buffer.alloc(30 * 1024 * 1024, 48)))).status, 400, "a small file that unpacks to a huge one");
  assert.equal((await upload(key, Buffer.alloc(3 * 1024 * 1024))).status, 413);
  const bad = await upload(key, text.replace("Mother of All Bugs", "<img src=x>")); assert.equal(bad.status, 422); assert.match(await bad.text(), /boss/);
});
test("pages carry strict headers, and demo sign-in can't leave this computer", { skip }, async () => {
  const r = await get("/"); assert.match(r.headers.get("content-security-policy")!, /script-src 'self'/); assert.doesNotMatch(await r.text(), / style=| onclick=/);
  assert.equal((await get("/r/nope")).status, 404); assert.equal((await get("/r/%E0%A4%A")).status, 400); assert.equal((await get("/?server=%00")).status, 400);
  const id = /\/r\/(\w{12})/.exec(await (await get("/")).text())![1];
  assert.equal((await post(`/r/${id}/report`, { reason: "Bad\0 <b>run</b>" })).status, 200);
  assert.equal((await db.pool.query("SELECT reason FROM reports WHERE run_id = $1", [id])).rows[0].reason, "Bad <b>run</b>");
  assert.throws(() => readConfig({ FCON_DEMO: "1", FCON_HOST: "0.0.0.0", FCON_DATABASE: "x" }), /this computer/);
  assert.throws(() => readConfig({ FCON_DEMO: "1", FCON_BASE_URL: "https://fcon.example", FCON_DATABASE: "x" }), /this computer/);
});
