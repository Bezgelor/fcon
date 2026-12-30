import { bossPanel, bossSmall, figure, star } from "../lib/doodles.ts";
import { hasMap } from "../lib/map.ts";
import { filters, smallArrow } from "../lib/pencil.ts";
import { bossesOf, clock, compareLine, compareTables, groupSize, killers, labels, oneLiner, plural, remark, short, shortName, verdict, whole, wipes } from "../lib/words.ts";
import type { Run } from "../lib/types.ts";
import type { Stored, User } from "./db.ts";
import { data, html, raw, type Html } from "./html.ts";

export interface View { user?: User; zone: string; signInLabel?: string }

const day = (ms: number, zone: string) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: zone });
const shortDay = (ms: number, zone: string) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: zone });
const hour = (ms: number, zone: string) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }) + (zone === "UTC" ? " UTC" : "");
export const serverName = (s: Stored) => (s.version ? `${s.project} ${s.version}` : `${s.realm}, version not known`);
const deaths = (r: Run) => `${r.deaths.length} ${plural(r.deaths.length, "death")}`;
const tape = (t: string) => html`<h2 class="tape">${t}</h2>`;
const strip = (r: Run) => raw(r.attempts.slice(0, 24).map((a, i) => smallArrow(a.won, i)).join(""));
const pencilBar = (share: number, text: string, seed: number, color = "", unit = "") => html`<div data-draw="bar" data-share="${share.toFixed(4)}" data-text="${text}" data-seed="${seed}" data-color="${color}" data-unit="${unit}"></div>`;

export function page(v: View, o: { title: string; tab?: "runs" | "how" | "mine"; hero: Html; sample?: boolean; noindex?: boolean }, body: Html): string {
  const tab = (id: string, href: string, t: string) => html`<a href="${href}"${o.tab === id ? raw(' aria-current="page"') : ""}>${t}</a>`;
  return html`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${o.title}</title>
${o.noindex ? raw('<meta name="robots" content="noindex">') : ""}<link rel="stylesheet" href="/site.css"><link rel="icon" href="/icon.svg"><script type="module" src="/js/client/main.js"></script></head>
<body data-zone="${v.zone}">${raw(filters)}<div class="page">
<header class="paint">${raw(star)}<div class="wrap"><nav class="top" aria-label="Main"><a class="br s" href="/">FCON</a>${tab("runs", "/", "Runs")}${tab("how", "/how", "How it works")}${v.user ? tab("mine", "/mine", "My runs") : v.signInLabel ? tab("mine", "/sign-in", "Sign in") : ""}</nav>${o.hero}</div></header>
${o.sample ? html`<p class="wrap samplenote">Sample. Every player and number here is made up.</p>` : ""}<main>${body}</main>
<footer class="wrap foot">FCON is made by players. It isn't connected to NCSOFT or Carbine Studios.</footer></div></body></html>`.text;
}

const plainHero = (h: string, p: Html | string = "") => html`<section class="mast"><div><h1 class="s">${h}</h1>${p ? html`<p>${p}</p>` : ""}</div></section>`;
export const message = (v: View, title: string, text: string) => page(v, { title: `${title} · FCON`, hero: plainHero(title), noindex: true }, html`<div class="wrap sec"><p class="lead">${text}</p><p class="gap"><a class="act ln" href="/">Back to the runs</a></p></div>`);

function runRow(s: Stored, v: View): Html {
  const r = s.run;
  return html`<a class="op" href="/r/${s.id}"><span><b>${r.place}</b><small>${groupSize(r.players.length)}, ${serverName(s)}</small></span><span class="st wx">${strip(r)}</span><span class="h wx">${oneLiner(r)}</span><span class="r tn">${clock(r.length)}<small>${deaths(r)}</small><small>${shortDay(r.startedAt, v.zone)}</small></span></a>`;
}

/** The map, or for places nobody has drawn yet, the health graph alone. */
function sheet(r: Run, v: View, o: { link?: boolean; selected?: number; graph: boolean }): Html {
  const [a, b] = verdict(r), mapped = hasMap(r);
  const words = o.graph ? html`<p class="verd h wx">${a}<span>${b}</span></p>` : html`<p class="verd h wx">${r.place}<span>${groupSize(r.players.length)}, ${shortDay(r.startedAt, v.zone)}</span></p>`;
  const attrs = html`data-selected="${o.selected ?? -1}" data-link="${o.link ? 1 : ""}"`;
  return html`<div class="sheet${mapped ? "" : " flat"}">${words}${mapped ? html`<div data-draw="map" class="mapbox" ${attrs}></div>` : ""}${o.graph || !mapped ? html`<div class="graph">${o.graph ? tape(r.players.length === 1 ? "How you held up" : "How the group held up") : ""}<div data-draw="graph" class="graphbox" ${attrs}></div></div>` : ""}</div>`;
}

export function home(v: View, runs: Stored[], servers: string[], server: string | undefined): string {
  const top = runs.find((s) => hasMap(s.run)) ?? runs[0], name = (s: string) => (s === "?" ? "Version not known" : s);
  return page(v, { title: "FCON", tab: "runs", sample: runs.some((s) => s.sample), hero: html`<section class="hero"><h1 class="s">Do or die. Then see what happened.</h1><div><p>FCON draws every dungeon and expedition run on one map: each attempt, each death, and what caused it.</p><a class="act" href="/how">How it works</a></div></section>` },
    html`${top ? html`<a class="cover" href="/r/${top.id}" aria-label="Open this run of ${top.run.place}">${sheet(top.run, v, { graph: false })}</a>${data("run", top.run)}` : ""}
<div class="wrap sec">${tape("Latest runs")}${servers.length > 1 ? html`<div class="fil">${[undefined, ...servers].map((s) => html`<a href="${s ? "/?server=" + encodeURIComponent(s) : "/"}"${s === server ? raw(' aria-current="true"') : ""} data-soft>${s ? name(s) : "All servers"}</a>`)}</div>` : ""}
${runs.map((s) => runRow(s, v))}${runs.length ? html`<p class="note">A shaded arrow is a boss defeated, and a hollow arrow against a red line is a failed attempt. Runs on different servers or versions share this list, but they're never ranked against each other.</p>` : html`<p class="note">No runs here yet.</p>`}</div>`);
}

export function runPage(v: View, s: Stored, at: number): string {
  const r = s.run, names = labels(r), solo = r.players.length === 1, hidden = r.players.filter((p) => !p.name).length;
  const who = (i: number) => names[i];
  const hero = html`<section class="mast"><div><h1 class="s">${r.place}</h1><p>${day(r.startedAt, v.zone)}, ${hour(r.startedAt, v.zone)}. ${solo ? "Solo" : groupSize(r.players.length)} on ${serverName(s)}. Reported by one player, not confirmed by the server.</p></div><div class="stat s">${r.finished ? "Run complete" : "Not finished"}<small>${clock(r.length)}, ${deaths(r)}</small></div></section>`;
  const a = r.attempts[at], here = r.deaths.filter((d) => d.attempt === at), sum = (l: number[]) => l.reduce((x, y) => x + y, 0);
  const attempts = a && html`<div class="wrap sec" id="attempts">${tape("Attempt by attempt")}<div class="tabs">${r.attempts.map((q, i) => html`<a href="?attempt=${i + 1}#attempts" data-soft${i === at ? raw(' aria-current="true"') : ""}>${raw(smallArrow(q.won, i))}<span>${i + 1}. ${shortName(q.boss)}<small>${q.won ? "Defeated" : q.left + "% left"}, ${clock(q.length)}</small></span></a>`)}</div>
<div class="att"><div class="boss">${raw(bossPanel(a.boss, a.won, a.left))}<div><h3>${a.boss}, attempt ${a.no}</h3><p class="h wx">${remark(r, at)}</p></div></div>
<div><div class="pl5 hd"><span></span><span></span><span>Damage</span><span>Healing</span></div>${r.players.map((p, i) => html`<div class="pl5"><span class="fig">${raw(figure(p, here.some((d) => d.player === i), i))}</span><span><b>${who(i)}</b><small>${p.name ? p.cls : "Name hidden"}${p.self && v.user && s.mine ? ", you" : ""}</small></span>${pencilBar(a.damage[i] / Math.max(1, ...a.damage), short(a.damage[i]), i, "", "damage")}${pencilBar(a.healing[i] / Math.max(1, ...a.healing), short(a.healing[i]), i + 9, "var(--o)", "healing")}</div>`)}</div></div>
<details class="exact"><summary>Show the exact numbers</summary><div class="nums"><h3>${a.boss}, attempt ${a.no}, ${clock(a.length)}</h3><table><tr><th>Player<th>Damage<th>per sec.<th>Healing<th>per sec.<th>Deaths</tr>${r.players.map((_, i) => html`<tr><td>${who(i)}<td>${whole(a.damage[i])}<td>${whole(a.damage[i] / a.length)}<td>${whole(a.healing[i])}<td>${whole(a.healing[i] / a.length)}<td>${here.filter((d) => d.player === i).length}</tr>`)}${solo ? "" : html`<tr><td><b>Group</b><td>${whole(sum(a.damage))}<td>${whole(sum(a.damage) / a.length)}<td>${whole(sum(a.healing))}<td>${whole(sum(a.healing) / a.length)}<td>${here.length}</tr>`}</table>
${r.deaths.length ? html`<h3>Every death in the run</h3><table class="left"><tr><th>Time<th>Player<th>Cause</tr>${r.deaths.map((d) => html`<tr><td>${clock(d.t)}<td>${who(d.player)}<td>${d.cause}${d.by === "The ground" || d.by === "Not known" ? "" : ", " + d.by}</tr>`)}</table>` : ""}</div></details></div>`;
  const kills = killers(r);
  return page(v, { title: `${r.place} · FCON`, tab: "runs", sample: s.sample, noindex: !s.listed, hero },
    html`${sheet(r, v, { graph: true, link: true, selected: at })}${data("run", r)}${attempts || ""}
<div class="wrap sec">${kills.length ? html`${tape(solo ? "What killed you" : "What killed whom")}<div class="kls">${kills.map((k) => html`<div class="kl">${raw(bossSmall(k.by))}<div><b>${k.by}</b><div data-draw="tally" data-n="${k.n}"></div>${solo ? "" : html`<small>${k.who.map((n, i) => (n ? who(i) + (n > 1 ? ` ×${n}` : "") : "")).filter(Boolean).join(", ")}</small>`}</div></div>`)}</div>` : ""}
<p class="gap"><a class="act ln" href="/r/${s.id}/compare">Compare with another run</a></p>
${hidden && !solo ? html`<p class="note tight">Players who haven't agreed to show their names appear by class only. FCON was never sent their names.</p>` : ""}
${s.mine ? owner(s) : html`<details class="report"><summary>Report this run</summary><form method="post" action="/r/${s.id}/report"><label for="why">What's wrong with it?</label><textarea id="why" name="reason" maxlength="500" required rows="3"></textarea><button class="act ln">Send the report</button></form></details>`}</div>`);
}

const owner = (s: Stored) => html`<div class="own"><h3>This is your run</h3><p>${s.listed ? "It's in the public list." : "Only people with its link can see it."}</p><div class="row"><form method="post" action="/r/${s.id}/listed"><input type="hidden" name="on" value="${s.listed ? "" : "1"}"><button class="act ln">${s.listed ? "Take it off the list" : "Put it in the public list"}</button></form>
${s.run.players.some((p) => p.name) ? html`<form method="post" action="/r/${s.id}/hide-name"><button class="act ln">Hide my name</button></form>` : ""}<a class="act ln warn" href="/r/${s.id}/delete">Delete it</a></div></div>`;

export const confirmDelete = (v: View, s: Stored | null) =>
  page(v, { title: "Delete · FCON", tab: "mine", noindex: true, hero: plainHero(s ? "Delete this run?" : "Delete all your runs?") }, html`<div class="wrap sec"><p class="lead">${s ? `${s.run.place}, ${day(s.run.startedAt, v.zone)}. The page and the recording are both deleted.` : "Every page and every recording you shared is deleted."} This can't be undone. The copy on your own computer stays.</p><div class="row gap"><form method="post" action="${s ? `/r/${s.id}/delete` : "/mine/delete"}"><button class="act ln warn">Delete</button></form><a class="act ln" href="${s ? "/r/" + s.id : "/mine"}">Keep ${s ? "it" : "them"}</a></div></div>`);

export function comparePage(v: View, a: Stored, others: Stored[], b: Stored | undefined): string {
  const A = a.run, dayA = shortDay(A.startedAt, v.zone), same = `the same place, group size, server, and version`;
  const hero = plainHero("Same place, two runs", `${A.place}, ${groupSize(A.players.length)}, ${serverName(a)}. ${dayA}${b ? " against:" : "."}`);
  if (!b) return page(v, { title: "Compare · FCON", tab: "runs", noindex: true, sample: a.sample, hero }, html`<div class="wrap sec"><p class="lead">${a.version ? `There's no other run to set beside this one yet. It needs ${same}.` : "This server's version isn't known, so its runs can't be compared fairly."}</p><p class="gap"><a class="act ln" href="/r/${a.id}">Back to the run</a></p></div>`);
  const B = b.run, dayB = shortDay(B.startedAt, v.zone), nameA = dayA === dayB ? "This run" : dayA, nameB = dayA === dayB ? "The other run" : dayB, long = Math.max(A.length, B.length);
  const pair = (t: string, f: (r: Run, color: string, seed: number) => Html) => html`<div class="ct"><b>${t}</b><div><em>${nameA}</em>${f(A, "var(--a)", 1)}<em>${nameB}</em>${f(B, "var(--o)", 2)}</div></div>`;
  const win = (r: Run, boss: string) => r.attempts.find((x) => x.boss === boss && x.won)?.length;
  return page(v, { title: "Compare · FCON", tab: "runs", noindex: true, sample: a.sample || b.sample, hero }, html`<div class="wrap"><div class="pick">${others.map((o) => html`<a href="/r/${a.id}/compare?with=${o.id}" data-soft${o.id === b.id ? raw(' aria-current="true"') : ""}><b>${shortDay(o.run.startedAt, v.zone)}</b>${clock(o.run.length)}, ${deaths(o.run)}</a>`)}</div></div>
<div class="sheet"><p class="cv h wx">${compareLine(A, B, nameB)}</p><p class="lane">${nameA}, ${clock(A.length)}</p><div data-draw="graph" data-run="run" data-plain="1" data-span="${long}" class="lanebox"></div><p class="lane">${nameB}, ${clock(B.length)}</p><div data-draw="graph" data-run="other" data-plain="1" data-span="${long}" class="lanebox"></div></div>${data("run", A)}${data("other", B)}
<div class="wrap sec">${tape("Side by side")}${pair("Length", (r, c, s) => pencilBar(r.length / long, clock(r.length), s, c))}${pair("Deaths", (r, c) => html`<div data-draw="tally" data-n="${r.deaths.length}" data-color="${c}"></div>`)}${pair("Failed attempts", (r, c) => html`<div data-draw="tally" data-n="${wipes(r)}" data-color="${c}"></div>`)}
${bossesOf(A).filter((x) => win(A, x) && win(B, x)).map((x, i) => pair(`${shortName(x)}, winning attempt`, (r, c, s) => pencilBar(win(r, x)! / Math.max(win(A, x)!, win(B, x)!), clock(win(r, x)!), s + i * 3 + 3, c)))}
<details class="exact"><summary>Show the exact numbers</summary><div class="nums">${compareTables(A, B).map((t) => html`<h3>${t.title}</h3><table><tr><th><th>${nameA}<th>${nameB}<th>Difference</tr>${t.rows.map((x) => html`<tr><td>${x.label}<td>${x.a}<td>${x.b}<td class="${x.better > 0 ? "up2" : x.better < 0 ? "dn2" : ""}">${x.diff}${x.better ? (x.better > 0 ? " better" : " worse") : ""}</tr>`)}</table>`)}</div></details><p class="note"></p></div>`);
}

export function minePage(v: View, runs: Stored[], hasKey: boolean, fresh?: string): string {
  return page(v, { title: "My runs · FCON", tab: "mine", noindex: true, hero: plainHero("My runs", `Signed in as ${v.user!.label}.`) }, html`<div class="wrap sec">${tape("Your key for DRED")}
${fresh ? html`<p class="lead">Copy this key into the FCON plugin in DRED. It's shown only once.</p><p class="key tn">${fresh}</p>` : html`<p class="lead">${hasKey ? "DRED is connected with a key. A new key replaces it, and the old one stops working." : "The FCON plugin in DRED needs a key to share your runs. Sharing stays off until you turn it on there."}</p>`}
<form method="post" action="/mine/key" class="gap"><button class="act ln">${hasKey || fresh ? "Make a new key" : "Make a key"}</button></form></div>
<div class="wrap sec">${tape("Runs you've shared")}${runs.length ? runs.map((s) => runRow(s, v)) : html`<p class="lead">None yet.</p>`}
<div class="row gap">${runs.length ? html`<a class="act ln warn" href="/mine/delete">Delete all my runs</a>` : ""}<form method="post" action="/sign-out"><button class="act ln">Sign out</button></form></div><p class="note"></p></div>`);
}

export const howPage = (v: View, keepDays: number) => page(v, { title: "How it works · FCON", tab: "how", hero: plainHero("How it works", "The plugin isn't out yet. This is how it will work.") }, html`<div class="wrap sec how">
${tape("On your computer")}<ol><li>Install the FCON plugin in DRED. It adds a small addon to the game.</li><li>Play a dungeon or an expedition. The addon records the fights.</li><li>Look at your run in DRED. That works without an account, and nothing leaves your computer.</li></ol>
${tape("If you share a run")}<p>Sharing is off until you turn it on. A shared run gets a link, and only people with that link can see it. You can also put it in the public list.</p>
<p><b>Sent:</b> fights, damage, healing, health, deaths, the place, and the server's name.</p><p><b>Never sent:</b> your chat, and the names of other players. DRED replaces their names with their class first. Your own name is sent only if you choose to show it.</p>
<p>You can delete one run or all of them at any time. We delete the recording behind a run after ${keepDays} days. The results on its page stay until you delete them.</p>
${tape("How far to trust it")}<p>A recording comes from one player's computer, and it can be edited. That's why there are no rankings. FCON compares runs only when the place, the group size, the server, and the version are the same.</p><p class="note"></p></div>`);

export const signInPage = (v: View, demo: boolean) => page(v, { title: "Sign in · FCON", tab: "mine", noindex: true, hero: plainHero("Sign in") }, html`<div class="wrap sec"><p class="lead">You only need this to share runs. Looking at them works without it.</p><div class="row gap">${demo ? ["Test Player", "Another Player"].map((n) => html`<form method="post" action="/demo/sign-in"><input type="hidden" name="as" value="${n}"><button class="act ln">Sign in as ${n}</button></form>`) : ""}${v.signInLabel && !demo ? html`<form method="post" action="/sign-in/start"><button class="act ln">Sign in with ${v.signInLabel}</button></form>` : ""}</div></div>`);
