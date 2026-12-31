import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { BadStream, type Event } from "../lib/build.ts";

/** The published definition is the check, so what's documented and what's accepted can't drift apart. */
const valid = new Ajv2020({ strict: true, strictRequired: false, strictTypes: false }).compile<Event>(JSON.parse(readFileSync(new URL("../../../protocol/schema.json", import.meta.url), "utf8")));

export function readBatch(text: string): Event[] {
  return text.split("\n").flatMap((line, i) => {
    if (!line.trim()) return [];
    let e: unknown;
    try { e = JSON.parse(line); } catch { throw wrong(i, "This isn't JSON."); }
    if (!valid(e)) { const w = valid.errors!.find((x) => x.keyword !== "if") ?? valid.errors![0]; throw wrong(i, `${w.instancePath ? w.instancePath.slice(1).replaceAll("/", ".") + " " : ""}${w.message}.`); }
    return [e];
  });
}
export const wrong = (line: number, why: string): BadStream => Object.assign(new BadStream(why), { line: line + 1 });
