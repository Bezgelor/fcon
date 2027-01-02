import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";

const file = (n: string) => readFileSync(new URL(`../../protocol/${n}`, import.meta.url), "utf8");
const schema = JSON.parse(file("schema.json")), valid = new Ajv2020({ strict: true, strictRequired: false, strictTypes: false }).compile(schema), events: any[] = file("example.ndjson").trimEnd().split("\n").map((l) => JSON.parse(l));

test("the example run follows the protocol", () => {
  for (const e of events) assert.ok(valid(e), `${JSON.stringify(e)}: ${JSON.stringify(valid.errors)}`);
  // What a schema for single lines can't say.
  const known = new Set<string>(), abilities = new Set<number>(), fights = new Set<number>();
  let last = 0;
  events.forEach((e, i) => {
    assert.ok(e.t >= last, "time never goes down"); last = e.t;
    assert.equal(e.e === "run", i === 0); assert.equal(e.e === "end", i === events.length - 1);
    if (["player", "guild", "unit"].includes(e.e)) known.add(e.id);
    if (e.e === "ability") abilities.add(e.id); else if (e.ability !== undefined) assert.ok(abilities.has(e.ability));
    for (const id of [e.from, e.to, e.by, e.guild, ...(e.units ?? []), ...Object.keys(e.of ?? {}), ...(["death", "alive", "leave"].includes(e.e) ? [e.id] : [])]) if (id !== undefined) assert.ok(known.has(id), `${id} is introduced first`);
    if (e.e === "pull") fights.add(e.fight);
    if (e.e === "over") assert.ok(fights.delete(e.fight));
  });
  assert.equal(fights.size, 0);
});
test("the document, the schema, and the example know the same kinds and fields", () => {
  const text = file("README.md"), rows = new Map([...text.matchAll(/^\| `([a-z_]+)` \| ([^|]*)/gm)].map((m) => [m[1], m[2]]));
  const kinds = schema.allOf.map((r: any) => r.if.properties.e.const) as string[];
  assert.deepEqual([...rows.keys()].sort(), [...kinds].sort());
  for (const k of kinds) for (const f of Object.keys(schema.$defs[k].properties)) if (f !== "t" && f !== "e") assert.ok(rows.get(k)!.includes("`" + f + "`"), `${k}.${f} is documented`);
  const shown = new Set(events.map((e) => e.e)); assert.deepEqual(kinds.filter((k) => !shown.has(k)), ["leave"]);
});
test("wrong events are refused, unknown ones are not", () => {
  const no = (e: unknown) => assert.equal(valid(e), false, JSON.stringify(e));
  no({ e: "beat" }); no({ t: -1, e: "beat" }); no({ t: 1.5, e: "beat" }); no({ t: 5, e: "hit", to: "u9" }); no({ t: 5, e: "hit", to: "u9", n: -4 }); no({ t: 5, e: "health", of: { p1: 101 } });
  no({ t: 5, e: "player", id: "p1", class: "wizard" }); no({ t: 5, e: "player", id: "p1", class: "medic", name: "Nobody Can Remove Me" }); no({ t: 5, e: "player", id: "p 1", class: "medic" }); no({ t: 5, e: "unit", id: "u1", name: "Bad\nname" }); no({ ...events[0], started: "yesterday" }); no({ ...events[0], t: 9 });
  assert.ok(valid({ t: 5, e: "x_dance", moves: 3 })); assert.ok(valid({ t: 5, e: "hit", to: "u9", n: 4, x_combo: 2 }));
});
