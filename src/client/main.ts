import { ruler, twin } from "../lib/curves.ts";
import { graph, hasGraph, liveSpan } from "../lib/graph.ts";
import { map } from "../lib/map.ts";
import { bar, ids, spread, tally } from "../lib/pencil.ts";
import { AFTER, showing, type Reel1 } from "../lib/fight.ts";
import { grow, reel, runAt, type More } from "../lib/play.ts";
import type { Run } from "../lib/types.ts";
import { clock, verdict } from "../lib/words.ts";
import { FightView, type Source } from "./fight.ts";
import { keepOver, over } from "./over.ts";

/* The server writes the page. This file only draws what depends on the width, and swaps pages without a jump. */
ids.prefix = "c";
const all = (q: string, r: ParentNode = document) => [...r.querySelectorAll<HTMLElement>(q)];
const runOf = (id: string): Run => JSON.parse(document.getElementById(id)!.textContent!);

/** The run as it stands now, while it's live or played again. It replaces the one the page came with. */
let current: Run | undefined, paper: number | undefined;

function draw(only = "[data-draw]"): void {
  const runs = new Map<string, Run>(current ? [["run", current]] : []), run = (id = "run") => runs.get(id) ?? runs.set(id, runOf(id)).get(id)!;
  for (const el of all(only)) {
    const w = el.clientWidth, d = el.dataset;
    if (!w) continue;
    const selected = Number(d.selected ?? -1);
    if (d.draw === "map") el.innerHTML = map(run(d.run), w, { selected, link: d.link ? (i) => `?attempt=${i + 1}#attempts` : undefined });
    else if (d.draw === "graph") el.innerHTML = !hasGraph(run(d.run)) ? "" : graph(run(d.run), w, { selected, plain: !!d.plain, span: d.span ? Number(d.span) : d.run ? undefined : paper ?? (run().live ? liveSpan(run()) : undefined), height: d.plain ? 170 : undefined });
    else if (d.draw === "twin" || d.draw === "ruler") { const x = JSON.parse(document.getElementById("twins")!.textContent!) as Twins, l = x.lanes[Number(d.lane)]; el.innerHTML = l ? twin(l.lines, x.ends, w, 84, { length: x.length, top: l.top, colors: ["var(--a)", "var(--o)"], seed: 11 + Number(d.lane) * 7, deaths: l.deaths }) : ruler(w, x.length); }
    else if (d.draw === "spread") el.innerHTML = spread(w, d.at!.split(" ").map(Number), d.color || "var(--a)", Number(d.seed));
    else if (d.draw === "tally") el.innerHTML = tally(w, Number(d.n), d.color || "var(--foe)");
    else if (d.draw === "bar") { const narrow = !!d.unit && document.querySelector(".page")!.clientWidth <= 560; el.innerHTML = bar(w, Number(d.share), d.text! + (narrow ? " " + d.unit : ""), d.color || "var(--a)", Number(d.seed), narrow ? 122 : 58); }
  }
}

/** What the side-by-side page draws: two lines in each lane. */
interface Twins { length: number; ends: number[]; lanes: { top: number; lines: [number, number][][]; deaths: number[][] }[] }
/** The run for the graphs over time: the page's own, or the newest while it's live. */
const graphs = () => over(() => current ?? runOf("run"));

/** Loads a page and swaps the parts that differ, so choosing an attempt doesn't jump or flash. Falls back to a normal visit. */
async function visit(url: string, push: boolean, quiet = false): Promise<void> {
  try {
    const res = await fetch(url), next = new DOMParser().parseFromString(await res.text(), "text/html"), now = document.querySelector("main"), then = next.querySelector("main");
    if (!res.ok || !now || !then) throw new Error();
    const opened = ["details.exact", "details.take"].filter((q) => all(q).some((d) => (d as HTMLDetailsElement).open)), focus = document.activeElement?.getAttribute("href");
    // While a run is going on, its sheet stays: a fight may be playing on it.
    keepOver(then);
    const sheet = now.querySelector(".sheet"), fresh = then.querySelector(".sheet");
    if (quiet && sheet && fresh) {
      const all = [...then.childNodes], i = all.indexOf(fresh);
      for (const x of [...now.childNodes]) if (x !== sheet) x.remove();
      sheet.before(...all.slice(0, i)); sheet.after(...all.slice(i + 1));
    } else now.replaceWith(then);
    document.title = next.title;
    for (const d of opened.flatMap((q) => all(q))) (d as HTMLDetailsElement).open = true;
    if (push) history.pushState(null, "", url);
    draw(); graphs();
    if (focus) all("a[data-soft]").find((a) => a.getAttribute("href") === focus)?.focus({ preventScroll: true });
  } catch { if (!quiet) location.href = url; }
}
document.addEventListener("click", (e) => {
  const a = (e.target as Element).closest?.("a[data-soft]");
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  void visit(new URL(a.getAttribute("href")!, location.href).href, true);
});
addEventListener("popstate", () => void visit(location.href, false));

/* One small label for everything that has more to say. */
const label = document.createElement("div");
label.id = "tip"; label.hidden = true; label.setAttribute("role", "status");
document.body.append(label);
const point = (e: PointerEvent) => {
  const m = (e.target as Element).closest?.("[data-tip]");
  label.hidden = !m;
  if (!m) return;
  label.textContent = m.getAttribute("data-tip");
  label.style.left = Math.max(6, Math.min(innerWidth - label.offsetWidth - 6, e.clientX + 12)) + "px";
  label.style.top = (e.clientY - label.offsetHeight - 12 < 4 ? e.clientY + 18 : e.clientY - label.offsetHeight - 12) + "px";
};
document.addEventListener("pointermove", point); document.addEventListener("pointerdown", point);
document.addEventListener("scroll", () => { label.hidden = true; }, { passive: true });

/* The map draws itself once, on the first look. */
document.documentElement.classList.add("first");
setTimeout(() => document.documentElement.classList.remove("first"), 3500);
draw(); graphs();
void document.fonts.ready.then(() => draw());
let width = innerWidth;
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; draw(); graphs(); } });

/* ---------- a run that's going on, or an older one played again ---------- */
/** Plays the fight that's going on, in place of the map. Between fights the map is back. */
class Stage {
  private view: FightView | undefined;
  private readonly seen = new Map<number, Reel1>();
  private readonly asked = new Set<number>();
  private readonly from: Source;
  /** Where to get a fight that's over, if the page doesn't get its blows as they happen. */
  private readonly fights: ((n: number) => string) | undefined;
  constructor(from: Source, fights?: (n: number) => string) { this.from = from; this.fights = fights; }
  show(run: Run): boolean {
    const box = document.querySelector<HTMLElement>("main [data-stage]"), i = showing(run, run.length), sheet = box?.closest(".sheet");
    if (!box || !sheet) return false;
    sheet.classList.toggle("fighting", i >= 0);
    if (i < 0) { this.view?.stop(); return false; }
    const fresh = this.view?.attempt !== i;
    (this.view ??= new FightView(box, this.from)); box.hidden = false; this.view.set(run, i);
    const known = this.seen.get(i);
    if (fresh && known) this.view.add({ ...known, whole: true }); else if (!known && this.fights && !this.asked.has(i)) { this.asked.add(i); void this.fetch(i); }
    return true;
  }
  /** Live blows. They're kept, because they can come before the page shows the fight. */
  add(x: Reel1 & { whole?: boolean }): void {
    const known = this.seen.get(x.attempt);
    this.seen.clear(); this.seen.set(x.attempt, known && !x.whole ? { ...x, beats: known.beats.concat(x.beats) } : x);
    this.view?.add({ ...this.seen.get(x.attempt)!, whole: true });
  }
  private async fetch(i: number): Promise<void> {
    try { const res = await fetch(this.fights!(i)); if (!res.ok) return; const f = await res.json() as Reel1; this.seen.set(i, f); this.view?.add({ ...f, whole: true }); } catch { /* The fight still shows, without its blows. */ }
  }
  stop(): void { this.view?.stop(); document.querySelector(".sheet.fighting")?.classList.remove("fighting"); }
}
const DRAWN = '[data-draw="map"],[data-draw="graph"]', page = document.querySelector("main")!.dataset;
let last = "", drawn = 0;
/** Draws what changed. The map only when there's something new on it, because it's the slow part. */
function show(stage?: Stage): void {
  if (!current || document.hidden) return;
  const was = !!document.querySelector(".sheet.fighting"), fight = !!stage?.show(current);
  // The map had no size while a fight was on top of it.
  if (was && !fight) last = "";
  const news = JSON.stringify([current.deaths.length, current.attempts.map((a) => [a.won, a.going, a.left])]), [a, b] = verdict(current);
  for (const v of all("[data-verdict]")) { const s = document.createElement("span"); s.textContent = b; v.replaceChildren(a, s); }
  for (const c of all("[data-clock]")) c.textContent = clock(current.length);
  if (news !== last) draw(DRAWN); else if (Date.now() - drawn > 1900) draw('[data-draw="graph"]'); else return;
  last = news; drawn = Date.now();
}
function watch(page: DOMStringMap): () => void {
  const feed = new EventSource(page.live!), whole = !!page.page;
  // Our clock runs on between two messages, so the fight doesn't move in steps.
  let told = 0, heard = performance.now();
  const stage = new Stage({ head: () => told + Math.min(1.5, (performance.now() - heard) / 1000), speed: 1, smooth: true });
  const hear = () => { const now = Math.max(told, told + Math.min(1.5, (performance.now() - heard) / 1000)); told = current!.attempts.at(-1)?.going ? Math.max(current!.length, Math.min(now, current!.length + 1)) : current!.length; heard = performance.now(); };
  const shapeOf = (r: Run) => JSON.stringify([r.deaths.length, r.attempts.map((a) => [!!a.going, a.loot?.map((d) => d.awards.length)]), r.players.map((p) => p.name)]);
  let shape = whole ? shapeOf(runOf("run")) : "", fetched = Date.now(), busy = false;
  const come = async () => {
    show(stage);
    // The tables below the map come from the server: at once when something happened, and every few seconds in a fight.
    if (!whole || busy || document.hidden) return;
    const now = shapeOf(current!), fighting = current!.attempts.some((a) => a.going);
    if (now === shape && !(fighting && Date.now() - fetched > 5000)) return;
    shape = now;
    busy = true; fetched = Date.now();
    try { await visit(location.href, false, true); } finally { busy = false; }
  };
  if (current) { hear(); show(stage); }
  feed.addEventListener("run", (e) => { current = JSON.parse(e.data); hear(); void come(); });
  feed.addEventListener("beats", (e) => stage.add(JSON.parse(e.data)));
  feed.addEventListener("more", (e) => { if (current) { current = grow(current, JSON.parse(e.data) as More); hear(); void come(); } });
  feed.addEventListener("over", () => { feed.close(); if (whole) setTimeout(() => location.reload(), document.querySelector(".sheet.fighting") ? AFTER * 500 : 300); });
  const redraw = () => { last = ""; if (current) void come(); };
  document.addEventListener("visibilitychange", redraw);
  return () => { feed.close(); stage.stop(); document.removeEventListener("visibilitychange", redraw); };
}

/** Follow one shared selection without reloading the page or interrupting a direct run link. */
function home(): void {
  let main = document.querySelector("main")!, stop: (() => void) | undefined, checking = false;
  const play = () => {
    const page = main.dataset, film = runOf("run");
    last = ""; paper = undefined;
    if (page.live) {
      current = film;
      stop = watch(page);
      return;
    }
    const tape = reel(film), from = performance.now() - tape.wall(Number(page.at)) * 1000, now = () => tape.at((performance.now() - from) / 1000);
    const stage = new Stage({ head: now, speed: Number(page.speed) }, (n) => (page.feature ? `/page/runs/${page.feature}/fights/${n + 1}` : `/page/now/fights/${n + 1}?playing=${page.playing}`));
    paper = film.length;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const t = now();
      current = runAt(film, t);
      // The outcome stays for a moment, and only the finished run has it.
      if (t >= film.length) current = film;
      show(stage);
      if (t < film.length) timer = setTimeout(step, 500);
    };
    step();
    stop = () => { clearTimeout(timer); stage.stop(); };
  };
  const follow = async () => {
    if (document.hidden || checking) return;
    checking = true;
    try {
      const options = { cache: "no-store", signal: AbortSignal.timeout(8000) } as const;
      const res = await fetch("/page/now", options);
      if (!res.ok) return;
      const { kind, address, playing } = await res.json(), page = main.dataset;
      if (kind === page.now && address === page.feature && playing === page.playing) return;
      const fresh = await fetch("/", options);
      if (!fresh.ok) return;
      const doc = new DOMParser().parseFromString(await fresh.text(), "text/html"), next = doc.querySelector("main");
      if (!next?.dataset.now || !next.querySelector("#run")) return;
      const focus = main.contains(document.activeElement) ? document.activeElement?.getAttribute("href") : null;
      stop?.();
      document.querySelector(".samplenote")?.remove();
      const note = doc.querySelector(".samplenote");
      if (note) main.before(note);
      main.replaceWith(next); main = next;
      play();
      if (focus) all("a", main).find((a) => a.getAttribute("href") === focus)?.focus({ preventScroll: true });
    } catch { /* Keep the current picture through a temporary outage. */ }
    finally { checking = false; }
  };
  play();
  setInterval(follow, 4000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { last = ""; show(); void follow(); } });
}
/** The page's numbers as text. The browser only lets us copy right after a click, so it gets a promise. */
document.addEventListener("click", async (e) => {
  const b = (e.target as Element).closest?.<HTMLButtonElement>("button[data-copy]");
  if (!b) return;
  const was = b.textContent!, get = async () => { const res = await fetch(b.dataset.copy!); if (!res.ok) throw new Error(); return res.text(); };
  try {
    if (typeof ClipboardItem === "function") await navigator.clipboard.write([new ClipboardItem({ "text/plain": get().then((t) => new Blob([t], { type: "text/plain" })) })]); else await navigator.clipboard.writeText(await get());
    b.textContent = "Copied";
  } catch { b.textContent = "Copying didn't work"; }
  setTimeout(() => { b.textContent = was; }, 2500);
});
/** A finished fight, from its start, when somebody asks for it. */
let own: FightView | undefined;
document.addEventListener("click", async (e) => {
  const b = (e.target as Element).closest?.<HTMLButtonElement>("button[data-watch]"), box = b?.closest("#attempts")?.querySelector<HTMLElement>("[data-fight]");
  if (!b || !box) return;
  const run = runOf("run"), i = Number(b.dataset.attempt);
  b.disabled = true;
  try {
    const res = await fetch(b.dataset.watch!);
    if (!res.ok) { b.textContent = "The recording of this fight is gone"; return; }
    const f = await res.json() as Reel1;
    own?.stop(); own = new FightView(box, { head: () => Infinity, speed: 1, own: true }); own.set(run, i); own.add({ ...f, whole: true });
    b.hidden = true; box.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  } catch { b.disabled = false; }
});
if (page.now) home();
else if (page.live) watch(page);

/* Dates on the page follow the player's own calendar. */
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
if (zone && zone !== document.body.dataset.zone) {
  document.cookie = `zone=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
  if (!sessionStorage.getItem("zoned")) { sessionStorage.setItem("zoned", "1"); location.reload(); }
}
