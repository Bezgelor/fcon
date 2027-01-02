import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { bossPanel, bossSmall, figure, sign, star } from "../lib/doodles.ts";
import { besideAbilities, besideRows, called, type Both, type Side } from "../lib/beside.ts";
import { OVER, rates, type Curves, type Over } from "../lib/curves.ts";
import { cast, parts, SHOWN } from "../lib/fight.ts";
import { hasGraph } from "../lib/graph.ts";
import { hasMap } from "../lib/map.ts";
import { inside, openFor } from "../lib/openings.ts";
import { filters, shaky, smallArrow, stroke } from "../lib/pencil.ts";
import { ahead, FEW, type Kind } from "../lib/marks.ts";
import { attendance, bests, roster, stats, type Seen, type Stats } from "../lib/stats.ts";
import { count, fell, shareOn, single, together, WHICH, type Sum, type Which } from "../lib/sums.ts";
import { bossesOf, clock, compareLine, compareTables, groupSize, killers, labels, oneLiner, outcome, plural, remark, short, shortName, verdict, whole, wipes } from "../lib/words.ts";
import { GROUND, UNKNOWN, type Attempt, type Gave, type Held, type Moment, type Run } from "../lib/types.ts";
import type { Group, Listed, One, Row, Same, Spread, Standing } from "./db.ts";
import { addressOf, ADDRESSES, FIELDS, FORMATS, LISTS, RULES_OF_DATA } from "./guide.ts";
import { KINDS, type Ask, type Found } from "./events.ts";
import { data, html, raw, type Html } from "./html.ts";
import type { Now } from "./live.ts";
import { SOURCE, version, type Note } from "./notes.ts";

/** Changes with the styles, so a new version never shows up in the old ones. */
const look = createHash("sha256").update(readFileSync(new URL("../../../public/site.css", import.meta.url))).digest("hex").slice(0, 8);

export interface View { zone: string }
export type Full = Row & { run: Run };

const day = (ms: number, zone: string) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: zone });
const shortDay = (ms: number, zone: string) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: zone });
const hour = (ms: number, zone: string) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }) + (zone === "UTC" ? " UTC" : "");
export const serverName = (r: Run) => `${r.realm} ${r.version}`;
const deaths = (r: Run) => `${r.deaths.length} ${plural(r.deaths.length, "death")}`;
const tape = (t: string) => html`<h2 class="tape">${t}</h2>`;
const little = (a: Attempt, i: number) => html`<span class="${a.going ? "going" : ""}">${raw(smallArrow(a.won || !!a.going, i))}</span>`;
const strip = (r: Run) => r.attempts.slice(0, 24).map(little);
const pencilBar = (share: number, text: string, seed: number, color = "", unit = "") => html`<div data-draw="bar" data-share="${share.toFixed(4)}" data-text="${text}" data-seed="${seed}" data-color="${color}" data-unit="${unit}"></div>`;
const table = (left: string, heads: string[], rows: (string | number | Html)[][]) => html`<table class="${left}"><tr>${heads.map((h) => html`<th>${h}</th>`)}</tr>${rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</table>`;
const liveTag = html`<b class="now">Live</b>`;

interface Page { title: string; tab?: "runs" | "rankings" | "how" | "notes" | "data"; hero: Html; sample?: boolean; api?: string; /** More files than the page's own lists. */ files?: [name: string, href: string][]; main?: Html }
export function page(v: View, o: Page, body: Html): string {
  const tab = (id: string, href: string, t: string) => html`<a href="${href}"${o.tab === id ? raw(' aria-current="page"') : ""}>${t}</a>`;
  return html`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${o.title}</title>
<link rel="stylesheet" href="/site.css?${look}"><link rel="icon" href="/icon.svg"><script type="module" src="/js/client/main.js"></script></head>
<body data-zone="${v.zone}">${raw(filters)}<div class="page">
<header class="paint">${raw(star)}<div class="wrap"><nav class="top" aria-label="Main"><a class="br s" href="/">FCON</a>${tab("runs", "/", "Runs")}${tab("rankings", "/rankings", "Rankings")}${tab("how", "/how", "How it works")}</nav>${o.hero}</div></header>
${o.sample ? html`<p class="wrap samplenote">Sample. Every player and number here is made up.</p>` : ""}<main${o.main ?? ""}>${body}${o.api ? take(o.api, o.title, o.files) : ""}</main>
<footer class="wrap foot"><div class="links"><a class="ver" href="/release-notes"${o.tab === "notes" ? raw(' aria-current="page"') : ""}><span>FCON ${version}</span> Release notes</a><a href="/data"${o.tab === "data" ? raw(' aria-current="page"') : ""}>Data for other tools</a></div><p>FCON is made by players. It isn't connected to NCSOFT or Carbine Studios.</p><a class="git" href="${SOURCE}" title="FCON on GitHub" aria-label="FCON on GitHub">${raw(github)}</a></footer></div></body></html>`.text;
}
/** Everything on the page, to take along. */
function take(api: string, title: string, files: [string, string][] = []): Html {
  const ask = (q: string) => api.replace(/\?$/, "") + (/\?./.test(api) ? "&" : "?") + q, file = "fcon-" + title.replace(/ · FCON$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").replace(/^fcon$/, "runs");
  return html`<div class="wrap"><details class="take"><summary>Download or copy these numbers</summary><div class="row"><a class="act ln" href="${api}" download="${file}.json">Everything (JSON)</a><button type="button" class="act ln" data-copy="${ask("format=text")}">Copy as text</button></div>
<p>Tables for a spreadsheet (CSV):</p><ul>${[...(addressOf(api)?.lists ?? []).map((l): [string, string] => [LISTS[l][0], ask(`format=csv&list=${l}`)]), ...files].map(([name, href]) => html`<li><a href="${href}" download>${name}</a></li>`)}</ul><p class="tight"><a href="/data">What the fields mean, and how other tools can read this</a></p></details></div>`;
}
const github = `<svg viewBox="0 0 98 96" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M41.4395 69.3848C28.8066 67.8535 19.9062 58.7617 19.9062 46.9902C19.9062 42.2051 21.6289 37.0371 24.5 33.5918C23.2559 30.4336 23.4473 23.7344 24.8828 20.959C28.7109 20.4805 33.8789 22.4902 36.9414 25.2656C40.5781 24.1172 44.4062 23.543 49.0957 23.543C53.7852 23.543 57.6133 24.1172 61.0586 25.1699C64.0254 22.4902 69.2891 20.4805 73.1172 20.959C74.457 23.543 74.6484 30.2422 73.4043 33.4961C76.4668 37.1328 78.0937 42.0137 78.0937 46.9902C78.0937 58.7617 69.1934 67.6621 56.3691 69.2891C59.623 71.3945 61.8242 75.9883 61.8242 81.252L61.8242 91.2051C61.8242 94.0762 64.2168 95.7031 67.0879 94.5547C84.4102 87.9512 98 70.6289 98 49.1914C98 22.1074 75.9883 6.69539e-07 48.9043 4.309e-07C21.8203 1.92261e-07 -1.9479e-07 22.1074 -4.3343e-07 49.1914C-6.20631e-07 70.4375 13.4941 88.0469 31.6777 94.6504C34.2617 95.6074 36.75 93.8848 36.75 91.3008L36.75 83.6445C35.4102 84.2188 33.6875 84.6016 32.1562 84.6016C25.8398 84.6016 22.1074 81.1563 19.4277 74.7441C18.375 72.1602 17.2266 70.6289 15.0254 70.3418C13.877 70.2461 13.4941 69.7676 13.4941 69.1934C13.4941 68.0449 15.4082 67.1836 17.3223 67.1836C20.0977 67.1836 22.4902 68.9063 24.9785 72.4473C26.8926 75.2227 28.9023 76.4668 31.2949 76.4668C33.6875 76.4668 35.2187 75.6055 37.4199 73.4043C39.0469 71.7773 40.291 70.3418 41.4395 69.3848Z"/></svg>`;
const plainHero = (h: string, p: Html | string = "", stat: Html | "" | undefined = "") => html`<section class="mast"><div><h1 class="s">${h}</h1>${p ? html`<p>${p}</p>` : ""}</div>${stat ?? ""}</section>`;
export const message = (v: View, title: string, text: string) => page(v, { title: `${title} · FCON`, hero: plainHero(title) }, html`<div class="wrap sec"><p class="lead">${text}</p><p class="gap"><a class="act ln" href="/">Back to the runs</a></p></div>`);

function runRow(s: Full, v: View): Html {
  const r = s.run;
  return html`<a class="op" href="/run/${s.address}"><span><b>${r.place}</b><small>${groupSize(r.players.length)}, ${serverName(r)}</small></span><span class="st wx">${strip(r)}</span><span class="h wx">${oneLiner(r)}</span><span class="r tn">${r.live ? html`${liveTag} ` : ""}${clock(r.length)}<small>${deaths(r)}</small><small>${shortDay(r.startedAt, v.zone)}</small></span></a>`;
}

/** The map, or for places nobody has drawn yet, the health graph alone. */
function sheet(r: Run, o: { link?: boolean; href?: string; selected?: number; graph: boolean; tag?: Html }): Html {
  const [a, b] = verdict(r), mapped = hasMap(r), attrs = html`data-selected="${o.selected ?? -1}" data-link="${o.link ? 1 : ""}"`, drawn = o.graph || !mapped;
  // A fight that's going on plays in place of the map (src/client/fight.ts).
  const top = html`<p class="verd h wx" data-verdict>${a}<span>${b}</span></p>${mapped ? html`<div data-draw="map" class="mapbox" ${attrs}></div>` : ""}`;
  return html`<div class="sheet${mapped ? "" : " flat"}">${o.tag ?? ""}<div class="fv" data-stage hidden></div>${o.href ? html`<a class="cover" href="${o.href}" aria-label="Watch this run of ${r.place}">${top}</a>` : html`<div class="cover">${top}</div>`}${drawn ? html`<div class="graph">${o.graph ? tape(r.players.length === 1 ? "How the player held up" : r.crowd ? "How everyone held up" : "How the group held up") : ""}${hasGraph(r) || r.live ? html`<div data-draw="graph" class="graphbox" ${attrs}></div>` : html`<p class="note tight pad">Health: not recorded by this server.</p>`}</div>` : ""}</div>`;
}

export function home(v: View, now: Now, runs: Full[], sampleLive: boolean): string {
  const open = now.address ? html` <a href="/run/${now.address}">Open this run</a>` : "", tag = now.kind === "live" ? html`<p class="tag">${liveTag} ${now.run.place}${open}</p>` : html`<p class="tag"><b>${now.kind === "replay" ? `Replay · ${now.when}` : "Sample"}</b> ${now.run.place}${now.kind === "sample" ? ", a made-up run" : ""}${open}</p>`, view = sheet(now.run, { graph: false, tag, href: now.address && `/run/${now.address}` });
  return page(v, { title: "FCON", tab: "runs", api: "/api/v1/runs", sample: (sampleLive || runs.length > 0) && runs.every((s) => s.sample), main: html` data-now="${now.kind}" data-feature="${now.address ?? ""}" data-playing="${now.playing ?? ""}" data-at="${now.at.toFixed(1)}" data-speed="${now.speed}"${now.kind === "live" ? html` data-live="/api/v1/runs/${now.address}/live"` : ""}`,
    hero: html`<section class="hero"><h1 class="s"><span>Do or die.</span> <span>Then see what happened.</span></h1><div><p>FCON draws every dungeon, expedition, and world boss fight on one map, while it's being played: each attempt, each death, and what caused it.</p><a class="act" href="/how">How it works</a></div></section>` },
    html`${view}${data("run", now.run)}
<div class="wrap sec">${tape("Public runs")}
${runs.map((s) => runRow(s, v))}${runs.length ? html`<p class="note">A shaded arrow is a boss defeated, and a hollow arrow against a red line is a failed attempt. Runs on different servers or versions share this list, but they're never ranked against each other.</p>` : html`<p class="note">No public runs yet. A run is private until its group makes it public.</p>`}</div>`);
}

/** The first names of a long list, and how many more there are. */
const some = (l: string[], n = 8) => (l.length > n + 1 ? `${l.slice(0, n).join(", ")}, and ${l.length - n} others` : l.join(", "));
const killed = (list: { by: string; n: number; who?: string }[]) => html`<div class="kls">${list.map((k) => html`<div class="kl">${raw(bossSmall(k.by))}<div><b>${k.by}</b><div data-draw="tally" data-n="${k.n}"></div>${k.who ? html`<small>${k.who}</small>` : ""}</div></div>`)}</div>`;

function bossLoot(a: Attempt, who: (i: number) => string): Html | false {
  if (!a.loot?.length) return false;
  const rows = a.loot.map((d) => {
    const left = d.count - d.awards.reduce((n, w) => n + w.count, 0);
    const portion = (label: string, n: number) => n === d.count ? label : `${label} × ${whole(n)}`;
    const recipients = d.awards.map((w) => portion(who(w.player), w.count));
    if (left) recipients.push(portion("Unknown", left));
    const item = d.name ? `${d.name} (#${d.item})` : `Item #${d.item}`;
    return [d.boss === a.boss ? item : `${item} · ${d.boss}`, whole(d.count), recipients.join(", ")];
  });
  return html`<div class="nums loot"><h3>Boss loot</h3>${table("left", ["Item", "Quantity", "Recipient"], rows)}</div>`;
}

/** Who did how much to whom. Six columns at most, and the rest together. */
function grid(title: string, r: Run, rows: { player: number; total: number; over: number; col: string }[], who: (i: number) => string): Html {
  const cols = new Map<string, number>(), cells = new Map<string, number>(), lost = new Map<number, number>();
  for (const x of rows) cols.set(x.col, (cols.get(x.col) ?? 0) + x.total);
  const top = [...cols].sort((a, b) => b[1] - a[1]).map((c) => c[0]), heads = top.length > 7 ? top.slice(0, 6) : top, more = top.length - heads.length, rest = `${more} others`;
  for (const x of rows) { const k = `${x.player}|${heads.includes(x.col) ? x.col : rest}`; cells.set(k, (cells.get(k) ?? 0) + x.total); lost.set(x.player, (lost.get(x.player) ?? 0) + x.over); }
  const all = more ? [...heads, rest] : heads, did = r.players.map((_, i) => i).filter((i) => lost.has(i)), row = (i: number) => all.map((c) => cells.get(`${i}|${c}`) ?? 0), total = (i: number) => row(i).reduce((a, b) => a + b, 0);
  const wasted = [...lost.values()].some(Boolean);
  return html`<h3>${title}</h3>${table("", ["Player", ...all, ...(wasted ? ["Too much"] : [])], did.sort((a, b) => total(b) - total(a)).map((i) => { const l = lost.get(i)!, t = total(i); return [who(i), ...row(i).map((n) => (n ? whole(n) : "")), ...(wasted ? [l ? `${whole(l)}, ${Math.round((100 * l) / (t + l))}%` : ""] : [])]; }))}`;
}
/** The tables for one attempt, or for several added up. */
function exact(r: Run, x: Sum, who: (i: number) => string): Html {
  const heals = r.sends.includes("heal"), hits = r.sends.includes("hit"), num = (yes: boolean, n: number) => (yes ? whole(n) : "Not recorded"), sec = Math.max(1, x.length), sum = (l: number[]) => l.reduce((a, b) => a + b, 0), d = x.detail;
  const hurt = d?.to?.filter((t) => !t.heal) ?? [], healed = d?.to?.filter((t) => t.heal) ?? [], adds = hurt.some((t) => !t.boss) && hurt.some((t) => t.boss), boss = (i?: number) => sum(hurt.filter((t) => t.boss && (i === undefined || t.player === i)).map((t) => t.total));
  const active = (l: number) => `${Math.round((100 * Math.min(l, sec)) / sec)}%`, line = (name: string, dmg: number, b: number, heal: number, took: number, dead: number, busy: number) => [name, num(hits, dmg), ...(adds ? [whole(b)] : []), hits ? whole(dmg / sec) : "", num(heals, heal), heals ? whole(heal / sec) : "", num(hits, took), ...(x.active ? [active(busy)] : []), dead];
  const multi = d?.did.some((u) => u.multis), missed = d?.did.some((u) => u.missed);
  return html`${table("", ["Player", "Damage", ...(adds ? ["on the boss"] : []), "per sec.", "Healing", "per sec.", "Taken", ...(x.active ? ["Active"] : []), "Deaths"], [...r.players.map((_, i) => line(who(i), x.damage[i], boss(i), x.healing[i], x.taken[i], x.deaths[i], x.active?.[i] ?? 0)), ...(r.players.length === 1 ? [] : [line(r.crowd ? "Everyone" : "Group", sum(x.damage), boss(), sum(x.healing), sum(x.taken), sum(x.deaths), sum(x.active ?? []) / r.players.length)])])}${x.active ? html`<p class="note tight">Active: how much of the fight somebody was doing something, with at most three seconds from one hit, heal, miss, or interrupt to the next. Effects that go on by themselves don't count.</p>` : ""}
${new Set(hurt.map((t) => t.to)).size > 1 ? grid("Damage by target", r, hurt.map((t) => ({ ...t, col: t.to ?? UNKNOWN })), who) : ""}
${healed.length && r.players.length > 1 ? grid("Who healed whom", r, healed.map((t) => ({ ...t, col: who(t.ally!) })), who) : ""}
${d?.did.length ? html`<h3>What everyone did</h3>${table("left2", ["Player", "Ability", "Total", "Uses", "Average", "Critical", ...(multi ? ["Multi-hit"] : []), "Biggest", ...(missed ? ["Missed"] : []), "Too much"], d.did.map((u) => { const share = (n = 0) => (u.n ? `${Math.round((100 * n) / u.n)}%` : ""); return [who(u.player), u.ability + (u.heal ? ", healing" : ""), whole(u.total), u.n, u.n ? whole(u.total / u.n) : "", share(u.crits), ...(multi ? [share(u.multis)] : []), whole(u.most), ...(missed ? [u.missed || ""] : []), whole(u.over)]; }))}` : ""}
${d?.took.length ? html`<h3>What hit whom</h3>${table("left2", ["Player", "Ability", "Total", "Hits", "Average", "Biggest", "Shielded", "Missed"], d.took.map((u) => [who(u.player), `${u.ability}, ${u.by}`, whole(u.total), u.n, u.n ? whole(u.total / u.n) : "", whole(u.most), whole(u.stopped), u.missed]))}` : ""}
${d?.stops?.length ? html`<h3>Interrupts</h3>${table("left2", ["Player", "Interrupted", "Times"], d.stops.map((y) => [who(y.player), `${y.ability}, ${y.of}`, y.n]))}` : ""}
${openings(r, x, who)}
${d?.held ? buffs(r, x, who) : ""}`;
}
/** Moments of Opportunity, what everyone made of them, and who broke the armor before. */
function openings(r: Run, x: Sum, who: (i: number) => string): Html | "" {
  const { moments, broke = [] } = x.detail ?? {}, sum = (l: number[]) => l.reduce((a, b) => a + b, 0), rate = (n: number, s: number) => (s >= 0.1 ? whole(n / s) : ""), lacks = [...(r.sends.includes("moment") ? [] : ["Moments of Opportunity"]), ...(r.sends.includes("armor") ? [] : ["interrupt armor"])], hits = r.sends.includes("hit"), open = openFor(moments ?? []);
  const at = (m: Moment) => { const n = m.attempt ?? 0, a = r.attempts[n]; return a ? html`${x.attempts > 1 ? `${n + 1}. ${shortName(a.boss)}, ` : ""}<a href="?attempt=${n + 1}&from=${Math.floor(m.t)}&to=${Math.max(Math.floor(m.t) + 1, Math.ceil(m.t + m.length))}#attempts">${clock(m.t)}</a>` : clock(m.t); };
  const table1 = !moments ? "" : !moments.length ? html`<h3>Moments of Opportunity</h3><p class="note tight">None.</p>` : html`<h3>Moments of Opportunity, ${open < 60 ? `${open.toFixed(1)} seconds` : clock(open)} in all</h3>${table("left2", ["Pull +", "Opened by", ...(hits ? ["Damage to the boss", "per sec."] : []), "Seconds"], moments.map((m) => [at(m), `${m.by === undefined ? UNKNOWN : who(m.by)}${m.cast ? `, ${m.cast}` : ""}${shortName(m.to) !== shortName(r.attempts[m.attempt ?? 0]?.boss ?? m.to) ? `, ${shortName(m.to)}` : ""}`, ...(hits ? [whole(sum(m.damage)), rate(sum(m.damage), m.length)] : []), m.length.toFixed(1)]))}`;
  const both = moments?.length && hits ? inside(moments, x.damage, x.length) : undefined, line = (name: string, p: { moment: number; other: number }) => [name, whole(p.moment), rate(p.moment, both!.time), whole(p.other), rate(p.other, both!.rest), p.moment + p.other ? `${Math.round((100 * p.moment) / (p.moment + p.other))}%` : ""];
  const table2 = both ? html`<h3>Damage inside and outside the moments</h3>${table("", ["Player", "Inside", "per sec.", "Outside", "per sec.", "Share inside"], [...both.players.map((p, i) => [p, i] as const).sort((a, b) => b[0].moment - a[0].moment).map(([p, i]) => line(who(i), p)), ...(r.players.length > 1 ? [line(r.crowd ? "Everyone" : "Group", { moment: sum(both.players.map((p) => p.moment)), other: sum(both.players.map((p) => p.other)) })] : [])])}<p class="note tight">Inside is damage to the boss while it was open, which was ${Math.round((100 * both.time) / Math.max(0.1, x.length))}% of the time. Everything else is outside.</p>` : "";
  return html`${table1}${table2}${broke.length ? html`<h3>Interrupt armor broken</h3>${table("", ["Player", "Points"], broke.map((b) => [who(b.player), b.n]))}` : ""}${lacks.length ? html`<p class="note tight">Not recorded by this server: ${lacks.join(" and ")}.</p>` : ""}`;
}
/** Who had which buff and debuff, and for how much of the time. */
function buffs(r: Run, x: Sum, who: (i: number) => string): Html {
  const { held = [], gave = [], dispels = [] } = x.detail!, much = (h: { time: number }) => { const n = 100 * shareOn(h, x.length); return n > 0 && n < 1 ? "under 1%" : `${Math.round(n)}%`; }, small = r.players.length <= 8;
  const given = (l: Gave[], name: (g: Gave) => string) => some(l.map((g) => `${name(g)} ${much(g)}`), small ? 8 : 3);
  const players = (harmful: boolean): Html | "" => {
    const l = held.filter((h) => h.player !== undefined && !!h.harmful === harmful), rows = new Map<string, Held[]>(), word = harmful ? "Debuff" : "Buff";
    for (const h of l) rows.set(h.ability, [...(rows.get(h.ability) ?? []), h]);
    const all = (h: Held[]) => h.reduce((n, q) => n + q.time, 0), sorted = [...rows].sort((a, b) => all(b[1]) - all(a[1])), times = (h: Held[]) => h.reduce((n, q) => n + q.n, 0);
    return l.length ? html`<h3>${word}s on the ${small && r.players.length > 1 ? "group" : plural(r.players.length, "player")}, share of the time</h3>${small ? table("", [word, ...r.players.map((_, i) => who(i)), "Times"], sorted.map(([name, h]) => [name, ...r.players.map((_, i) => { const own = h.find((q) => q.player === i); return own ? much(own) : ""; }), times(h)])) : table("", [word, "Players", "Each of them, on average", "Times"], sorted.map(([name, h]) => [name, h.length, much({ time: all(h) / h.length }), times(h)]))}` : "";
  };
  const boss = held.filter((h) => h.player === undefined), several = new Set(boss.map((h) => h.to)).size > 1, others = new Map<string, Gave[]>();
  for (const g of gave) if (g.ally !== undefined) { const k = `${g.player}|${g.harmful}|${g.ability}`; others.set(k, [...(others.get(k) ?? []), g]); }
  return html`${players(false)}${players(true)}
${boss.length ? html`<h3>On the boss</h3>${table("left2", ["", "From", "Time on", "Times", "Most stacks"], boss.map((h) => [`${h.ability}${h.harmful ? "" : ", a buff"}${several ? `, ${shortName(h.to!)}` : ""}`, given(gave.filter((g) => g.ally === undefined && g.to === h.to && g.ability === h.ability && !g.harmful === !h.harmful), (g) => who(g.player)), much(h), h.n, h.most > 1 ? h.most : ""]))}` : ""}
${others.size ? html`<h3>Given to other players</h3>${table("left", ["Player", "Buff", "To"], [...others.values()].map((l) => [who(l[0].player), l[0].ability, given(l, (g) => who(g.ally!))]))}` : ""}
${dispels.length ? html`<h3>Dispels</h3>${table("left2", ["Player", "Took off", "Times"], dispels.map((y) => [who(y.player), `${y.ability}, ${y.ally === undefined ? y.to : who(y.ally)}`, y.n]))}` : ""}${held.length ? html`<p class="note tight">A buff that two players keep up at the same time counts once.</p>` : ""}`;
}

/** Several attempts together: all, won, or failed ones, of every boss or of one. */
export interface Of { which: Which; boss?: string; /** Failed attempts end at this death, and `cut` has what's left. */ deaths?: number; cut?: Sum }
const NTH = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
export function runPage(v: View, s: Full, asked: number | undefined, of?: Of): string {
  const r = s.run, names = labels(r), solo = r.players.length === 1, last = r.attempts.length - 1, at = asked !== undefined && asked >= 0 && asked <= last ? asked : last, who = (i: number) => names[i];
  const heals = r.sends.includes("heal"), hits = r.sends.includes("hit");
  const stat = html`<div class="stat s">${r.live ? "Live" : r.finished ? "Run complete" : r.missing && s.state === "cut" ? "Cut off" : "Not finished"}<small><span data-clock>${clock(r.length)}</span>, ${deaths(r)}</small></div>`;
  const hero = plainHero(r.place, `${day(r.startedAt, v.zone)}, ${hour(r.startedAt, v.zone)}. ${solo ? "Solo" : groupSize(r.players.length)} on ${serverName(r)}, ${r.difficulty}.`, stat);
  const a = r.attempts[at], here = r.deaths.filter((d) => d.attempt === at);
  const sum = of && (of.cut ?? together(r, of.which, of.boss)), crowd = r.players.length > SHOWN, shown = cast(r, sum ?? a), does = parts(r), bosses = bossesOf(r);
  const link = (which: Which, boss?: string, deaths = of?.deaths) => `?sum=${which}${boss === undefined ? "" : `&boss=${bosses.indexOf(boss) + 1}`}${deaths && which !== "won" ? `&deaths=${deaths}` : ""}#attempts`;
  const kinds = (Object.keys(WHICH) as Which[]).map((k) => ({ k, n: count(r, k) })).filter((x, _, l) => x.n && (x.k === "all" || x.n < l[0].n)), both = kinds[0]?.n > 1;
  const role = (i: number) => { const d = does[i]; return d ? html`${raw(sign(d.role, d.role + (d.guessed ? ", going by what they did" : "")))} ` : ""; };
  const bars = (a: { damage: number[]; healing: number[] }, dead: (i: number) => boolean) => html`<div class="pl5 hd"><span></span><span></span><span>Damage${hits ? "" : ": not recorded"}</span><span>Healing${heals ? "" : ": not recorded"}</span></div>${shown.map((i) => [r.players[i], i] as const).map(([p, i]) => html`<div class="pl5"><span class="fig">${raw(figure(p, dead(i), i))}</span><span><b>${role(i)}${who(i)}</b><small>${p.name ? p.cls : "Name hidden"}${p.guild ? `, ${p.guild}` : ""}</small></span>${hits ? pencilBar(a.damage[i] / Math.max(1, ...a.damage), short(a.damage[i]), i, "", "damage") : html`<span></span>`}${heals ? pencilBar(a.healing[i] / Math.max(1, ...a.healing), short(a.healing[i]), i + 9, "var(--o)", "healing") : html`<span></span>`}</div>`)}${crowd ? html`<p class="note">The eight with the most damage, and four more with the most healing. All ${r.players.length} are in the exact numbers below.</p>` : ""}`;
  const every = r.deaths.length ? html`<h3>Every death in the run</h3>${table("left", ["Time", "Player", "Cause", ""], r.deaths.map((d, i) => [clock(d.t), who(d.player), d.cause + (d.by === GROUND || d.by === UNKNOWN ? "" : ", " + d.by), html`<a href="/run/${s.address}/events?death=${i + 1}">What came before</a>`]))}` : "";
  const one = a && html`${r.live || a.going ? "" : html`<div class="fv sheet own" data-fight hidden></div><p><button type="button" class="act ln" data-watch="/page/runs/${s.address}/fights/${at + 1}" data-attempt="${at}">Watch this fight</button></p>`}
<div class="att"><div class="boss">${raw(bossPanel(a.boss, a.won, a.left))}<div><h3>${a.boss}, attempt ${a.no}</h3><p class="h wx">${remark(r, at)}</p></div></div>
<div>${bars(a, (i) => here.some((d) => d.player === i))}</div></div>
${hits || heals || r.sends.includes("buff") ? html`${tape("Over time")}<div class="ov" data-over="/page/runs/${s.address}/graphs/${at + 1}" data-attempt="${at + 1}" data-going="${a.going ? 1 : ""}" data-events="/run/${s.address}/events?attempt=${at + 1}" data-beside="${solo ? "" : `/run/${s.address}/beside?attempt=${at + 1}`}"></div>` : ""}
${bossLoot(a, who)}
<details class="exact"><summary>Show the exact numbers</summary><div class="nums"><h3>${a.boss}, attempt ${a.no}, ${clock(a.length)}</h3>
${exact(r, single(r, at), who)}
${every}</div></details>
<p class="gap row"><a class="act ln" href="/run/${s.address}/events?attempt=${at + 1}">Everything that happened in this attempt</a>${r.attempts.length > 1 || !solo ? html`<a class="act ln" href="/run/${s.address}/beside?attempt=${at + 1}">${solo ? "Two attempts side by side" : "Two attempts or players side by side"}</a>` : ""}</p>`;
  // After a few deaths most groups give up, and what they do then says little.
  const ends = !sum || of!.which === "won" || r.crowd || solo ? [] : [1, 2, 3].filter((n) => n < r.players.length && fell(r, of!.which, of!.boss, n));
  const summed = (x: Sum) => html`${bosses.length > 1 ? html`<div class="tabs one sums"><a href="${link(of!.which)}" data-soft${of!.boss === undefined ? raw(' aria-current="true"') : ""}>Every boss</a>${bosses.filter((b) => count(r, of!.which, b)).map((b) => html`<a href="${link(of!.which, b)}" data-soft${b === of!.boss ? raw(' aria-current="true"') : ""}>${shortName(b)}</a>`)}</div>` : ""}
${ends.length ? html`<div class="tabs one sums"><span>Failed attempts count</span><a href="${link(of!.which, of!.boss, 0)}" data-soft${of!.deaths ? "" : raw(' aria-current="true"')}>to the end</a>${ends.map((n) => html`<a href="${link(of!.which, of!.boss, n)}" data-soft${of!.deaths === n ? raw(' aria-current="true"') : ""}>to the ${NTH[n]} death</a>`)}</div>` : ""}
<p class="h wx added">${x.attempts} ${of!.which === "all" ? "" : `${WHICH[of!.which].toLowerCase()} `}${plural(x.attempts, "attempt")}${of!.boss === undefined ? "" : ` at ${shortName(of!.boss)}`}, ${clock(x.length)} of fighting${of!.deaths ? `, up to the ${NTH[of!.deaths]} death` : ""}.</p>${bars(x, () => false)}
<details class="exact"><summary>Show the exact numbers</summary><div class="nums"><h3>${WHICH[of!.which]} attempts${of!.boss === undefined ? "" : `, ${of!.boss}`}, ${clock(x.length)}</h3>
${exact(r, x, who)}
${every}</div></details>`;
  const attempts = a && html`<div class="wrap sec" id="attempts">${tape("Attempt by attempt")}<div class="tabs">${r.attempts.map((q, i) => html`<a href="?attempt=${i + 1}#attempts" data-soft${i === at && !sum ? raw(' aria-current="true"') : ""}>${little(q, i)}<span>${i + 1}. ${shortName(q.boss)}<small>${outcome(q)}, ${clock(q.length)}</small></span></a>`)}</div>${both ? html`<div class="tabs one sums"><span>Added up</span>${kinds.map(({ k, n }) => html`<a href="${link(k, sum && of!.boss !== undefined && count(r, k, of!.boss) ? of!.boss : undefined)}" data-soft${sum && of!.which === k ? raw(' aria-current="true"') : ""}>${WHICH[k]} <small>${n}</small></a>`)}</div>` : ""}${sum ? summed(sum) : one}</div>`;
  const kills = killers(r);
  return page(v, { title: `${r.place} · FCON`, tab: "runs", sample: s.sample, api: `/api/v1/runs/${s.address}${sum ? `/totals${link(of!.which, of!.boss).replace("#attempts", "")}` : ""}`, files: a && [[`Attempt ${at + 1} over time, each player`, `/api/v1/runs/${s.address}/graphs/${at + 1}?format=csv&list=steps`], [`Attempt ${at + 1} over time, each ability`, `/api/v1/runs/${s.address}/graphs/${at + 1}?format=csv&list=ability_steps`], ...(r.sends.includes("armor") ? [[`Attempt ${at + 1} over time, interrupt armor`, `/api/v1/runs/${s.address}/graphs/${at + 1}?format=csv&list=armor_steps`] as [string, string]] : []), ...(r.sends.includes("buff") ? [[`Attempt ${at + 1} over time, buffs and debuffs`, `/api/v1/runs/${s.address}/graphs/${at + 1}?format=csv&list=buff_steps`] as [string, string]] : []), ["Every single event of the run", `/api/v1/runs/${s.address}/events/all`]], hero, main: r.live ? html` data-live="/api/v1/runs/${s.address}/live" data-page="1"` : undefined },
    html`${sheet(r, { graph: true, link: true, selected: sum ? undefined : at })}${data("run", { ...r, attempts: r.attempts.map(({ detail: _, ...q }) => q) })}${attempts || ""}
<div class="wrap sec">${kills.length ? html`${tape(solo ? "What did it" : "What killed whom")}${killed(kills.map((k) => ({ by: k.by, n: k.n, who: solo ? undefined : some(k.who.map((n, i) => (n ? who(i) + (n > 1 ? ` ×${n}` : "") : "")).filter(Boolean)) })))}` : ""}
${r.live ? "" : html`<p class="gap"><a class="act ln" href="/run/${s.address}/compare">Compare with another run</a></p>`}
<p class="note">${r.missing ? "Something is missing here: the server had to leave out part of this run, or the connection broke off. " : ""}${r.players.some((p) => !p.name) ? "Players who don't want to be shown appear by class only. " : ""}${s.public ? "This run is public." : "This run is private. Only people with its address can see it."}</p></div>`);
}

export function comparePage(v: View, a: Full, others: Full[], b: Full | undefined): string {
  const A = a.run, dayA = shortDay(A.startedAt, v.zone), hero = plainHero("Same place, two runs", `${A.place}, ${groupSize(A.players.length)}, ${serverName(A)}. ${dayA}${b ? " against:" : "."}`);
  if (!b) return page(v, { title: "Compare · FCON", tab: "runs", sample: a.sample, hero }, html`<div class="wrap sec"><p class="lead">There's no other public run to set beside this one yet. It needs the same place, difficulty, group size, server, and version.</p><p class="gap"><a class="act ln" href="/run/${a.address}">Back to the run</a></p></div>`);
  const B = b.run, dayB = shortDay(B.startedAt, v.zone), nameA = dayA === dayB ? "This run" : dayA, nameB = dayA === dayB ? "The other run" : dayB, long = Math.max(A.length, B.length);
  const pair = (t: string, f: (r: Run, color: string, seed: number) => Html) => html`<div class="ct"><b>${t}</b><div><em>${nameA}</em>${f(A, "var(--a)", 1)}<em>${nameB}</em>${f(B, "var(--o)", 2)}</div></div>`;
  const win = (r: Run, boss: string) => r.attempts.find((x) => x.boss === boss && x.won)?.length, slim = (r: Run) => ({ ...r, attempts: r.attempts.map(({ detail: _, ...q }) => q) });
  return page(v, { title: "Compare · FCON", tab: "runs", sample: a.sample || b.sample, api: `/api/v1/runs/${a.address}/compare?with=${b.address}`, hero }, html`<div class="wrap"><div class="pick">${others.map((o) => html`<a href="/run/${a.address}/compare?with=${o.address}" data-soft${o.id === b.id ? raw(' aria-current="true"') : ""}><b>${shortDay(o.run.startedAt, v.zone)}</b>${clock(o.run.length)}, ${deaths(o.run)}</a>`)}</div></div>
<div class="sheet"><p class="cv h wx">${compareLine(A, B, nameB)}</p>${hasGraph(A) && hasGraph(B) ? html`<p class="lane">${nameA}, ${clock(A.length)}</p><div data-draw="graph" data-run="run" data-plain="1" data-span="${long}" class="lanebox"></div><p class="lane">${nameB}, ${clock(B.length)}</p><div data-draw="graph" data-run="other" data-plain="1" data-span="${long}" class="lanebox"></div>` : ""}</div>${data("run", slim(A))}${data("other", slim(B))}
<div class="wrap sec">${tape("Side by side")}${pair("Length", (r, c, s) => pencilBar(r.length / long, clock(r.length), s, c))}${pair("Deaths", (r, c) => html`<div data-draw="tally" data-n="${r.deaths.length}" data-color="${c}"></div>`)}${pair("Failed attempts", (r, c) => html`<div data-draw="tally" data-n="${wipes(r)}" data-color="${c}"></div>`)}
${bossesOf(A).filter((x) => win(A, x) && win(B, x)).map((x, i) => pair(`${shortName(x)}, winning attempt`, (r, c, s) => pencilBar(win(r, x)! / Math.max(win(A, x)!, win(B, x)!), clock(win(r, x)!), s + i * 3 + 3, c)))}
<details class="exact"><summary>Show the exact numbers</summary><div class="nums">${compareTables(A, B).map((t) => html`<h3>${t.title}</h3><table><tr><th></th><th>${nameA}</th><th>${nameB}</th><th>Difference</th></tr>${t.rows.map((x) => html`<tr><td>${x.label}</td><td>${x.a}</td><td>${x.b}</td><td class="${x.better > 0 ? "up2" : x.better < 0 ? "dn2" : ""}">${x.diff}${x.better ? (x.better > 0 ? " better" : " worse") : ""}</td></tr>`)}</table>`)}</div></details><p class="note"></p></div>`);
}

const facts = (s: Stats) => html`<dl class="facts">${[["Runs", whole(s.runs)], ["Finished", whole(s.finished)], ["Bosses down", whole(s.bosses)], ["Deaths", whole(s.deaths)], ["Time inside", clock(s.hours * 3600)]].map(([k, n]) => html`<div><dt>${k}</dt><dd class="s">${n}</dd></div>`)}</dl>`;
const records = (s: Stats) => (s.records.length ? html`<div class="wrap sec">${tape("Records")}<dl class="recs">${s.records.map((r) => html`<div><dt>${r.what}</dt><dd class="s">${r.value}</dd><dd>${r.where}</dd></div>`)}</dl></div>` : "");
/** Two finished runs of the same kind can stand side by side, public or not. */
const pairs = (runs: Full[]) => { const seen = new Map<string, Full>(), out: [Full, Full][] = [], done = new Set<string>(); for (const s of runs) { if (s.run.live) continue; const k = [s.server_id, s.run.place, s.run.players.length, s.run.version, s.run.difficulty].join("|"), first = seen.get(k); if (first && !done.has(k)) { out.push([first, s]); done.add(k); } else if (!first) seen.set(k, s); } return out; };
const runList = (runs: Full[], v: View, title: string) => html`<div class="wrap sec">${tape(title)}${runs.map((s) => runRow(s, v))}${pairs(runs).map(([a, b]) => html`<p class="gap"><a class="act ln" href="/run/${a.address}/compare?with=${b.address}">Compare the last two: ${a.run.place}</a></p>`)}</div>`;
const secret = (whose: string) => html`<div class="wrap"><p class="note">Anyone with ${whose} address can see this page. The runs on it don't link back here.</p></div>`;

/** Each boss against their own earlier fights, and where they stand among public runs. */
function ownBests(seen: Seen[], standings: Standing[] = []): Html | "" {
  const l = bests(seen), me = seen[0]?.me >= 0, rate = (x?: { best: number; usual: number }): string[] => (x ? [whole(x.best), whole(x.usual)] : ["", ""]);
  if (!l.length) return "";
  const best = (b: { boss: string; place: string; difficulty: string; players: number }) => {
    // The newest version that has enough others to compare with.
    const mine = standings.filter((x) => x.boss === b.boss && x.place === b.place && x.difficulty === b.difficulty && x.players === b.players && ahead(x.below, x.others) !== undefined), newest = mine.filter((x) => x.version === mine[0]?.version && x.cls === mine[0]?.cls);
    return newest.sort((x, y) => x.kind.localeCompare(y.kind)).map((x) => `${x.kind === "damage" ? "Damage" : "Healing"}: ahead of ${ahead(x.below, x.others)}% of ${x.others} other ${x.cls}s on ${x.version}`).join(". ");
  };
  return html`<div class="wrap sec">${tape(me ? "Your own bests" : "Boss by boss")}<div class="nums">${table("", ["Boss", "Won", "Fastest", ...(me ? ["Damage per sec., best", "usual", "Healing per sec., best", "usual"] : [])], l.map((b) => [html`<b>${b.boss}</b><small>${b.place}, ${b.difficulty}, ${groupSize(b.players)}</small>${best(b) ? html`<small>${best(b)}.</small>` : ""}`, `${b.won} of ${b.tries}`, b.fastest === undefined ? "" : clock(b.fastest), ...(me ? [...rate(b.damage), ...rate(b.healing)] : [])]))}</div>${me ? html`<p class="note tight">From won fights. “Usual” is the middle one. Only this page shows how you compare, once there are ${FEW} others of your class in public runs of the same kind.</p>` : ""}</div>`;
}

export interface Person { address: string; realm: string; runs: (Full & { slot: number })[]; seen: Seen[]; standings: Standing[] }
export function playerPage(v: View, p: Person): string {
  const s = stats(p.seen), newest = p.runs.find((r) => r.run.players[r.slot]?.name), me = newest?.run.players[newest.slot], name = me?.name ?? "Your page";
  const hero = plainHero(name, me ? `${me.cls} on ${p.realm}.${me.guild ? ` ${me.guild}.` : ""}` : `On ${p.realm}.`, me && html`<div class="moments"><span>${raw(figure(me, false, 3, 118))}</span>${s.moments.length ? html`<ul class="h wx">${s.moments.slice(0, 3).map((m) => html`<li>${m}</li>`)}</ul>` : ""}</div>`), o = { title: `${name} · FCON`, api: `/api/v1/players/${p.address}`, sample: p.runs.some((r) => r.sample), hero };
  if (!p.runs.length) return page(v, o, html`<div class="wrap sec"><p class="lead">No runs yet. After the next dungeon or expedition, it shows up here.</p></div>${secret("its")}`);
  return page(v, o, html`<div class="wrap sec">${facts(s)}</div>${records(s)}${ownBests(p.seen, p.standings)}
${s.killers.length ? html`<div class="wrap sec">${tape("What gets you")}${killed(s.killers)}</div>` : ""}${runList(p.runs, v, "Runs")}${secret("its")}`);
}

/** A check mark in pencil. */
const tick = (i: number) => raw(`<svg width="20" height="18" aria-hidden="true">${stroke(shaky([[3, 10], [8, 15], [17, 3]], i + 2, 1.5), "var(--a)", 3)}</svg>`);
export interface Guild { address: string; realm: string; name: string | null; runs: Full[] }
export function guildPage(v: View, g: Guild): string {
  const name = g.name ?? "Guild", s = stats(g.runs.map((r) => ({ run: r.run, me: -1 }))), members = roster(g.runs.map((r) => r.run), name), came = attendance(g.runs.map((r) => r.run), name), o = { title: `${name} · FCON`, api: `/api/v1/guilds/${g.address}`, sample: g.runs.some((r) => r.sample), hero: plainHero(name, `Guild on ${g.realm}.`) };
  if (!g.runs.length) return page(v, o, html`<div class="wrap sec"><p class="lead">No guild runs yet. A run belongs here when more than half the group is from the guild.</p></div>${secret("its")}`);
  return page(v, o, html`<div class="wrap sec">${facts(s)}</div>${records(s)}${ownBests(g.runs.map((r) => ({ run: r.run, me: -1 })))}
${s.killers.length ? html`<div class="wrap sec">${tape("What gets everyone")}${killed(s.killers)}</div>` : ""}
<div class="wrap sec">${tape("Who was there")}<div class="crew">${members.map((m, i) => html`<div>${raw(figure({ cls: m.cls, name: m.name }, false, i, 64))}<span><b>${m.name}</b><small>${m.cls}, ${m.runs} ${plural(m.runs, "run")}</small></span></div>`)}</div>${came.members.length && came.runs.length > 1 ? html`<h3 class="gap">The last ${came.runs.length} runs</h3><div class="nums came">${table("", ["", ...came.runs.map((i) => new Date(g.runs[i].run.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: v.zone })), "Came to"], came.members.slice(0, 40).map((m) => [m.name, ...m.there.map((x, i) => (x ? html`<a href="/run/${g.runs[came.runs[i]].address}" title="${g.runs[came.runs[i]].run.place}" aria-label="There: ${g.runs[came.runs[i]].run.place}">${tick(i)}</a>` : "")), `${m.there.filter(Boolean).length} of ${came.runs.length}`]))}</div>` : ""}<p class="note tight">Whoever was anonymous in a run isn't listed for it.</p></div>${runList(g.runs, v, "Runs with more than half the group from here")}${secret("its")}`);
}

/* ---------- two players or two attempts side by side ---------- */
export interface Beside { run: Full; pair: [Side, Side]; curves: [Curves | undefined, Curves | undefined]; query: string }
/** One side over time, for each second. Undefined when there's no line for this player. */
const lineOf = (c: Curves | undefined, s: Side, kind: Over): [number, number][] | undefined => {
  const n = s.player === undefined ? c?.everyone[kind] : c?.players.find((p) => p.player === s.player)?.[kind];
  return n && rates(n, c!.step, c!.length).map((v, i) => [Math.round(Math.min(c!.length, (i + 0.5) * c!.step) * 10) / 10, Math.round(v)]);
};
export function besidePage(v: View, x: Beside): string {
  const { run: s, pair, curves } = x, r = s.run, names = labels(r), [a, b] = pair, [nameA, nameB] = called(r, pair), A = r.attempts[a.attempt], B = r.attempts[b.attempt], apart = a.attempt !== b.attempt, COLORS = ["var(--a)", "var(--o)"];
  const hero = plainHero("Side by side", `${r.place}. ${apart ? `${nameA} and ${nameB.replace(/^A(?=ttempt)/, "a")}${A.boss === B.boss ? `, ${A.boss}` : ""}` : `${nameA} and ${nameB}: ${A.boss}, attempt ${A.no}`}.`);
  const pick = (title: string, k: string, side: Side, n: number) => html`<fieldset><legend>${raw(`<svg width="26" height="10" aria-hidden="true"><path d="M2 6Q9 3 13 5T24 4" fill="none" stroke="${COLORS[n]}" stroke-width="5" stroke-linecap="round"/></svg>`)} ${title}</legend>${field(`${k}attempt`, "Attempt", r.attempts.map((q, i) => option(i + 1, `${i + 1}. ${shortName(q.boss)}, ${outcome(q)}`, i === side.attempt)))}${r.players.length > 1 ? field(`${k}player`, "Player", [option("", r.crowd ? "Everyone" : "The whole group", side.player === undefined), ...names.map((p, i) => option(i + 1, p, i === side.player))]) : ""}</fieldset>`;
  const rows = besideRows(r, pair), abilities = besideAbilities(r, pair), same = a.player === b.player;
  // Only what's there for both can be drawn.
  const kinds = (Object.keys(OVER) as Over[]).filter((k) => r.sends.includes(k === "healing" ? "heal" : "hit")).flatMap((k) => { const l = pair.map((q, i) => lineOf(curves[i], q, k)); return l[0] && l[1] && l.some((q) => q!.some((p) => p[1] > 0)) ? [{ name: OVER[k], lines: l }] : []; });
  const boss = (q: Attempt) => q.boss_health.map((h) => [Math.max(0, h.t - q.start), h.h]), died = pair.map((q) => r.deaths.filter((d) => d.attempt === q.attempt && (q.player === undefined || d.player === q.player)).map((d) => d.t - r.attempts[q.attempt].start));
  const lanes = [...(apart && A.boss_health.length > 1 && B.boss_health.length > 1 ? [{ name: "Boss health", about: "percent", lines: [boss(A), boss(B)], top: 100, deaths: [[], []] }] : []), ...kinds.map((k) => ({ ...k, about: "per second", top: Math.max(1, ...k.lines.flatMap((l) => l!.map((p) => p[1]))), deaths: died }))];
  const num = (n?: number) => (n === undefined ? "" : whole(n)), diff = (p: number, q: number) => (Math.round(p) === Math.round(q) ? "Same" : (p > q ? "+" : "−") + whole(Math.abs(p - q)));
  const list = (title: string, l: Both[], times: string) => (l.length ? html`<h3>${title}</h3>${table("", ["Ability", nameA, times, nameB, times, "Difference"], l.slice(0, 40).map((q) => [q.ability + (q.by === undefined ? "" : `, ${q.by}`), num(q.a?.total), num(q.a?.n), num(q.b?.total), num(q.b?.n), diff(q.a?.total ?? 0, q.b?.total ?? 0)]))}` : "");
  const each = a.player === undefined && apart && r.players.length > 1 && !r.crowd, rate = (q: Attempt, l: number[], i: number) => (l[i] ?? 0) / Math.max(1, q.length), dead = (at: number, i: number) => r.deaths.filter((d) => d.attempt === at && d.player === i).length;
  const perPlayer = (title: string, f: (q: Attempt) => number[]) => html`<h3>${title}</h3>${table("", ["Player", nameA, nameB, "Difference"], names.map((n, i) => [n, whole(rate(A, f(A), i)), whole(rate(B, f(B), i)), diff(rate(A, f(A), i), rate(B, f(B), i))]))}`;
  return page(v, { title: `${nameA} and ${nameB} · FCON`, tab: "runs", sample: s.sample, api: `/api/v1/runs/${s.address}/beside?${x.query}`, hero }, html`<div class="wrap sec">
<form class="ask two" method="get" action="/run/${s.address}/beside">${pick("This", "", a, 0)}${pick("Beside this", "with_", b, 1)}<button class="act ln">Show</button></form></div>
${lanes.length ? html`<div class="wrap sec">${tape("Over time")}<div class="ov twins">${lanes.map((l, i) => html`<div class="ov-row"><span class="ov-name"><b>${l.name}</b><small>${l.about}</small></span><div class="ov-plot" data-draw="twin" data-lane="${i}"></div></div>`)}<div class="ov-row ov-axis"><span class="ov-name"></span><div class="ov-plot" data-draw="ruler"></div></div></div>${data("twins", { length: Math.max(A.length, B.length), ends: [A.length, B.length], lanes })}<p class="note tight"><b class="ka">${nameA}</b> is the shaded line, and <b class="ko">${nameB}</b> the other one. Both start with the pull and share one scale. A cross is a death.</p></div>` : curves[0] && curves[1] && r.players.length > SHOWN ? html`<div class="wrap"><p class="note">There are no lines for these two: in a crowd, only the eight with the most damage and four more with the most healing have them.</p></div>` : ""}
<div class="wrap sec">${tape("The numbers")}<div class="nums">${table("", ["", nameA, nameB, "Difference"], rows.map((q) => [q.label, q.a, q.b, html`<span class="${q.better > 0 ? "up2" : q.better < 0 ? "dn2" : ""}">${q.diff}${q.better ? (q.better > 0 ? " better" : " worse") : ""}</span>`]))}</div>
<div class="nums">${list("Damage", abilities.filter((q) => q.does === "damage"), "Uses")}${list("Healing", abilities.filter((q) => q.does === "healing"), "Uses")}${list(same && a.player === undefined ? "What hit everyone" : "What hit them", abilities.filter((q) => q.does === "damage_taken"), "Hits")}${abilities.length ? "" : html`<p>Single abilities aren't kept for this run.</p>`}
${each ? html`${r.sends.includes("hit") ? perPlayer("Damage per second, each player", (q) => q.damage) : ""}${r.sends.includes("heal") ? perPlayer("Healing per second, each player", (q) => q.healing) : ""}<h3>Deaths, each player</h3>${table("", ["Player", nameA, nameB], names.map((n, i) => [n, dead(a.attempt, i), dead(b.attempt, i)]))}` : ""}</div>
<p class="gap note"><a href="/run/${s.address}?attempt=${a.attempt + 1}#attempts">Back to the run</a></p></div>`);
}

/* ---------- everything that happened ---------- */
export interface Events { run: Full; asked: Ask; attempt?: number; death?: number; /** A part of the attempt, in seconds from the pull. */ stretch?: [number, number]; found?: Found; query: string }
const option = (value: string | number, text: string, on: boolean) => html`<option value="${value}"${on ? raw(" selected") : ""}>${text}</option>`;
const field = (name: string, label: string, options: Html[]) => html`<label>${label}<select name="${name}">${options}</select></label>`;
export function eventsPage(v: View, x: Events): string {
  const { run: s, asked, found } = x, r = s.run, names = labels(r), a = x.attempt === undefined ? undefined : r.attempts[x.attempt], d = x.death === undefined ? undefined : r.deaths[x.death];
  const title = d ? `Before the death at ${clock(d.t)}` : "What happened", what = d ? `${names[d.player]}, ${d.cause}${d.by === GROUND || d.by === UNKNOWN ? "" : `, ${d.by}`}.` : a ? `${a.boss}, attempt ${a.no}: ${outcome(a)}, ${x.stretch ? `from ${clock(x.stretch[0])} to ${clock(x.stretch[1])}` : clock(a.length)}.` : "The whole run.";
  const hero = plainHero(title, `${r.place}. ${what}`), lines = found?.lines ?? [], start = d ? d.t : a ? a.start : 0, when = (t: number) => (d ? `${start - t < 0.05 ? "" : "−"}${Math.abs(t - start).toFixed(1)} s` : `${clock(Math.floor(t - start))}.${Math.floor(((t - start) * 10) % 10 + 1e-6)}`);
  const abilities = [...new Set((a ? [a] : r.attempts).flatMap((q) => [...(q.detail?.did ?? []), ...(q.detail?.took ?? []), ...(q.detail?.stops ?? []), ...(q.detail?.held ?? []), ...(q.detail?.dispels ?? [])].map((u) => u.ability)))].sort((p, q) => p.localeCompare(q));
  if (asked.ability && !abilities.includes(asked.ability)) abilities.unshift(asked.ability);
  const sum = (kind: string) => lines.filter((l) => l.kind === kind).reduce((n, l) => n + (l.n ?? 0), 0), stopped = lines.reduce((n, l) => n + (l.stopped ?? 0), 0), first = lines.find((l) => l.health !== undefined);
  const amount = (l: Found["lines"][number]) => (l.kind === "death" ? "Death" : l.kind === "interrupt" ? "Interrupted" : l.why ?? (l.kind === "healing" ? "+" : "") + whole(l.n ?? 0));
  const notes = (l: Found["lines"][number]) => [l.harmful ? "debuff" : "", ...l.marks, l.stacks ? `${l.stacks} stacks` : "", l.lasts ? `for ${Math.round(l.lasts * 10) / 10} s` : "", l.stopped ? `${whole(l.stopped)} shielded` : "", l.over ? `${whole(l.over)} too much` : ""].filter(Boolean).join(", ");
  return page(v, { title: `${title} · FCON`, tab: "runs", sample: s.sample, api: `/api/v1/runs/${s.address}/events?${x.query}`, hero }, html`<div class="wrap sec">
${d ? html`<p class="lead">In the last ten seconds: ${whole(sum("taken"))} damage taken, ${whole(sum("healing"))} healing received${stopped ? html`, ${whole(stopped)} stopped by shields` : ""}.${first ? ` Health was at ${Math.round(first.health!)}%.` : ""}</p>` : html`<form class="ask" method="get" action="/run/${s.address}/events">${x.stretch ? html`<input type="hidden" name="from" value="${x.stretch[0]}"><input type="hidden" name="to" value="${x.stretch[1]}">` : ""}${field("attempt", "Attempt", [option("", "The whole run", !a), ...r.attempts.map((q, i) => option(i + 1, `${i + 1}. ${shortName(q.boss)}, ${outcome(q)}`, i === x.attempt))])}
${field("player", "Player", [option("", r.crowd ? "Everyone" : "The whole group", asked.player === undefined), ...names.map((n, i) => option(i + 1, n, i === asked.player))])}${field("kind", "What", [option("", "Everything", !asked.kind), ...Object.entries(KINDS).map(([k, t]) => option(k, t, k === asked.kind))])}
${field("ability", "Ability", [option("", "All", asked.ability === undefined), ...abilities.map((n) => option(n, n, n === asked.ability))])}<button class="act ln">Show</button></form>${x.stretch ? html`<p class="gap"><a href="/run/${s.address}/events?attempt=${x.attempt! + 1}">Show the whole attempt</a></p>` : ""}`}
${!found ? html`<p class="lead gap">The recording behind this run is gone. We keep it for a while only, and the results stay on the run's page.</p>` : lines.length ? html`<div class="nums ev">${table("", ["Time", "From", "Ability", "To", "Amount", "", "Health before"], lines.map((l) => [when(l.t), ...(l.kind === "armor" ? [l.by === UNKNOWN ? "" : l.by, KINDS.armor] : [l.by, l.ability]), l.to, html`<span class="k-${l.kind}">${amount(l)}</span>`, notes(l), l.health === undefined ? "" : `${Math.round(l.health)}%`]))}</div><p class="note tight">${d ? "Times count back from the death." : a ? "Times count from the pull." : "Times count from the start of the run."} Health is recorded about once a second, so it can be a moment old.</p>` : html`<p class="lead gap">${found.next ? `Nothing like that up to ${clock(found.searched - start)}.` : "Nothing like that here."}</p>`}
${found?.next ? html`<p class="gap"><a class="act ln" href="/run/${s.address}/events?${x.query}${x.query ? "&" : ""}at=${found.next}">${lines.length ? "Next page" : "Keep looking"}</a></p>` : ""}<p class="gap note"><a href="/run/${s.address}${a ? `?attempt=${x.attempt! + 1}#attempts` : ""}">Back to the run</a></p></div>`);
}

/* ---------- rankings ---------- */
export const rankingAt = (k: Same, more: Record<string, string | undefined> = {}) => "/rankings/board?" + new URLSearchParams(Object.entries({ realm: k.realm, place: k.place, difficulty: k.difficulty, players: String(k.players), version: k.version, ...more }).filter((x): x is [string, string] => x[1] !== undefined));
const size = (k: Same) => `${k.difficulty}, ${groupSize(k.players)}`;
export function rankingsPage(v: View, l: Listed[]): string {
  // One row for each place, difficulty, and size. It leads to the newest version, and the older ones are listed there.
  const rows = new Map<string, Listed>();
  for (const x of l) { const k = [x.realm, x.place, x.difficulty, x.players].join("|"); if (!rows.has(k)) rows.set(k, x); }
  return page(v, { title: "Rankings · FCON", tab: "rankings", api: "/api/v1/rankings", sample: l.length > 0 && l.every((x) => x.sample), hero: plainHero("Rankings", "The fastest and cleanest groups, and the hardest hitters. Public runs only.") }, html`<div class="wrap sec">${tape("Pick a place")}
${[...rows.values()].map((x) => html`<a class="op rk" href="${rankingAt(x)}"><span><b>${x.place}</b><small>${size(x)}</small></span><span>${x.realm} ${x.version}${x.sample ? ", made up" : ""}</span><span class="r tn">${x.runs} ${plural(x.runs, "run")}<small>${shortDay(+x.latest, v.zone)}</small></span></a>`)}
<p class="note">${rows.size ? "Each place, difficulty, group size, server, and version has rankings of its own. They're never mixed." : "Nothing here yet. It fills in with the first finished run that its group makes public."}</p></div>`);
}

export interface Board { same: Same; sample: boolean; versions: Listed[]; groups: Group[]; bosses: string[]; boss?: string; cls?: string; classes: string[]; damage: One[]; healing: One[]; spread: Spread[] }
/** Who it was: the guild, or the players' names. */
const team = (g: Group) => g.guild ?? some(labels({ players: g.players } as Run), 5);
export function boardPage(v: View, b: Board): string {
  const k = b.same, hero = plainHero(k.place, `${size(k)}, on ${k.realm} ${k.version}.`), api = "/api/v1" + rankingAt(k, { boss: b.boss, class: b.cls });
  const row = (n: number, name: string, about: string, share: number, text: string, to: string, at: Date, seed: number, color = "") => html`<a class="rank" href="/run/${to}"><span class="s">${n}</span><span><b>${name}</b><small>${about}${about ? ", " : ""}${shortDay(+at, v.zone)}</small></span>${pencilBar(share, text, seed, color)}</a>`;
  const groups = (title: string, l: Group[], text: (n: number) => string) => (l.length ? html`<div class="board"><h3>${title}</h3>${l.map((g, i) => row(g.place, team(g), g.guild ? some(labels({ players: g.players } as Run), 5) : "", g.value === l.at(-1)!.value ? 1 : Math.max(0.02, g.value / l.at(-1)!.value), text(g.value), g.address, g.started_at, i))}</div>` : "");
  const players = (title: string, l: One[], color: string) => (l.length ? html`<div class="board"><h3>${title}</h3>${l.map((p, i) => row(p.place, p.player.name ?? p.player.cls, `${p.player.cls}${p.player.role && p.player.role !== "Damage" ? `, ${p.player.role.toLowerCase()}` : ""}${p.player.guild ? `, ${p.player.guild}` : ""}`, p.value / l[0].value, short(p.value), p.address, p.started_at, i + 20, color))}${l[0].of > l.length ? html`<p class="note tight">The first ${l.length} of ${l[0].of}.</p>` : ""}</div>` : "");
  const spreads = (title: string, l: Spread[], color: string) => { const few = l.filter((x) => x.players < FEW), rest = l.filter((x) => x.players >= FEW), top = Math.max(...rest.map((x) => x.best)); return rest.length ? html`<div class="board"><h3>${title}</h3>${rest.map((x, i) => html`<div class="sprd"><span><b>${x.cls}</b><small>${x.players} players</small></span><div data-draw="spread" data-at="${[x.low, x.middle, x.high, x.best].map((n) => (n / top).toFixed(3)).join(" ")}" data-color="${color}" data-seed="${i * 5 + 3}"></div><span class="r tn"><b>${short(x.middle)}</b><small>best ${short(x.best)}</small></span></div>`)}${few.length ? html`<p class="note tight">Too few so far: ${few.map((x) => x.cls).join(", ")}.</p>` : ""}</div>` : ""; };
  const pick = (label: string, to: string, on: boolean) => html`<a href="${to}#players" data-soft${on ? raw(' aria-current="true"') : ""}><span>${label}</span></a>`, of = (kind: string, boss = "") => b.groups.filter((g) => g.kind === kind && g.boss === boss);
  return page(v, { title: `${k.place} rankings · FCON`, tab: "rankings", sample: b.sample, api, hero }, html`<div class="wrap sec">
${b.versions.length > 1 ? html`<div class="tabs one">${b.versions.map((x) => html`<a href="${rankingAt(x)}" data-soft${x.version === k.version ? raw(' aria-current="true"') : ""}><span>${x.version}<small>${x.runs} ${plural(x.runs, "run")}</small></span></a>`)}</div>` : ""}
${tape("Groups")}<div class="boards">${groups("Fastest run", of("run"), clock)}${groups("Fewest deaths", of("deaths"), (n) => (n ? whole(n) : "None"))}${b.bosses.map((x) => groups(`Fastest: ${x}`, of("kill", x), clock))}</div></div>
${b.boss ? html`<div class="wrap sec" id="players">${tape("Players")}<div class="tabs one">${b.bosses.map((x) => pick(shortName(x), rankingAt(k, { boss: x, class: b.cls }), x === b.boss))}</div><div class="tabs one">${pick("All classes", rankingAt(k, { boss: b.boss }), !b.cls)}${b.classes.map((c) => pick(c, rankingAt(k, { boss: b.boss, class: c }), c === b.cls))}</div>
<div class="boards">${players("Damage per second", b.damage, "")}${players("Healing per second", b.healing, "var(--o)")}</div></div>
${b.spread.some((x) => x.players >= FEW) ? html`<div class="wrap sec">${tape("Class by class")}<div class="boards">${spreads("Damage per second", b.spread.filter((x) => x.kind === "damage"), "")}${spreads("Healing per second", b.spread.filter((x) => x.kind === "healing"), "var(--o)")}</div><p class="note tight">${b.boss}. The line is the middle player of the class, half of them are inside the box, and the cross is the best. Everyone counts once: as a healer if they healed more than they hurt, and otherwise under damage, tanks as well. A class needs ${FEW} players to be here.</p></div>` : ""}` : ""}
<div class="wrap"><p class="note">Each group and each player appears once, with their best. Only won fights and finished public runs count. Numbers say little about who interrupted, dodged, or kept the others alive, so look at the run as well.</p></div>`);
}

export const notesPage = (v: View, notes: Note[]) => page(v, { title: "Release notes · FCON", tab: "notes", hero: plainHero("Release notes"), api: "/api/v1/release-notes" }, html`<div class="wrap sec news">
${notes.map((n) => html`<article id="${n.version}"><p class="when"><a href="#${n.version}">FCON ${n.version}</a>, ${n.date}</p><h2>${n.heading}</h2><ul>${n.changes.map((c) => html`<li>${c}</li>`)}</ul></article>`)}</div>`);
export const howPage = (v: View, keepDays: number) => page(v, { title: "How it works · FCON", tab: "how", hero: plainHero("How it works", "No game server is sending its runs here yet. This is how it works when one does.") }, html`<div class="wrap sec how">
${tape("There's nothing to install")}<p>A WildStar server that works with FCON sends its dungeon and expedition runs here while they're being played. The page of a run fills in as it happens, so others can watch.</p>
${tape("Who can see a run")}<p>There are no accounts here. Every run, player, and guild has a page with an address nobody can guess, and whoever has the address can open it. Your server's own site gives you the address of your page.</p><p>The group can pass on its run's address, or make the run public. Then it's on the front page too.</p>
${tape("Boss loot")}<p>When your server sends loot, each boss attempt lists what dropped and who received it. A roll can finish after the fight. Until the server reports a recipient, the table shows “Unknown.”</p>
${tape("Names")}<p>Everyone who can open a run sees the character and guild names in it. They're the names your server sends, and FCON shows them as they come. Choose how you appear on your server’s site before you join a run. Changing your choice affects future runs only. Your character page can still connect runs under different names.</p>
<p>The front page shows boss fights in public runs live. Between fights it plays recent copies with replacement names and IDs supplied by the game server. If none are available, it shows a made-up sample.</p>
${tape("What's kept")}<p><b>Sent here:</b> fights, damage, healing, health, deaths, the place, and character and guild names. <b>Never sent:</b> chat, account names, and email addresses.</p><p>We delete the recording behind a run after ${keepDays} days. The results on its page stay.</p>
${tape("Comparing")}<p>Two runs can only stand side by side when the place, the difficulty, the group size, the server, and its version are the same. The same goes for the <a href="/rankings">rankings</a>.</p>
${tape("Rankings")}<p>Only public runs count, and each group and each player is listed once, with their best. A run that's made private again leaves the rankings at once. Names are the ones from that run, so whoever was anonymous then stays anonymous here.</p><p>World bosses aren't ranked, because the crowd is never the same size twice. Runs with something missing aren't either.</p>
${tape("For other sites and servers")}<p>Every page lets you download or copy its numbers, at its bottom. <a href="/data">Other tools can read them, too</a>. If you run a WildStar server, any language will do for sending runs here: <a href="/protocol/README.md">read the protocol</a>.</p><p class="note"></p></div>`);

/** The guide to the data, for people. The same for programs: /api/v1, /llms.txt, and /openapi.json. */
export const dataPage = (v: View, base: URL) => page(v, { title: "Data for other tools · FCON", tab: "data", hero: plainHero("Data for other tools", "Every page has the same numbers as data: for a spreadsheet, a program, or an assistant.") }, html`<div class="wrap sec how">
${tape("Start here")}<p>The address of a page leads to its data. <code>${base.origin}/run/{id}</code> becomes <code>${base.origin}/api/v1/runs/{id}</code>, and the same goes for <code>players</code> and <code>guilds</code>.</p><ul>${RULES_OF_DATA.map((r) => html`<li>${r}</li>`)}</ul>
<p>Programs can read this guide as <a href="/llms.txt">plain text</a>, as <a href="/api/v1">JSON</a>, and as an <a href="/openapi.json">OpenAPI description</a>.</p></div>
<div class="wrap sec guide">${tape("Every address")}<div class="nums">${table("left", ["Address", "What it has", "Lists", "You can add"], ADDRESSES.map((a) => [html`<code>${a.path}</code>`, a.about.replaceAll("`", ""), a.lists.join(", "), html`${(a.params ?? []).map((p) => html`<small><code>${p[0]}</code>: ${p[1]}</small>`)}`]))}</div>
<p>Every one of them except the file with all events also takes ${FORMATS.map((p, i) => html`${i ? " and " : ""}<code>${p[0]}</code> (${p[1]})`)}.</p>
${tape("The lists")}<div class="nums">${table("left", ["List", "What it has", "Fields"], Object.entries(LISTS).map(([k, [about, fields]]) => [html`<code>${k}</code>`, about, fields.join(", ")]))}</div>
${tape("The fields")}<div class="nums">${table("left", ["Field", "What it means", "Kind"], Object.entries(FIELDS).map(([k, [type, about]]) => [html`<code>${k}</code>`, about, type]))}</div></div>`);
