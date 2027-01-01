import { readFileSync } from "node:fs";

/** One version in CHANGELOG.md: "## 1.2.3 (January 1, 2027)", a line that sums it up, and a list. */
export interface Note { version: string; date: string; heading: string; changes: string[] }
export function readNotes(text: string): Note[] {
  return text.split(/^## /m).slice(1).map((part) => {
    const [top, ...rest] = part.split("\n"), m = /^(\d+\.\d+\.\d+) \((.+)\)$/.exec(top.trim());
    if (!m) throw new Error(`CHANGELOG.md: "${top}" has to look like "1.2.3 (January 1, 2027)".`);
    const lines = rest.map((l) => l.trim()).filter(Boolean);
    return { version: m[1], date: m[2], heading: lines.find((l) => !l.startsWith("- ")) ?? "", changes: lines.filter((l) => l.startsWith("- ")).map((l) => l.slice(2)) };
  });
}
const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
export const notes = readNotes(read("CHANGELOG.md"));
export const version: string = JSON.parse(read("package.json")).version;
export const SOURCE = "https://github.com/Bezgelor/fcon";
