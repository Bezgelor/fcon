import { graph } from "../lib/graph.ts";
import { map } from "../lib/map.ts";
import { bar, ids, tally } from "../lib/pencil.ts";
import type { Run } from "../lib/types.ts";

/* The server writes the page. This file only draws what depends on the width, and swaps pages without a jump. */
ids.prefix = "c";
const all = (q: string, r: ParentNode = document) => [...r.querySelectorAll<HTMLElement>(q)];
const runOf = (id: string): Run => JSON.parse(document.getElementById(id)!.textContent!);

function draw(): void {
  const runs = new Map<string, Run>(), run = (id = "run") => runs.get(id) ?? runs.set(id, runOf(id)).get(id)!;
  for (const el of all("[data-draw]")) {
    const w = el.clientWidth, d = el.dataset;
    if (!w) continue;
    const selected = Number(d.selected ?? -1);
    if (d.draw === "map") el.innerHTML = map(run(d.run), w, { selected, link: d.link ? (i) => `?attempt=${i + 1}#attempts` : undefined });
    else if (d.draw === "graph") el.innerHTML = graph(run(d.run), w, { selected, plain: !!d.plain, span: d.span ? Number(d.span) : undefined, height: d.plain ? 170 : undefined });
    else if (d.draw === "tally") el.innerHTML = tally(w, Number(d.n), d.color || "var(--foe)");
    else if (d.draw === "bar") { const narrow = !!d.unit && document.querySelector(".page")!.clientWidth <= 560; el.innerHTML = bar(w, Number(d.share), d.text! + (narrow ? " " + d.unit : ""), d.color || "var(--a)", Number(d.seed), narrow ? 122 : 58); }
  }
}

/** Loads a page and swaps the parts that differ, so choosing an attempt doesn't jump or flash. Falls back to a normal visit. */
async function visit(url: string, push: boolean): Promise<void> {
  try {
    const res = await fetch(url), next = new DOMParser().parseFromString(await res.text(), "text/html"), now = document.querySelector("main"), then = next.querySelector("main");
    if (!res.ok || !now || !then) throw new Error();
    const open = all("details.exact").some((d) => (d as HTMLDetailsElement).open), focus = document.activeElement?.getAttribute("href");
    now.replaceWith(then); document.title = next.title;
    if (open) for (const d of all("details.exact")) (d as HTMLDetailsElement).open = true;
    if (push) history.pushState(null, "", url);
    draw();
    if (focus) all("a[data-soft]").find((a) => a.getAttribute("href") === focus)?.focus({ preventScroll: true });
  } catch { location.href = url; }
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
void document.fonts.ready.then(draw);
let width = innerWidth;
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; draw(); } });

/* Dates on the page follow the player's own calendar. */
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
if (zone && zone !== document.body.dataset.zone) {
  document.cookie = `zone=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
  if (!sessionStorage.getItem("zoned")) { sessionStorage.setItem("zoned", "1"); location.reload(); }
}
