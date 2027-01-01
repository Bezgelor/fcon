import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { bossPanel, bossSmall, figure, star } from "../lib/doodles.ts";
import { hasGraph } from "../lib/graph.ts";
import { hasMap } from "../lib/map.ts";
import { filters, smallArrow } from "../lib/pencil.ts";
import { roster, stats, type Seen, type Stats } from "../lib/stats.ts";
import { bossesOf, clock, compareLine, compareTables, groupSize, killers, labels, oneLiner, outcome, plural, remark, short, shortName, verdict, whole, wipes } from "../lib/words.ts";
import { GROUND, UNKNOWN, type Attempt, type Run } from "../lib/types.ts";
import type { Row } from "./db.ts";
import { data, html, raw, type Html } from "./html.ts";
import type { Now } from "./live.ts";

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
const table = (left: string, heads: string[], rows: (string | number)[][]) => html`<table class="${left}"><tr>${heads.map((h) => html`<th>${h}</th>`)}</tr>${rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</table>`;
const liveTag = html`<b class="now">Live</b>`;

interface Page { title: string; tab?: "runs" | "how"; hero: Html; sample?: boolean; api?: string; main?: Html }
export function page(v: View, o: Page, body: Html): string {
  const tab = (id: string, href: string, t: string) => html`<a href="${href}"${o.tab === id ? raw(' aria-current="page"') : ""}>${t}</a>`;
  return html`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${o.title}</title>
<link rel="stylesheet" href="/site.css?${look}"><link rel="icon" href="/icon.svg"><script type="module" src="/js/client/main.js"></script></head>
<body data-zone="${v.zone}">${raw(filters)}<div class="page">
<header class="paint">${raw(star)}<div class="wrap"><nav class="top" aria-label="Main"><a class="br s" href="/">FCON</a>${tab("runs", "/", "Runs")}${tab("how", "/how", "How it works")}</nav>${o.hero}</div></header>
${o.sample ? html`<p class="wrap samplenote">Sample. Every player and number here is made up.</p>` : ""}<main${o.main ?? ""}>${body}</main>
<footer class="wrap foot">${o.api ? html`<a href="${o.api}">This page as data (JSON)</a><br>` : ""}FCON is made by players. It isn't connected to NCSOFT or Carbine Studios.</footer></div></body></html>`.text;
}
const plainHero = (h: string, p: Html | string = "", stat: Html | "" | undefined = "") => html`<section class="mast"><div><h1 class="s">${h}</h1>${p ? html`<p>${p}</p>` : ""}</div>${stat ?? ""}</section>`;
export const message = (v: View, title: string, text: string) => page(v, { title: `${title} · FCON`, hero: plainHero(title) }, html`<div class="wrap sec"><p class="lead">${text}</p><p class="gap"><a class="act ln" href="/">Back to the runs</a></p></div>`);

function runRow(s: Full, v: View): Html {
  const r = s.run;
  return html`<a class="op" href="/run/${s.address}"><span><b>${r.place}</b><small>${groupSize(r.players.length)}, ${serverName(r)}</small></span><span class="st wx">${strip(r)}</span><span class="h wx">${oneLiner(r)}</span><span class="r tn">${r.live ? html`${liveTag} ` : ""}${clock(r.length)}<small>${deaths(r)}</small><small>${shortDay(r.startedAt, v.zone)}</small></span></a>`;
}

/** The map, or for places nobody has drawn yet, the health graph alone. */
function sheet(r: Run, o: { link?: boolean; selected?: number; graph: boolean; tag?: Html }): Html {
  const [a, b] = verdict(r), mapped = hasMap(r), attrs = html`data-selected="${o.selected ?? -1}" data-link="${o.link ? 1 : ""}"`, drawn = o.graph || !mapped;
  return html`<div class="sheet${mapped ? "" : " flat"}">${o.tag ?? ""}<p class="verd h wx" data-verdict>${a}<span>${b}</span></p>${mapped ? html`<div data-draw="map" class="mapbox" ${attrs}></div>` : ""}${drawn ? html`<div class="graph">${o.graph ? tape(r.players.length === 1 ? "How the player held up" : r.crowd ? "How everyone held up" : "How the group held up") : ""}${hasGraph(r) || r.live ? html`<div data-draw="graph" class="graphbox" ${attrs}></div>` : html`<p class="note tight pad">Health: not recorded by this server.</p>`}</div>` : ""}</div>`;
}

export function home(v: View, now: Now, runs: Full[], sampleLive: boolean): string {
  const tag = now.kind === "live" ? html`<p class="tag">${liveTag} ${now.run.place}</p>` : html`<p class="tag"><b>${now.kind === "replay" ? `Replay · ${now.when}` : "Sample"}</b> ${now.run.place}${now.kind === "sample" ? ", a made-up run" : ""}</p>`, view = sheet(now.run, { graph: false, tag });
  return page(v, { title: "FCON", tab: "runs", api: "/api/v1/runs", sample: (sampleLive || runs.length > 0) && runs.every((s) => s.sample), main: html` data-now="${now.kind}" data-feature="${now.address ?? ""}" data-playing="${now.playing ?? ""}" data-at="${now.at.toFixed(1)}" data-speed="${now.speed}"${now.kind === "live" ? html` data-live="/api/v1/runs/${now.address}/live"` : ""}`,
    hero: html`<section class="hero"><h1 class="s">Do or die. Then see what happened.</h1><div><p>FCON draws every dungeon, expedition, and world boss fight on one map, while it's being played: each attempt, each death, and what caused it.</p><a class="act" href="/how">How it works</a></div></section>` },
    html`${now.address ? html`<a class="cover" href="/run/${now.address}" aria-label="Watch this run of ${now.run.place}">${view}</a>` : view}${data("run", now.run)}
<div class="wrap sec">${tape("Public runs")}
${runs.map((s) => runRow(s, v))}${runs.length ? html`<p class="note">A shaded arrow is a boss defeated, and a hollow arrow against a red line is a failed attempt. Runs on different servers or versions share this list, but they're never ranked against each other.</p>` : html`<p class="note">No public runs yet. A run is private until its group makes it public.</p>`}</div>`);
}

/** The first names of a long list, and how many more there are. */
const some = (l: string[], n = 8) => (l.length > n + 1 ? `${l.slice(0, n).join(", ")}, and ${l.length - n} others` : l.join(", "));
const killed = (list: { by: string; n: number; who?: string }[]) => html`<div class="kls">${list.map((k) => html`<div class="kl">${raw(bossSmall(k.by))}<div><b>${k.by}</b><div data-draw="tally" data-n="${k.n}"></div>${k.who ? html`<small>${k.who}</small>` : ""}</div></div>`)}</div>`;

/** With more players than this, the page draws eight for their damage and four for their healing. */
const SHOWN = 12;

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

export function runPage(v: View, s: Full, asked: number | undefined): string {
  const r = s.run, names = labels(r), solo = r.players.length === 1, last = r.attempts.length - 1, at = asked !== undefined && asked >= 0 && asked <= last ? asked : last, who = (i: number) => names[i];
  const heals = r.sends.includes("heal"), hits = r.sends.includes("hit"), num = (yes: boolean, n: number) => (yes ? whole(n) : "Not recorded");
  const stat = html`<div class="stat s">${r.live ? "Live" : r.finished ? "Run complete" : r.missing && s.state === "cut" ? "Cut off" : "Not finished"}<small><span data-clock>${clock(r.length)}</span>, ${deaths(r)}</small></div>`;
  const hero = plainHero(r.place, `${day(r.startedAt, v.zone)}, ${hour(r.startedAt, v.zone)}. ${solo ? "Solo" : groupSize(r.players.length)} on ${serverName(r)}, ${r.difficulty}.`, stat);
  const a = r.attempts[at], here = r.deaths.filter((d) => d.attempt === at), sum = (l: number[]) => l.reduce((x, y) => x + y, 0), sec = Math.max(1, a?.length ?? 1);
  const all = r.players.map((_, i) => i), crowd = all.length > SHOWN, most = (l: number[], n: number, not: number[] = []) => all.filter((i) => !not.includes(i)).sort((x, y) => l[y] - l[x]).slice(0, n);
  const hard = a && crowd ? most(a.damage, 8) : [], shown = a && crowd ? [...hard, ...most(a.healing, SHOWN - 8, hard)] : all;
  const attempts = a && html`<div class="wrap sec" id="attempts">${tape("Attempt by attempt")}<div class="tabs">${r.attempts.map((q, i) => html`<a href="?attempt=${i + 1}#attempts" data-soft${i === at ? raw(' aria-current="true"') : ""}>${little(q, i)}<span>${i + 1}. ${shortName(q.boss)}<small>${outcome(q)}, ${clock(q.length)}</small></span></a>`)}</div>
<div class="att"><div class="boss">${raw(bossPanel(a.boss, a.won, a.left))}<div><h3>${a.boss}, attempt ${a.no}</h3><p class="h wx">${remark(r, at)}</p></div></div>
<div><div class="pl5 hd"><span></span><span></span><span>Damage${hits ? "" : ": not recorded"}</span><span>Healing${heals ? "" : ": not recorded"}</span></div>${shown.map((i) => [r.players[i], i] as const).map(([p, i]) => html`<div class="pl5"><span class="fig">${raw(figure(p, here.some((d) => d.player === i), i))}</span><span><b>${who(i)}</b><small>${p.name ? p.cls : "Name hidden"}${p.guild ? `, ${p.guild}` : ""}</small></span>${hits ? pencilBar(a.damage[i] / Math.max(1, ...a.damage), short(a.damage[i]), i, "", "damage") : html`<span></span>`}${heals ? pencilBar(a.healing[i] / Math.max(1, ...a.healing), short(a.healing[i]), i + 9, "var(--o)", "healing") : html`<span></span>`}</div>`)}${crowd ? html`<p class="note">The eight with the most damage, and four more with the most healing. All ${r.players.length} are in the exact numbers below.</p>` : ""}</div></div>
${bossLoot(a, who)}
<details class="exact"><summary>Show the exact numbers</summary><div class="nums"><h3>${a.boss}, attempt ${a.no}, ${clock(a.length)}</h3>
${table("", ["Player", "Damage", "per sec.", "Healing", "per sec.", "Taken", "Deaths"], [...r.players.map((_, i) => [who(i), num(hits, a.damage[i]), hits ? whole(a.damage[i] / sec) : "", num(heals, a.healing[i]), heals ? whole(a.healing[i] / sec) : "", num(hits, a.taken[i]), here.filter((d) => d.player === i).length]), ...(solo ? [] : [[r.crowd ? "Everyone" : "Group", num(hits, sum(a.damage)), hits ? whole(sum(a.damage) / sec) : "", num(heals, sum(a.healing)), heals ? whole(sum(a.healing) / sec) : "", num(hits, sum(a.taken)), here.length]])])}
${a.detail?.did.length ? html`<h3>What everyone did</h3>${table("left2", ["Player", "Ability", "Total", "Uses", "Critical", "Biggest", "Too much"], a.detail.did.map((u) => [who(u.player), u.ability + (u.heal ? ", healing" : ""), whole(u.total), u.n, `${Math.round((100 * u.crits) / u.n)}%`, whole(u.most), whole(u.over)]))}` : ""}
${a.detail?.took.length ? html`<h3>What hit whom</h3>${table("left2", ["Player", "Ability", "Total", "Hits", "Biggest", "Shielded", "Missed"], a.detail.took.map((u) => [who(u.player), `${u.ability}, ${u.by}`, whole(u.total), u.n, whole(u.most), whole(u.stopped), u.missed]))}` : ""}
${r.deaths.length ? html`<h3>Every death in the run</h3>${table("left", ["Time", "Player", "Cause"], r.deaths.map((d) => [clock(d.t), who(d.player), d.cause + (d.by === GROUND || d.by === UNKNOWN ? "" : ", " + d.by)]))}` : ""}</div></details></div>`;
  const kills = killers(r);
  return page(v, { title: `${r.place} · FCON`, tab: "runs", sample: s.sample, api: `/api/v1/runs/${s.address}`, hero, main: r.live ? html` data-live="/api/v1/runs/${s.address}/live" data-page="1"` : undefined },
    html`${sheet(r, { graph: true, link: true, selected: at })}${data("run", { ...r, attempts: r.attempts.map(({ detail: _, ...q }) => q) })}${attempts || ""}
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

export interface Person { address: string; realm: string; runs: (Full & { slot: number })[]; seen: Seen[] }
export function playerPage(v: View, p: Person): string {
  const s = stats(p.seen), newest = p.runs.find((r) => r.run.players[r.slot]?.name), me = newest?.run.players[newest.slot], name = me?.name ?? "Your page";
  const hero = plainHero(name, me ? `${me.cls} on ${p.realm}.${me.guild ? ` ${me.guild}.` : ""}` : `On ${p.realm}.`, me && html`<div class="moments"><span>${raw(figure(me, false, 3, 118))}</span>${s.moments.length ? html`<ul class="h wx">${s.moments.slice(0, 3).map((m) => html`<li>${m}</li>`)}</ul>` : ""}</div>`), o = { title: `${name} · FCON`, api: `/api/v1/players/${p.address}`, sample: p.runs.some((r) => r.sample), hero };
  if (!p.runs.length) return page(v, o, html`<div class="wrap sec"><p class="lead">No runs yet. After the next dungeon or expedition, it shows up here.</p></div>${secret("its")}`);
  return page(v, o, html`<div class="wrap sec">${facts(s)}</div>${records(s)}
${s.killers.length ? html`<div class="wrap sec">${tape("What gets you")}${killed(s.killers)}</div>` : ""}${runList(p.runs, v, "Runs")}${secret("its")}`);
}

export interface Guild { address: string; realm: string; name: string | null; runs: Full[] }
export function guildPage(v: View, g: Guild): string {
  const name = g.name ?? "Guild", s = stats(g.runs.map((r) => ({ run: r.run, me: -1 }))), members = roster(g.runs.map((r) => r.run), name), o = { title: `${name} · FCON`, api: `/api/v1/guilds/${g.address}`, sample: g.runs.some((r) => r.sample), hero: plainHero(name, `Guild on ${g.realm}.`) };
  if (!g.runs.length) return page(v, o, html`<div class="wrap sec"><p class="lead">No guild runs yet. A run belongs here when more than half the group is from the guild.</p></div>${secret("its")}`);
  return page(v, o, html`<div class="wrap sec">${facts(s)}</div>${records(s)}
${s.killers.length ? html`<div class="wrap sec">${tape("What gets everyone")}${killed(s.killers)}</div>` : ""}
<div class="wrap sec">${tape("Who was there")}<div class="crew">${members.map((m, i) => html`<div>${raw(figure({ cls: m.cls, name: m.name }, false, i, 64))}<span><b>${m.name}</b><small>${m.cls}, ${m.runs} ${plural(m.runs, "run")}</small></span></div>`)}</div></div>${runList(g.runs, v, "Runs with more than half the group from here")}${secret("its")}`);
}

export const howPage = (v: View, keepDays: number) => page(v, { title: "How it works · FCON", tab: "how", hero: plainHero("How it works", "No game server is sending its runs here yet. This is how it works when one does.") }, html`<div class="wrap sec how">
${tape("There's nothing to install")}<p>A WildStar server that works with FCON sends its dungeon and expedition runs here while they're being played. The page of a run fills in as it happens, so others can watch.</p>
${tape("Who can see a run")}<p>There are no accounts here. Every run, player, and guild has a page with an address nobody can guess, and whoever has the address can open it. Your server's own site gives you the address of your page.</p><p>The group can pass on its run's address, or make the run public. Then it's on the front page too.</p>
${tape("Boss loot")}<p>When your server sends loot, each boss attempt lists what dropped and who received it. A roll can finish after the fight. Until the server reports a recipient, the table shows “Unknown.”</p>
${tape("Names")}<p>Everyone who can open a run sees the character and guild names in it. They're the names your server sends, and FCON shows them as they come. Choose how you appear on your server’s site before you join a run. Changing your choice affects future runs only. Your character page can still connect runs under different names.</p>
<p>The front page follows public runs live. Between live runs it plays recent copies with replacement names and IDs supplied by the game server. If none are available, it shows a made-up sample.</p>
${tape("What's kept")}<p><b>Sent here:</b> fights, damage, healing, health, deaths, the place, and character and guild names. <b>Never sent:</b> chat, account names, and email addresses.</p><p>We delete the recording behind a run after ${keepDays} days. The results on its page stay.</p>
${tape("Comparing")}<p>There are no rankings. Two runs can only stand side by side when the place, the difficulty, the group size, the server, and its version are the same.</p>
${tape("For other sites and servers")}<p>Every page has the same content as JSON, linked at its bottom. If you run a WildStar server, any language will do for sending runs here: <a href="/protocol/README.md">read the protocol</a>.</p><p class="note"></p></div>`);
