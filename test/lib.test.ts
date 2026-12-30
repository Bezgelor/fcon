import assert from "node:assert/strict";
import { test } from "node:test";
import { graph } from "../src/lib/graph.ts";
import { hasMap, map } from "../src/lib/map.ts";
import { BadRecording, markedLines, readRecording } from "../src/lib/read.ts";
import { clock, compareTables, killers, labels, remark, verdict, wipes } from "../src/lib/words.ts";
import { MADE, record } from "../src/server/sample.ts";

const NOW = Date.UTC(2026, 11, 30), text = record(MADE[0], NOW), run = readRecording(text), lines = text.trimEnd().split("\n");
const head = ["0|100|RUN|1|Realm|Somewhere|1767000000000", "1|100|PLAYER|0|Warrior|Tank|1|Me", "2|100|PLAYER|1|Medic|Healer|0", "3|100|BOSS|7|Big One"];
const make = (...rest: string[]) => [...head, ...rest].join("\n");
const refuses = (t: string, why: RegExp) => assert.throws(() => readRecording(t), (e) => e instanceof BadRecording && why.test(e.message));

test("a whole run is read back exactly as it happened", () => {
  assert.equal(clock(run.length), "27:42");
  assert.equal(run.deaths.length, 15);
  assert.deepEqual(run.attempts.map((a) => [a.boss, a.no, a.won, a.left, clock(a.length)]), [
    ["Blade-Wind the Invoker", 1, false, 41, "2:11"], ["Blade-Wind the Invoker", 2, true, 0, "3:48"], ["Aethros", 1, true, 0, "4:36"], ["Stormtalon", 1, false, 58, "2:01"], ["Stormtalon", 2, true, 0, "4:49"]]);
  assert.deepEqual(killers(run).map((k) => [k.by, k.n]), [["Blade-Wind the Invoker", 6], ["Stormtalon", 6], ["Aethros", 2], ["The ground", 1]]);
  assert.deepEqual(verdict(run), ["Two wipes, three bosses down.", "Look out for Thunder Cross and Static Wave: four deaths each."]);
  assert.equal(remark(run, 0), "41% left. Thunder Cross: three deaths. You were the last one standing.");
  assert.equal(run.deaths.find((d) => d.by === "The ground")?.cause, "Fell 61 meters");
  assert.equal(wipes(run), 2);
});
test("damage adds up to the health the boss lost", () => {
  const lost = 310_000 * 0.59, got = run.attempts[0].damage.reduce((a, b) => a + b);
  assert.ok(Math.abs(got / lost - 1) < 0.05, `${got} of ${lost}`);
});
test("names: only the player's own, everyone else by class", () => {
  assert.deepEqual(labels(run), ["Huck Ironside", "Medic", "Spellslinger", "Stalker", "Esper"]);
  assert.deepEqual(labels({ ...run, players: [{ cls: "Medic", role: "Healer", self: true }, { cls: "Medic", role: "Damage", self: false }] }), ["Medic 1", "Medic 2"]);
  refuses(make().replace("Healer|0", "Healer|0|Somebody Else"), /Another player's name/);
});
test("the cause of a death is the last hit before it, or not known", () => {
  const r = readRecording(make("4|1000|HP|100,100", "5|2000|HIT|0|Big One|Slam|50", "6|3000|HIT|0|Big One|Bite|50", "7|3100|DEAD|0", "8|30000|HIT|1|Big One|Slam|5", "9|45000|DEAD|1", "10|46000|DEAD|0", "11|46300|HIT|0|Small One|Late Hit|9", "12|50000|HP|0,0", "13|50000|END|0"));
  assert.deepEqual(r.deaths.map((d) => [d.cause, d.by, d.attempt]), [["Bite", "Big One", -1], ["Not known", "Not known", -1], ["Late Hit", "Small One", -1]]);
  assert.equal(r.finished, false);
});
test("a player who joins late still gets totals", () => {
  const r = readRecording(make("4|1000|HP|100,100", "5|2000|PULL|7", "6|2500|PLAYER|2|Esper|Damage|0", "7|3000|DMG|2|7|40", "8|4000|OVER|7|1|0", "9|5000|HP|90,90,90", "10|6000|END|1"));
  assert.deepEqual(r.attempts[0].damage, [0, 0, 40]); assert.deepEqual(r.attempts[0].healing, [0, 0, 0]);
});
test("broken or hostile recordings are refused with a reason", () => {
  const ok = ["4|1000|HP|100,100", "5|2000|HP|100,100", "6|3000|END|1"];
  assert.ok(readRecording(make(...ok)));
  refuses("", /empty/); refuses("hello", /line number/); refuses(lines.slice(0, -1).join("\n"), /before the end/);
  refuses([...lines.slice(0, 50), ...lines.slice(51)].join("\n"), /missing/);
  refuses(make("4|50|HP|100,100"), /backward/); refuses(make("4|1000|HP|100"), /missing for a player/); refuses(make("4|1000|HP|100,101"), /health/);
  refuses(make("4|1000|DEAD|5"), /no such player/); refuses(make("4|1000|PULL|8"), /no such boss/); refuses(make("4|1000|CHAT|hello"), /isn't known/);
  refuses(make(...ok, "7|3000|DEAD|0"), /follows the end/); refuses(make("4|1000|PULL|7", "5|2000|PULL|7"), /inside another/);
  refuses(make(...ok).replace("Big One", "<script>alert(1)</script>"), /boss/); refuses(make(...ok).replace("|Me", "|<b>Me</b>"), /name/);
  refuses(make("4|1000|HP|1e2,100"), /health/); refuses(make("4|1000|DMG|0|7|-5"), /damage/); refuses(make("4|99999999999|HP|1,1"), /six hours/);
});
test("only the addon's own lines leave the chat file", () => {
  const chat = ["[12/30/2026 8:12:11 PM]Combat.(24, 0) <-: ~FC1~|0|100|RUN|1|R|P|1", "[12/30/2026 8:12:12 PM]Say.(0, 0) <-: my password is hunter2", "[12/30/2026 8:12:13 PM]Say.(0, 0) <-: ~FC1~|1|100|END|1", "[12/30/2026 8:12:14 PM]Combat.(24, 0) <-: You said ~FC1~|1|100|END|1", "~FC1~|1|100|END|1"];
  assert.deepEqual(markedLines(chat.join("\r\n")), ["0|100|RUN|1|R|P|1"]);
});
test("every sample draws at every width, without a broken number", () => {
  for (const m of MADE) {
    const r = readRecording(record(m, NOW));
    for (const w of [320, 374, 560, 700, 899, 900, 1214]) for (const svg of [graph(r, w, { selected: 0 }), graph(r, w, { plain: true, span: 4000, height: 170 }), ...(hasMap(r) ? [map(r, w, { selected: 1, link: (i) => `?a=${i}` })] : [])]) assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  }
  assert.equal(hasMap(readRecording(record(MADE[4], NOW))), false);
});
test("comparing a run with itself finds no difference", () => {
  assert.ok(compareTables(run, run).flatMap((t) => t.rows).every((r) => r.diff === "Same" && r.better === 0));
});
