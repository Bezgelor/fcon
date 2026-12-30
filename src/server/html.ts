import { esc } from "../lib/pencil.ts";

/** HTML that's safe to put in a page. Everything else is escaped. */
export class Html { readonly text: string; constructor(text: string) { this.text = text; } }
export const raw = (s: string) => new Html(s);
type Part = Html | string | number | false | null | undefined | Part[];
const show = (p: Part): string => (p instanceof Html ? p.text : Array.isArray(p) ? p.map(show).join("") : p === false || p == null ? "" : esc(p));
export const html = (s: TemplateStringsArray, ...parts: Part[]): Html => new Html(s.reduce((a, t, i) => a + show(parts[i - 1]) + t));
/** Data for the browser's drawing code. */
export const data = (id: string, v: unknown): Html => raw(`<script type="application/json" id="${id}">${JSON.stringify(v).replace(/</g, "\\u003c")}</script>`);
