import assert from "node:assert/strict";
import { test } from "node:test";
import { bare, BadStream, MOST_PLAYERS, RunBuilder, type Event } from "../src/lib/build.ts";
import { between, full, lane, rates, ruler, Tape } from "../src/lib/curves.ts";
import { graph } from "../src/lib/graph.ts";
import { hasMap, map } from "../src/lib/map.ts";
import { ago, grow, more, runAt } from "../src/lib/play.ts";
import { attendance, roster, stats } from "../src/lib/stats.ts";
import { fell, single, together, upTo } from "../src/lib/sums.ts";
import { bossNote, compareTables, oneLiner, remark, verdict, wins, wipes } from "../src/lib/words.ts";
import type { Run } from "../src/lib/types.ts";
import { csv, text } from "../src/server/api.ts";
import { readBatch } from "../src/server/check.ts";
import { BOSS, calls, Film, OTHER, parts, showing } from "../src/lib/fight.ts";
import { reel } from "../src/lib/play.ts";
import { MADE, stream } from "../src/server/sample.ts";

const NOW = Date.UTC(2026, 11, 30), from = { realm: "Test", project: "Test" };
const build = (events: Event[]) => { const b = new RunBuilder(from); for (const e of events) b.push(e); return b; };
const made = (i = 0) => build(stream(MADE[i], NOW)).run();
const START: Event[] = [
  { t: 0, e: "run", place: { world: 382, name: "Stormtalon's Lair" }, started: "2026-12-30T20:00:00Z", version: "1", difficulty: "normal", sends: ["hit", "heal", "health"] },
  { t: 0, e: "player", id: "p1", class: "warrior", role: "tank", who: "who-number-1", name: "Huck" }, { t: 0, e: "player", id: "p2", class: "medic" },
  { t: 0, e: "unit", id: "u1", name: "Aethros", boss: true }, { t: 0, e: "ability", id: 7, name: "Tornado" }, { t: 0, e: "ability", id: 8, name: "Mend" },
];
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

test("made-up runs follow the published definition, and add up", () => {
  for (const m of MADE) {
    const events = stream(m, NOW);
    assert.equal(readBatch(events.map((e) => JSON.stringify(e)).join("\n")).length, events.length);
    const r = build(events).run();
    assert.equal(r.attempts.length, m.fights.length); assert.equal(r.players.length, m.group.length); assert.equal(r.finished, m.finished !== false); assert.ok(!r.live);
    assert.equal(r.deaths.length, m.fights.reduce((n, f) => n + f.dead.length, m.falls?.length ?? 0));
    r.attempts.forEach((a, i) => { assert.equal(a.won, m.fights[i].left === 0); assert.equal(a.left, m.fights[i].left); assert.ok(a.damage.every((n) => n >= 0)); });
    // The totals are the sum of the ability lists.
    for (const a of r.attempts) for (const p of r.players.keys()) {
      assert.equal(a.damage[p], sum(a.detail!.did.filter((u) => u.player === p && !u.heal).map((u) => u.total)));
      assert.equal(a.healing[p], sum(a.detail!.did.filter((u) => u.player === p && u.heal).map((u) => u.total)));
      assert.equal(a.taken[p], sum(a.detail!.took.filter((u) => u.player === p).map((u) => u.total)));
    }
  }
});

test("what a stream turns into", () => {
  const b = build([...START, { t: 1000, e: "pull", fight: 1, name: "Aethros", units: ["u1"] }, { t: 2000, e: "hit", from: "p1", to: "u1", ability: 7, n: 100, crit: true }, { t: 2000, e: "hit", from: "u1", to: "p2", ability: 7, n: 40, shield: 9 },
    { t: 2500, e: "heal", from: "p2", to: "p1", ability: 8, n: 30, over: 5 }, { t: 3000, e: "health", of: { p1: 50, p2: 100, u1: 70.4 } }]);
  let r = b.run();
  assert.equal(r.live, true); assert.equal(r.attempts[0].going, true); assert.equal(r.attempts[0].left, 71, "a boss isn't down before it's down");
  assert.deepEqual([r.attempts[0].damage, r.attempts[0].healing, r.attempts[0].taken], [[100, 0], [0, 30], [0, 40]]);
  assert.match(verdict(r).join(" "), /Fighting now: 71% left/);
  b.push({ t: 4000, e: "death", id: "p2" });
  r = b.run(); assert.deepEqual([r.deaths[0].cause, r.deaths[0].by], ["Tornado", "Aethros"], "the last hit is the cause when nobody says");
  const early = r; b.push({ t: 5000, e: "over", fight: 1, result: "won", left: 0 }); assert.equal(early.attempts[0].going, true, "a copy stays as it was");
  b.push({ t: 40_000, e: "death", id: "p1" }); assert.equal(b.run().deaths[1].by, "Not known");
  b.push({ t: 41_000, e: "death", id: "p1", fall: true }); assert.equal(b.run().deaths[2].by, "The ground");
  b.push({ t: 42_000, e: "x_new", whatever: 1 }); b.push({ t: 50_000, e: "end", finished: true }); assert.equal(b.over, true);
  assert.throws(() => b.push({ t: 51_000, e: "beat" }), BadStream);
});

test("who it reached, multi-hits, and hits that missed", () => {
  const more: Event[] = [{ t: 500, e: "unit", id: "a1", name: "Wisp" }, { t: 500, e: "unit", id: "a2", name: "Wisp" }, { t: 1000, e: "pull", fight: 1, name: "Aethros", units: ["u1"] }, { t: 1100, e: "hit", from: "p1", to: "u1", ability: 7, n: 100, shield: 4, absorbed: 6, multi: true }, { t: 1200, e: "hit", from: "p1", to: "a1", ability: 7, n: 30, over: 3 }, { t: 1300, e: "hit", from: "p1", to: "a2", ability: 7, n: 20 },
    { t: 1400, e: "miss", from: "p1", to: "u1", ability: 8, why: "immune" }, { t: 1500, e: "heal", from: "p2", to: "p1", ability: 8, n: 9, over: 1 }, { t: 1600, e: "heal", from: "p2", to: "p2", ability: 8, n: 5 }];
  const d = build([...START, ...more]).run().attempts[0].detail!;
  assert.deepEqual(d.to, [{ player: 0, heal: false, to: "Aethros", boss: true, n: 1, total: 100, over: 0, stopped: 10 }, { player: 0, heal: false, to: "Wisp", n: 2, total: 50, over: 3, stopped: 0 }, { player: 1, heal: true, ally: 0, n: 1, total: 9, over: 1, stopped: 0 }, { player: 1, heal: true, ally: 1, n: 1, total: 5, over: 0, stopped: 0 }]);
  assert.deepEqual(d.did.map((u) => [u.ability, u.n, u.multis, u.missed]), [["Tornado", 3, 1, 0], ["Mend", 2, 0, 0], ["Mend", 0, 0, 1]]);
  const crowd = build([{ ...START[0], kind: "world_boss" }, ...START.slice(1), ...more]).run().attempts[0].detail!; assert.ok(crowd.to!.length === 2 && crowd.to!.every((x) => !x.heal), "no list of two hundred times two hundred");
});

test("attempts added up", () => {
  for (let i = 0; i < MADE.length; i++) {
    const r = made(i), one = r.attempts.map((_, n) => single(r, n)), won = together(r, "won"), failed = together(r, "failed"), all = together(r, "all")!;
    assert.equal(all.attempts, r.attempts.length); assert.equal((won?.attempts ?? 0) + (failed?.attempts ?? 0), all.attempts); assert.equal(sum(all.deaths), r.deaths.filter((d) => d.attempt >= 0).length);
    for (const k of ["damage", "healing", "taken"] as const) assert.deepEqual(all[k], r.players.map((_, p) => sum(one.map((x) => x[k][p]))));
    for (const p of r.players.keys()) for (const x of [all, ...one]) { const of = (heal: boolean) => sum(x.detail!.to!.filter((t) => t.player === p && t.heal === heal).map((t) => t.total)); assert.equal(of(false), x.damage[p]); assert.equal(of(true), x.healing[p]); assert.equal(sum(x.detail!.did.filter((u) => u.player === p && !u.heal).map((u) => u.total)), x.damage[p]); }
    const most = Math.max(...one.flatMap((x) => x.detail!.did.map((u) => u.most))); assert.equal(Math.max(...all.detail!.did.map((u) => u.most)), most, "the biggest hit isn't added up");
  }
  const r = made(), same = JSON.stringify(r); together(r, "all"); assert.equal(JSON.stringify(r), same, "the run stays as it was");
  assert.equal(together(r, "won", "Nobody"), undefined); assert.equal(together(r, "failed", "Stormtalon")!.attempts, 1);
  const going = build([...START, { t: 1000, e: "pull", fight: 1, name: "Aethros", units: ["u1"] }]).run(); assert.equal(together(going, "all"), undefined, "a fight that's going on waits");
  const reset = build([...START, { t: 1000, e: "pull", fight: 1, name: "Aethros", units: ["u1"] }, { t: 9000, e: "over", fight: 1, result: "reset", left: 50 }]).run(); assert.ok(together(reset, "all")); assert.equal(together(reset, "failed"), undefined);
  // From before these lists were kept.
  for (const a of r.attempts) for (const d of [a.detail!]) { delete d.to; for (const u of d.did) { delete u.multis; delete u.missed; } } assert.equal(together(r, "all")!.detail!.to, undefined); assert.doesNotMatch(JSON.stringify(together(r, "all")), /null|NaN/);
});

test("a fight over time adds up to the fight, however long it is", () => {
  for (let i = 0; i < MADE.length; i++) {
    const b = build(stream(MADE[i], NOW)), r = b.run();
    r.attempts.forEach((a, n) => {
      const c = b.curves(n)!, size = c.everyone.damage.length; assert.equal(c.start, a.start); assert.equal(c.length, a.length); assert.ok(size <= 240 && size * c.step >= a.length && (size - 1) * c.step <= a.length, `${size} steps of ${c.step}`);
      for (const k of ["damage", "healing", "taken"] as const) {
        near(sum(c.everyone[k]), sum(a[k])); const crowd = r.players.length > 12; if (crowd) assert.equal(c.players.length, 12);
        for (const p of c.players) { assert.equal(p[k].length, size); near(sum(p[k]), a[k][p.player]); const own = c.abilities.filter((x) => x.player === p.player && x.kind === k); near(sum(own.map((x) => x.total)), a[k][p.player]); for (const x of own) { near(sum(full(x, size)), x.total); assert.equal(full(x, size).length, size); } }
      }
    });
    assert.equal(b.curves(r.attempts.length), undefined);
  }
});
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} isn't ${b}`);

test("steps get longer with the fight, and a part of it has only what happened then", () => {
  const t = new Tape(); for (let s = 0; s < 1000; s++) t.add("damage", 0, "Shot", undefined, s, 1); t.add("taken", 1, "Fire", "A dragon", 999.9, 7); t.add("taken", 1, "Fire", "A dragon", 2, 0);
  const c = t.curves(50, 1000, [0]); assert.equal(c.step, 8); assert.deepEqual([c.everyone.damage.length, new Set(c.everyone.damage).size], [125, 1]); assert.equal(c.everyone.taken[124], 7); assert.deepEqual(c.abilities.map((x) => x.ability), ["Shot"], "only those we draw");
  assert.equal(between(c.everyone.damage, 8, 0, 1000), 1000); assert.equal(between(c.everyone.damage, 8, 80, 160), 80); assert.equal(between([1, 2, 3], 1, 1, 2.5), 5, "the last step counts as a whole");
  for (const v of rates(c.everyone.damage, 8, 1000)) near(v, 1);
  const quiet = new Tape().curves(0, 0, [0]); assert.deepEqual(quiet.everyone, { damage: [0], healing: [0], taken: [0] }); assert.deepEqual(rates([0], 1, 0), [0]);
  const going = build([...START, { t: 1000, e: "pull", fight: 1, name: "Aethros", units: ["u1"] }, { t: 2500, e: "hit", from: "p1", to: "u1", ability: 7, n: 100 }, { t: 4000, e: "beat" }]).curves(0)!; assert.deepEqual([going.length, going.everyone.damage], [3, [0, 100, 0]]); assert.equal(going.abilities[0].from, 1);
  for (const w of [60, 320, 900, 2400]) for (const l of [[], [[0, 0]], [[0.5, 9]], c.everyone.damage.map((n, i) => [i * 8, n])] as [number, number][][]) for (const s of [lane(l, w, 54, { length: 1000, top: 9, color: "red", seed: 1, deaths: [0, 1000] }), ruler(w, 1000), ruler(w, 3)]) assert.doesNotMatch(s, /NaN|undefined|Infinity/);
});

test("streams that make no sense are turned away", () => {
  const bad = (...e: Event[]) => assert.throws(() => build([...START, ...e]), BadStream, JSON.stringify(e));
  bad({ t: 5, e: "beat" }, { t: 4, e: "beat" }); bad(START[0]); bad({ t: 1, e: "death", id: "p9" }); bad({ t: 1, e: "hit", from: "p1", to: "u1", ability: 99, n: 1 });
  bad({ t: 1, e: "hit", from: "zz", to: "p1", n: 1 }); bad({ t: 1, e: "over", fight: 3, result: "won", left: 0 }); bad({ t: 1, e: "pull", fight: 1, name: "A", units: ["u1"] }, { t: 2, e: "end", finished: true });
  bad({ t: 1, e: "player", id: "p3", class: "esper", guild: "g7" }); bad({ t: 1, e: "unit", id: "p1", name: "X" });
  assert.throws(() => build([START[1]]), BadStream); assert.throws(() => build([START[0]]).run(), BadStream);
  assert.throws(() => readBatch('{"t":0,"e":"beat"}\nnope'), (e: BadStream) => e.line === 2); assert.throws(() => readBatch('{"t":-1,"e":"beat"}'), BadStream);
});

test("a broken-off stream ends where it was, without counting as a wipe", () => {
  const b = build([...START, { t: 1000, e: "pull", fight: 1, name: "Aethros", units: ["u1"] }, { t: 9000, e: "beat" }]); b.cut();
  const r = b.run(); assert.ok(!r.live && r.missing && !r.finished && !r.attempts[0].going); assert.equal(wipes(r), 0); assert.equal(oneLiner(r), "Not finished."); assert.equal(r.attempts[0].length, 8);
});

test("a fight that's over at once is no attempt", () => {
  const pull = (t: number, fight: number, name = "Aethros") => ({ t, e: "pull", fight, name, units: ["u1"] }), over = (t: number, fight: number, result = "reset") => ({ t, e: "over", fight, result, left: 90 });
  const r = build([...START, pull(1000, 1), over(3900, 1), pull(5000, 2), over(8000, 2), pull(9000, 3), pull(9500, 4), { t: 9600, e: "death", id: "p1" }, over(9900, 3), over(10_000, 4), pull(11_000, 5), over(11_500, 5, "wiped")]).run();
  assert.deepEqual(r.attempts.map((a) => [a.start, a.no]), [[5, 1], [9.5, 2], [11, 3]]); assert.deepEqual(r.deaths.map((d) => d.attempt), [1], "the death still belongs to its fight");
});

test("a live page ends up with the same run as a page opened later", () => {
  const events = stream(MADE[1], NOW), b = new RunBuilder(from);
  let page: Run | undefined, seen = 0;
  events.forEach((e, i) => { b.push(e); if (i > 40 && i % 700 === 0) { const r = bare(b.run()); page = page ? grow(page, more(r, seen)) : r; seen = r.health.length; } });
  const end = bare(b.run()), last = JSON.parse(JSON.stringify(grow(page!, more(end, seen))));
  assert.deepEqual(last, JSON.parse(JSON.stringify(end)));
});

test("every moment of every run can be drawn at every width", () => {
  for (const m of MADE) {
    const full = build(stream(m, NOW)).run();
    for (const t of [0, 60, 300, 500, 800, 1200, 1400, 1e9]) for (const w of [330, 390, 560, 728, 899, 1160]) {
      const r = runAt(full, t), svg = (hasMap(r) ? map(r, w, { selected: r.attempts.length - 1, link: () => "#" }) : "") + (r.health.length > 1 ? graph(r, w, { span: 2400 }) + graph(r, w, { plain: true, span: 3000 }) : "");
      assert.doesNotMatch(svg, /NaN|undefined|Infinity|null/, `${m.place} at ${t}, ${w} wide`);
      verdict(r); r.attempts.forEach((_, i) => assert.doesNotMatch(remark(r, i), /undefined|null|NaN/));
    }
  }
});

test("a replay never knows more than its moment", () => {
  const full = made(0), half = runAt(full, 500);
  assert.equal(half.attempts.length, 2); assert.equal(half.attempts[1].going, true); assert.equal(half.attempts[1].won, false); assert.ok(half.attempts[1].left! > 0); assert.ok(half.deaths.every((d) => d.t <= 500)); assert.equal(runAt(full, 9999), full);
  assert.deepEqual([0.5, 1, 5, 7, 20, 40, 400].map((d) => ago(NOW - d * 86_400_000, NOW)), ["today", "a day ago", "5 days ago", "a week ago", "2 weeks ago", "a month ago", "a year ago"]);
});

test("a returning player keeps their first identity even when a lookup arrived late", () => {
  const b = build(START);
  b.push({ t: 1, e: "player", id: "p2", class: "medic", who: "same-player", name: "Anonymous 482137" });
  b.push({ t: 2, e: "leave", id: "p2" });
  b.push({ t: 3, e: "guild", id: "g1", who: "guild-one", name: "Paper Tigers" });
  b.push({ t: 3, e: "player", id: "p2", class: "medic", who: "same-player", name: "Marla", guild: "g1", role: "healer" });
  b.push({ t: 3, e: "player", id: "p1", class: "warrior", who: "who-number-1", name: "Anonymous 123456" });
  assert.deepEqual(b.run().players[1], { cls: "Medic", role: "Healer", name: "Anonymous 482137" });
  assert.equal(b.run().players[0].name, "Huck");
  assert.equal(b.whos()[1].guild, undefined);
});

test("player and guild numbers", () => {
  const runs = [0, 1, 2].map(made), s = stats(runs.map((run) => ({ run, me: 0 })));
  assert.equal(s.runs, 3); assert.equal(s.finished, 3); assert.equal(s.bosses, 9); assert.equal(s.deaths, runs.reduce((n, r) => n + r.deaths.filter((d) => d.player === 0).length, 0));
  assert.ok(s.records.some((r) => r.what === "Fastest run" && r.value === "27:42")); assert.ok(s.moments.some((m) => /last one standing/.test(m)));
  assert.deepEqual(roster(runs, "Paper Tigers").map((m) => m.runs), [3, 3, 3, 3, 3]); assert.equal(stats([]).runs, 0);
  assert.equal(stats(runs.map((run) => ({ run, me: -1 }))).moments.length, 0, "no jokes about anyone on a guild's page");
});

test("what the page says is what happened", () => {
  const r = made(0); assert.deepEqual([wipes(r), wins(r)], [2, 3]); assert.equal(oneLiner(r), "Two wipes, then done.");
  assert.equal(bossNote(r.attempts.filter((a) => a.boss === "Aethros")), "First try!"); assert.equal(remark(r, 0), "41% left. Thunder Cross: three deaths. Last one standing: Huck Ironside."); assert.equal(compareTables(r, made(1))[0].rows[0].diff, "−6:28");
});

test("a world boss takes a crowd, up to the limit", () => {
  const start = (n: number): Event[] => [{ ...START[0], kind: "world_boss", place: { world: 51, name: "Kraggar the Earth-Render" } }, ...Array.from({ length: n }, (_, i): Event => ({ t: 0, e: "player", id: `p${i}`, class: "medic" }))];
  assert.equal(readBatch(start(MOST_PLAYERS).map((e) => JSON.stringify(e)).join("\n")).length, MOST_PLAYERS + 1);
  const everyone = { t: 1000, e: "health", of: Object.fromEntries(Array.from({ length: MOST_PLAYERS }, (_, i) => [`p${i}`, 50])) };
  assert.equal(readBatch(JSON.stringify(everyone)).length, 1);
  const r = build(start(MOST_PLAYERS)).run();
  assert.equal(r.players.length, MOST_PLAYERS); assert.equal(r.crowd, true);
  assert.throws(() => build(start(MOST_PLAYERS + 1)), BadStream);
  assert.equal("crowd" in build(START).run(), false);
});

test("boss loot stays on its attempt, one row per stack, even when the next pull starts", () => {
  const first = [{ ...START[0], sends: [...START[0].sends, "loot"] }, ...START.slice(1), { t: 0, e: "pull", fight: 1, name: "Aethros", units: ["u1"] }, { t: 4000, e: "over", fight: 1, result: "won", left: 0 }];
  const stack = { e: "loot", t: 4000, fight: 1, boss: "u1", drop: "d1", item: 555, count: 3 };
  const award = { e: "award", t: 6000, drop: "d1", to: "p2", count: 1 };
  const b = build([...first, stack, { ...stack, drop: "d2", to: "p1" }]), before = b.run();
  b.push({ t: 5000, e: "pull", fight: 2, name: "Again", units: ["u1"] });
  b.push(award);
  b.push({ ...award, t: 7000, to: "p1", count: 2 });
  const r = b.run(), loot = r.attempts[0].loot!;
  assert.equal(loot.length, 2);
  assert.equal(loot[0].count, 3);
  assert.deepEqual(loot[0].awards, [{ t: 6, player: 1, count: 1 }, { t: 7, player: 0, count: 2 }]);
  assert.deepEqual(loot[1].awards, [{ t: 4, player: 0, count: 3 }]);
  assert.equal(r.attempts[1].loot, undefined);
  assert.deepEqual(before.attempts[0].loot![0].awards, []);
  assert.equal(runAt(r, 3).attempts[0].loot, undefined);
  assert.equal(runAt(r, 5).attempts[0].loot![0].awards.length, 0);
  assert.equal(runAt(r, 6).attempts[0].loot![0].awards.length, 1);
  for (const line of [stack, { ...stack, drop: "d2", fight: 7 }, { ...stack, drop: "d2", boss: "p1" }, { ...award, count: 4 }, { ...award, drop: "bad" }, { ...award, to: "p9" }])
    assert.throws(() => build([...first, stack, line]), BadStream);
  assert.throws(() => build([...first, { ...stack, to: "p1" }, award]), BadStream);
  for (const line of [{ ...stack, count: 0 }, { ...stack, item: -1 }, { ...award, count: 1.5 }, { ...award, to: undefined }])
    assert.throws(() => readBatch(JSON.stringify(line)), BadStream);
});

test("a fight's blows add up to the fight", () => {
  for (const m of MADE) {
    const all = stream(m, 1.7e12), b = new RunBuilder({ realm: "R", project: "P" }); for (const e of all) b.push(e); const r = b.run();
    r.attempts.forEach((a, i) => {
      const f = new Film(b.words()); for (const e of all) if (e.t >= Math.floor(a.start * 1000) && e.t <= (a.start + a.length) * 1000 + 1) f.push(e);
      const sum = (kind: string, side: 2 | 3) => r.players.map((_, s) => f.beats.reduce((n, x) => n + (x[1] === kind && x[side] === s ? (x[5] as number) : 0), 0));
      assert.deepEqual(sum("d", 2), a.damage); assert.deepEqual(sum("h", 2), a.healing); assert.deepEqual(sum("t", 3), a.taken);
      assert.equal(f.beats.filter((x) => x[1] === "x").length, r.deaths.filter((d) => d.attempt === i).length); assert.ok(f.beats.every((x, j) => !j || x[0] >= f.beats[j - 1][0])); assert.equal(f.on, false);
    });
  }
});

test("a fight that's watched live is the same as one read later, and a new pull starts over", () => {
  const all = stream(MADE[0], 1.7e12), f = new Film(), got: unknown[] = []; let pulls = 0;
  for (const e of all) { f.push(e); if (e.e === "pull") { pulls++; got.length = 0; } got.push(...f.news()); if (e.e === "over") assert.deepEqual(got, f.beats); }
  assert.equal(pulls, 5); f.push({ t: 9e6, e: "hit", from: "p1", to: "u1", n: 5 }); assert.deepEqual(f.news(), [], "nothing between fights");
});

test("a crowd's fight keeps the few we draw, and everybody's deaths", () => {
  const f = new Film(); for (let i = 1; i <= 20; i++) f.push({ t: 0, e: "player", id: `p${i}` }); f.only = new Set([0, 1]);
  const all: Event[] = [{ t: 0, e: "pull", fight: 1, units: ["u1", "u2"] }, { t: 10, e: "hit", from: "p1", to: "u1", n: 5 }, { t: 20, e: "hit", from: "p9", to: "u1", n: 5 }, { t: 30, e: "heal", from: "p9", to: "p2", n: 7 }, { t: 40, e: "health", of: { p1: 50, p9: 60, u1: 20, u2: 70 } }, { t: 45, e: "health", of: { u2: 10 } }, { t: 50, e: "death", id: "p9", by: "u1" }, { t: 60, e: "hit", from: "u7", to: "p1", n: 3 }, { t: 70, e: "hit", from: "p1", to: "u7", n: 3, crit: true }];
  for (const e of all) f.push(e);
  assert.deepEqual(f.beats, [[0.01, "d", 0, BOSS, "", 5, 0], [0.03, "h", 8, 1, "", 7, 0], [0.04, "H", [[0, 50]], 70], [0.05, "H", [], 20], [0.05, "x", BOSS, 8, "", 0, 0], [0.06, "t", OTHER, 0, "", 3, 0], [0.07, "d", 0, OTHER, "", 3, 1]]);
});

test("roles: what the server says, otherwise what they do", () => {
  const made = (m: (typeof MADE)[number], bare = false) => { const b = new RunBuilder({ realm: "R", project: "P" }); for (const e of stream(m, 1.7e12)) { if (bare && e.e === "player") delete e.role; b.push(e); } return b.run(); };
  for (const m of MADE.slice(0, 4).concat(MADE.slice(6))) { const said = parts(made(m)), guessed = parts(made(m, true)); assert.deepEqual(guessed.map((p) => p!.role), said.map((p) => p!.role)); assert.ok(said.every((p) => !p!.guessed) && guessed.every((p) => p!.guessed)); }
  assert.deepEqual(parts({ ...made(MADE[0], true), attempts: [] }), [undefined, undefined, undefined, undefined, undefined], "nothing to go by yet"); assert.deepEqual(parts(made(MADE[4], true)), [undefined], "alone there are no roles");
  assert.deepEqual(calls(["Huck Ironside", "Medic 1", "Medic 2", "Wren"]), ["Huck", "Medic 1", "Medic 2", "Wren"]);
});

test("a replay slows down for the fights and never jumps", () => {
  for (const m of MADE) {
    const b = new RunBuilder({ realm: "R", project: "P" }); for (const e of stream(m, 1.7e12)) b.push(e); const r = b.run(), c = reel(r);
    for (let t = 0; t <= r.length; t += 3.7) assert.ok(Math.abs(c.at(c.wall(t)) - t) < 1e-6); assert.equal(c.at(0), 0); assert.equal(c.at(c.length + 99), r.length); assert.ok(c.length < r.length / 2);
    const a = r.attempts[0]; assert.ok(Math.abs(c.wall(a.start + 30) - c.wall(a.start) - 10) < 1e-6); assert.equal(showing(r, a.start - 1), -1); assert.equal(showing(r, a.start), 0); assert.equal(showing(r, a.start + a.length + 1), 0); assert.equal(showing(r, a.start + a.length + 13), -1);
  }
});

test("a table for a spreadsheet", () => {
  assert.equal(csv(["a", "b"], [{ a: 'say "hi", twice', b: -1 }, { a: "=1+1" }, { a: "-x", b: true }, { a: "two\nlines" }]), 'a,b\r\n"say ""hi"", twice",-1\r\n\'=1+1,\r\n\'-x,true\r\n"two\nlines",\r\n');
  const long = text({ summary: "S.", facts: { place: "P", gone: undefined }, lists: { health: Array.from({ length: 900 }, () => ({ at_seconds: 1 })), deaths: [{ name: "A" }], loot: [] } }, "G", "http://x/y?a=1", () => ["name", "player"]);
  assert.equal(long, "S.\n\nplace: P\nguide: G\n\n## health\n900 rows: http://x/y?a=1&format=csv&list=health\n\n## deaths\nname\nA\n");
});

test("who came to a guild's runs: the newest ones, oldest first, and nobody who was anonymous", () => {
  const at = (day: number, ...names: (string | undefined)[]) => ({ startedAt: day, players: names.map((name) => ({ cls: "Medic", name, guild: "G" })) }) as Run, l = [at(3, "Ann", "Bo"), at(2, "Ann", undefined), at(1, "Cy")];
  const x = attendance(l, "G", 2); assert.deepEqual(x.runs, [1, 0]); assert.deepEqual(x.members, [{ name: "Ann", cls: "Medic", there: [true, true] }, { name: "Bo", cls: "Medic", there: [false, true] }]); assert.deepEqual(attendance(l, "Other").members, []);
});

test("active time: three seconds from one thing to the next at most, and no ticks", () => {
  const hit = (t: number, more = {}): Event => ({ t, e: "hit", from: "p1", to: "u1", n: 10, ability: 7, ...more });
  const r = build([...START, { t: 0, e: "pull", fight: 1, units: ["u1"], name: "Aethros" }, hit(1000), hit(2000), hit(5000, { periodic: true }), hit(10_000), hit(10_000), { t: 11_000, e: "miss", from: "p1", to: "u1", ability: 7 }, { t: 12_000, e: "over", fight: 1, result: "wiped", left: 50 }]).run();
  // One second, three of the next eight, one, and one until the end.
  assert.deepEqual(r.attempts[0].active, [6, 0]);
});

test("a failed attempt can end at its second death, and a won one counts to its end", () => {
  const b = build(stream(MADE[1], NOW)), r = b.run(), curves = (i: number) => b.curves(i), all = together(r, "all")!, cut = upTo(r, "all", undefined, 2, curves)!;
  assert.ok(fell(r, "all", undefined, 2)); assert.equal(cut.attempts, all.attempts); assert.ok(cut.length < all.length && sum(cut.damage) < sum(all.damage) && sum(cut.deaths) < sum(all.deaths));
  // The same from the events themselves.
  const want = r.attempts.map((a, i) => { const d = r.deaths.filter((x) => x.attempt === i), step = b.curves(i)!.step; return a.won || a.reset || d.length < 2 ? Infinity : a.start + (Math.floor((d[1].t - a.start) / step) + 1) * step; }), players = new Set(r.players.map((_, i) => `p${i + 1}`));
  const damage = stream(MADE[1], NOW).filter((e) => { const i = r.attempts.findIndex((a) => e.t / 1000 >= a.start && e.t / 1000 <= a.start + a.length); return e.e === "hit" && players.has(e.from) && !players.has(e.to) && i >= 0 && e.t / 1000 < want[i]; }); assert.equal(sum(cut.damage), sum(damage.map((e) => e.n)));
  assert.equal(upTo(r, "won", undefined, 1, curves)!.length, together(r, "won")!.length); assert.equal(upTo(r, "all", undefined, 1, () => undefined), undefined, "without graphs nothing is guessed");
});
