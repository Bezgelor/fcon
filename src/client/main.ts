import { graph, hasGraph, liveSpan } from "../lib/graph.ts";
import { map } from "../lib/map.ts";
import { bar, ids, tally } from "../lib/pencil.ts";
import { grow, runAt, type More } from "../lib/play.ts";
import type { Run } from "../lib/types.ts";
import { clock, verdict } from "../lib/words.ts";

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
    else if (d.draw === "tally") el.innerHTML = tally(w, Number(d.n), d.color || "var(--foe)");
    else if (d.draw === "bar") { const narrow = !!d.unit && document.querySelector(".page")!.clientWidth <= 560; el.innerHTML = bar(w, Number(d.share), d.text! + (narrow ? " " + d.unit : ""), d.color || "var(--a)", Number(d.seed), narrow ? 122 : 58); }
  }
}

/** Loads a page and swaps the parts that differ, so choosing an attempt doesn't jump or flash. Falls back to a normal visit. */
async function visit(url: string, push: boolean, quiet = false): Promise<void> {
  try {
    const res = await fetch(url), next = new DOMParser().parseFromString(await res.text(), "text/html"), now = document.querySelector("main"), then = next.querySelector("main");
    if (!res.ok || !now || !then) throw new Error();
    const open = all("details.exact").some((d) => (d as HTMLDetailsElement).open), focus = document.activeElement?.getAttribute("href");
    now.replaceWith(then); document.title = next.title;
    if (open) for (const d of all("details.exact")) (d as HTMLDetailsElement).open = true;
    if (push) history.pushState(null, "", url);
    draw();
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
draw();
void document.fonts.ready.then(() => draw());
let width = innerWidth;
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; draw(); } });

/* ---------- a run that's going on, or an older one played again ---------- */
const DRAWN = '[data-draw="map"],[data-draw="graph"]', page = document.querySelector("main")!.dataset;
let last = "", drawn = 0;
/** Draws what changed. The map only when there's something new on it, because it's the slow part. */
function show(): void {
  if (!current || document.hidden) return;
  const news = JSON.stringify([current.deaths.length, current.attempts.map((a) => [a.won, a.going, a.left])]), [a, b] = verdict(current);
  for (const v of all("[data-verdict]")) { const s = document.createElement("span"); s.textContent = b; v.replaceChildren(a, s); }
  for (const c of all("[data-clock]")) c.textContent = clock(current.length);
  if (news !== last) draw(DRAWN); else if (Date.now() - drawn > 1900) draw('[data-draw="graph"]'); else return;
  last = news; drawn = Date.now();
}
function watch(page: DOMStringMap): () => void {
  const feed = new EventSource(page.live!), whole = !!page.page;
  const shapeOf = (r: Run) => JSON.stringify([r.deaths.length, r.attempts.map((a) => [!!a.going, a.loot?.map((d) => d.awards.length)]), r.players.map((p) => p.name)]);
  let shape = whole ? shapeOf(runOf("run")) : "", fetched = Date.now(), busy = false;
  const come = async () => {
    show();
    // The tables below the map come from the server: at once when something happened, and every few seconds in a fight.
    if (!whole || busy || document.hidden) return;
    const now = shapeOf(current!), fighting = current!.attempts.some((a) => a.going);
    if (now === shape && !(fighting && Date.now() - fetched > 5000)) return;
    shape = now;
    busy = true; fetched = Date.now();
    try { await visit(location.href, false, true); } finally { busy = false; }
  };
  feed.addEventListener("run", (e) => { current = JSON.parse(e.data); void come(); });
  feed.addEventListener("more", (e) => { if (current) { current = grow(current, JSON.parse(e.data) as More); void come(); } });
  feed.addEventListener("over", () => { feed.close(); if (whole) setTimeout(() => location.reload(), 300); });
  const redraw = () => { last = ""; if (current) void come(); };
  document.addEventListener("visibilitychange", redraw);
  return () => { feed.close(); document.removeEventListener("visibilitychange", redraw); };
}

/** Follow one shared selection without reloading the page or interrupting a direct run link. */
function home(): void {
  let main = document.querySelector("main")!, stop: (() => void) | undefined, checking = false;
  const play = () => {
    const page = main.dataset, film = runOf("run");
    last = ""; paper = undefined;
    if (page.live) {
      current = film; show();
      stop = watch(page);
      return;
    }
    const at = Number(page.at), speed = Number(page.speed), from = performance.now();
    paper = film.length;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const t = at + ((performance.now() - from) / 1000) * speed;
      current = runAt(film, t);
      show();
      if (t < film.length) timer = setTimeout(step, 500);
    };
    step();
    stop = () => clearTimeout(timer);
  };
  const follow = async () => {
    if (document.hidden || checking) return;
    checking = true;
    try {
      const options = { cache: "no-store", signal: AbortSignal.timeout(8000) } as const;
      const res = await fetch("/api/v1/now/selection", options);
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
if (page.now) home();
else if (page.live) watch(page);

/* Dates on the page follow the player's own calendar. */
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
if (zone && zone !== document.body.dataset.zone) {
  document.cookie = `zone=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
  if (!sessionStorage.getItem("zoned")) { sessionStorage.setItem("zoned", "1"); location.reload(); }
}
