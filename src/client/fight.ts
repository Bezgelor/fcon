import { boss, figure, levelOf, sign, struck } from "../lib/doodles.ts";
import { AFTER, BOSS, calls, parts, type Beat, type Blow, type Health, type Reel1 } from "../lib/fight.ts";
import { cross, f1, rng, type Point } from "../lib/pencil.ts";
import type { Run } from "../lib/types.ts";
import { clock, labels, plural, shortName, whole } from "../lib/words.ts";

/* One boss fight, played out in pencil. Who hit whom is from the server; where everybody stands is only drawn. */

/** What the view reads: the newest moment there is, and how fast time goes when somebody looks back. */
export interface Source { head(): number; speed: number; smooth?: boolean; /** Watching a finished fight from its start. */ own?: boolean }
const WINDOW = 10, ROWS = 6, MOST_MARKS = 70, calm = matchMedia("(prefers-reduced-motion: reduce)");
const el = (tag: string, cls = "", text = ""): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const svg = (tag: string, o: Record<string, string | number>, text = ""): SVGElement => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in o) e.setAttribute(k, String(o[k])); if (text) e.textContent = text; return e; };
const picture = (cls: string) => { const s = svg("svg", { "aria-hidden": "true" }); s.setAttribute("class", cls); return s; };
const again = (e: Element, cls: string) => { e.classList.remove(cls); void (e as HTMLElement).offsetWidth; e.classList.add(cls); };
const near = (size: number) => (Math.random() - 0.5) * size;
interface Man { slot: number; box: HTMLElement; body: HTMLElement; name: HTMLElement; hp: HTMLElement; at: { x: number; y: number }; dead?: boolean; look?: string }
interface Lane { slot: number; row: HTMLElement; bar: HTMLElement; n: HTMLElement; star: HTMLElement; about: HTMLElement }

export class FightView {
  attempt = -1;
  private run!: Run;
  private beats: Beat[] = [];
  private cast: number[] = [];
  private names: string[] = [];
  private short: string[] = [];
  private t = 0;
  private behind = false;
  private me = -1;
  private men = new Map<number, Man>();
  private boards: { kind: "d" | "h"; box: HTMLElement; lanes: Map<number, Lane> }[] = [];
  private lines: string[] = [];
  private bossAt = { x: 0, y: 0, size: 0 };
  private width = 0;
  private low = 101;
  private done = false;
  private drawn = 0;
  private last = 0;
  private frame = 0;
  private dead = new Set<number>();
  private readonly from: Source;
  private readonly host: HTMLElement;
  private readonly stage = el("div", "fv-stage");
  private readonly ground = picture("fv-ground");
  private readonly marks = picture("fv-marks");
  private readonly beast = el("div", "fv-boss");
  private readonly left = el("div", "fv-left h");
  private readonly said = el("div", "fv-say h");
  private readonly crowd = el("div", "fv-crowd h");
  private readonly title = el("span");
  private readonly time = el("span", "fv-clock tn");
  private readonly rope = el("div", "fv-rope");
  private readonly card = el("p", "fv-card");
  private readonly line = picture("fv-line");
  private readonly scrub = el("input") as HTMLInputElement;
  private readonly back = el("button", "fv-back", "Back to live") as HTMLButtonElement;

  constructor(host: HTMLElement, from: Source) {
    this.host = host; this.from = from;
    const bar = el("p", "fv-bar"), race = el("div", "fv-race"), past = el("div", "fv-past"), graph = el("div", "fv-graph");
    bar.append(this.title, this.time);
    this.said.setAttribute("aria-live", "polite");
    this.stage.append(this.ground, this.crowd, this.beast, this.left, this.said);
    for (const [kind, name] of [["d", "Damage"], ["h", "Healing"]] as const) {
      const board = el("div", `fv-board fv-${kind}`), box = el("div", "fv-rows");
      board.append(el("h3", "tape", name), box); race.append(board); this.boards.push({ kind, box, lanes: new Map() });
    }
    this.scrub.type = "range"; this.scrub.step = "0.5"; this.scrub.setAttribute("aria-label", "Go back in the fight");
    this.scrub.oninput = () => this.go(Number(this.scrub.value));
    this.back.type = "button"; this.back.hidden = true; this.back.onclick = () => this.go(Infinity);
    graph.append(this.line, this.scrub); past.append(el("h3", "tape", "The fight so far"), this.back, graph);
    host.replaceChildren(bar, this.stage, race, this.rope, this.card, past);
    host.hidden = false;
    new ResizeObserver(() => { if (this.attempt >= 0 && this.stage.clientWidth !== this.width) { this.lay(); this.state(); } }).observe(this.stage);
  }

  /** The run as it stands, and which of its fights to show. */
  set(run: Run, attempt: number): void {
    const fresh = attempt !== this.attempt;
    this.run = run;
    if (fresh) {
      this.attempt = attempt; this.beats = []; this.cast = []; this.lines = []; this.low = 101; this.done = false; this.behind = !!this.from.own; this.dead.clear();
      this.men.clear(); this.stage.querySelectorAll(".fv-man,.fv-stamp").forEach((x) => x.remove()); this.marks.replaceChildren(); this.host.classList.remove("won");
      for (const b of this.boards) { b.lanes.clear(); b.box.replaceChildren(); }
      const a = run.attempts[attempt];
      this.t = this.from.own ? a.start : Math.min(this.from.head(), this.end());
      this.beast.innerHTML = `<svg viewBox="-80 -84 160 152" role="img">${boss(a.boss, 100)}<g class="fv-struck">${struck}</g></svg>`;
      this.beast.firstElementChild!.setAttribute("aria-label", a.boss);
      this.title.replaceChildren(el("b", "", a.boss), `, attempt ${a.no}`);
      this.say(this.t - a.start < 8 ? "Here we go!" : "The fight is on.");
      this.host.classList.remove("fv-in"); void this.host.offsetWidth; this.host.classList.add("fv-in");
    }
    const names = labels(run);
    if (fresh || names.join() !== this.names.join()) { this.names = names; this.short = calls(names); this.people(); }
    if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); }
  }
  /** Blows from the server. `whole` is everything so far, otherwise it's what's new. */
  add(x: Pick<Reel1, "attempt" | "cast" | "beats"> & { whole?: boolean }): void {
    if (x.attempt !== this.attempt) return;
    this.beats = x.whole ? x.beats : this.beats.concat(x.beats);
    if (x.cast.join() !== this.cast.join()) { this.cast = x.cast; this.people(); }
  }
  stop(): void { cancelAnimationFrame(this.frame); this.frame = 0; this.attempt = -1; this.host.hidden = true; }

  private get a() { return this.run.attempts[this.attempt]; }
  private end(): number { return this.a.going ? Infinity : this.a.start + this.a.length; }
  private over(): boolean { return this.t >= this.end() - 0.01; }

  /* ---------- who's there ---------- */
  private people(): void {
    if (!this.cast.length && this.run.players.length <= 12) this.cast = this.run.players.map((_, i) => i);
    for (const [slot, m] of this.men) if (!this.cast.includes(slot)) { m.box.remove(); this.men.delete(slot); }
    for (const slot of this.cast) if (!this.men.has(slot)) {
      const box = el("button", "fv-man") as HTMLButtonElement, body = el("span", "fv-body"), name = el("span", "fv-name"), hp = el("span", "fv-hp");
      box.type = "button"; hp.append(el("i")); box.append(body, name, hp); box.onclick = () => this.follow(slot);
      this.stage.append(box); this.men.set(slot, { slot, box, body, name, hp, at: { x: 0, y: 0 } });
    }
    this.stage.append(this.marks);
    for (const m of this.men.values()) m.look = "";
    for (const b of this.boards) { b.lanes.clear(); b.box.replaceChildren(); for (const slot of this.cast) b.lanes.set(slot, this.lane(b.box, slot)); }
    this.lay(); this.label(); this.state();
  }
  private lane(box: HTMLElement, slot: number): Lane {
    const row = el("button", "fv-row") as HTMLButtonElement, who = el("span", "fv-who"), about = el("span"), star = el("i", "fv-star", "★"), track = el("span", "fv-track"), bar = el("i"), n = el("span", "fv-n h");
    row.type = "button"; row.onclick = () => this.follow(slot); star.title = "Leading"; track.append(bar); who.append(about, el("b", "", this.names[slot]), star); row.append(who, track, n); box.append(row);
    return { slot, row, bar, n, star, about };
  }
  /** The signs for what everybody does. They can change while a fight shows who heals. */
  private label(): void {
    const all = parts(this.run);
    for (const m of this.men.values()) {
      const p = all[m.slot], look = `${p?.role}${p?.guessed}${this.names[m.slot]}`;
      if (m.look === look) continue;
      m.look = look;
      const title = p ? p.role + (p.guessed ? ", going by what they do" : "") : "", mark = p ? sign(p.role, title) : "";
      m.name.innerHTML = mark; m.name.append(el("b", "", this.short[m.slot]), ...(p ? [el("small", "", [p.role, this.run.players[m.slot].cls].filter(Boolean).join(", "))] : []));
      m.box.title = `Follow ${this.names[m.slot]}`;
      for (const b of this.boards) { const l = b.lanes.get(m.slot); if (l) l.about.innerHTML = mark; }
    }
  }
  private follow(slot: number): void {
    this.me = this.me === slot ? -1 : slot;
    this.host.classList.toggle("picked", this.me >= 0);
    this.marks.replaceChildren(); this.state();
  }

  /* ---------- where everything goes ---------- */
  private lay(): void {
    const W = (this.width = this.stage.clientWidth), n = this.cast.length, small = W < 560, k = Math.min(1.35, Math.max(1, W / 820));
    if (!W || !n) return;
    const per = Math.min(n, small ? (n > 5 ? 4 : 5) : 6), rows = Math.ceil(n / per), size = small ? Math.min(230, W * 0.6) : 285 * k, top = small ? 205 : 150 * k, wide = small ? W / per : Math.min(W / per, 152 * k), fig = small ? Math.min(64, wide) : 96 * k * (rows > 1 ? 0.8 : 1), step = fig * 0.94 + (small ? 58 : 66);
    const first = small ? 355 : 300 * k, curve = small ? 7 : 15 * k, H = first + rows * step + 14;
    this.stage.style.height = `${H}px`;
    this.bossAt = { x: small ? W / 2 : W * 0.51, y: top, size };
    Object.assign(this.beast.style, { width: `${size}px`, height: `${size * 0.95}px`, left: `${this.bossAt.x - size / 2}px`, top: `${top - size * 0.52}px` });
    this.cast.forEach((slot, i) => {
      const m = this.men.get(slot)!, r = Math.floor(i / per), inRow = Math.min(per, n - r * per), c = (i % per) - (inRow - 1) / 2, x = W / 2 + c * wide * (small ? 1 : 0.98), y = first + r * step - (rows > 1 ? 0 : Math.abs(c) * curve);
      m.at = { x, y: y + fig * 0.45 };
      Object.assign(m.box.style, { left: `${x - wide / 2}px`, top: `${y}px`, width: `${wide}px` }); Object.assign(m.body.style, { width: `${fig}px`, height: `${fig * 0.94}px` });
    });
    Object.assign(this.left.style, small ? { left: "auto", right: "12px", top: "84px" } : { left: `${this.bossAt.x + size * 0.56}px`, right: "auto", top: `${34 * k}px` });
    Object.assign(this.said.style, small ? { left: "14px", top: "12px", width: `${W - 28}px` } : { left: "26px", top: "20px", width: `${Math.max(170, this.bossAt.x - size * 0.5 - 40)}px` });
    // Contours of no place in particular.
    this.ground.replaceChildren(...Array.from({ length: Math.ceil(W / 130) + 3 }, (_, j) => {
      let d = "";
      for (let q = 0; q <= 26; q++) { const a = (q / 26) * Math.PI * 2, r = (70 + j * 62) * k * (1 + 0.1 * Math.sin(a * 3 + j) + 0.05 * Math.sin(a * 5 + j * 2)); d += `${q ? "L" : "M"}${f1(this.bossAt.x + Math.cos(a) * r * 1.35)} ${f1(top + 60 + Math.sin(a) * r * 0.8)}`; }
      return svg("path", { d: d + "Z", fill: "none", stroke: "var(--cont)", "stroke-width": 1, opacity: 0.35 });
    }));
    const others = this.run.players.length - n;
    this.crowd.replaceChildren();
    if (others > 0) {
      const many = Math.min(others, Math.floor(W / 26) * 2), one = Math.floor(W / 26), g = rng(11), s = picture("fv-helmets");
      for (let i = 0; i < many; i++) { const x = (i % one) * 26 + (i >= one ? 13 : 0) + 13 + g() * 7, y = (i >= one ? 30 : 14) + g() * 6; s.append(svg("path", { d: `M${f1(x - 10)} ${f1(y)}C${f1(x - 5)} ${f1(y - 2)} ${f1(x + 5)} ${f1(y - 2)} ${f1(x + 10)} ${f1(y)}M${f1(x - 8)} ${f1(y - 1)}C${f1(x - 8)} ${f1(y - 13)} ${f1(x + 8)} ${f1(y - 13)} ${f1(x + 8)} ${f1(y - 1)}`, fill: "none", stroke: "var(--a)", "stroke-width": 1.8, "stroke-linecap": "round" })); }
      this.crowd.append(s, el("span")); this.crowd.style.top = `${first - 46}px`;
    }
    this.boards.forEach((b) => { b.box.style.height = `${Math.min(n, ROWS) * 32}px`; });
  }

  /* ---------- how it stands ---------- */
  private state(): void {
    if (this.attempt < 0 || !this.width) return;
    const { a, run, t } = this, sum = new Map(this.cast.map((s) => [s, { d: 0, h: 0, dAll: 0, hAll: 0, big: 0, stops: 0 }])), dead = new Map<number, number>(), won = this.over() && a.won;
    let hp: Health | undefined, bossLeft: number | null = null, hurt = 0, healed = 0;
    for (const e of this.beats) {
      if (e[0] > t) break;
      if (e[1] === "H") { hp = e; if (e[3] !== null) bossLeft = e[3]; for (const [i, h] of e[2]) if (h > 0 && dead.has(i) && e[0] - dead.get(i)! > 3) dead.delete(i); continue; }
      const [s, kind, from, to,, n] = e, recent = s > t - WINDOW, x = sum.get(from);
      if (kind === "x") dead.set(to, s); else if (kind === "u") dead.delete(to);
      else if (kind === "t") { if (recent) hurt += n; }
      else if (kind === "i") { if (x) x.stops++; }
      else if (kind === "h") { if (recent) healed += n; if (x) { x.hAll += n; if (recent) x.h += n; } }
      else if (kind === "d" && x) { x.dAll += n; x.big = Math.max(x.big, n); if (recent) x.d += n; }
    }
    if (!this.beats.length) { bossLeft = a.boss_health.findLast((x) => x.t <= t)?.h ?? null; for (const d of run.deaths) if (d.attempt === this.attempt && d.t <= t) dead.set(d.player, d.t); }
    if (this.over()) bossLeft = a.won ? 0 : a.left;
    const health = new Map(hp?.[2] ?? []), shown = run.sends.includes("health");
    for (const m of this.men.values()) {
      const down = dead.has(m.slot), h = down ? 0 : health.get(m.slot) ?? 100;
      if (m.dead !== down) { m.dead = down; m.body.innerHTML = figure(run.players[m.slot], down, m.slot, 100); m.box.classList.toggle("dead", down); }
      m.hp.hidden = !shown; (m.hp.firstChild as HTMLElement).style.width = `${h}%`; m.hp.classList.toggle("low", h < 45);
      m.box.classList.toggle("me", m.slot === this.me); m.box.setAttribute("aria-pressed", String(m.slot === this.me));
    }
    this.dead = new Set(dead.keys());
    this.beast.querySelector("clipPath rect")?.setAttribute("y", f1(levelOf(bossLeft ?? 100)));
    this.left.replaceChildren(...(bossLeft ? [`${bossLeft}%`, el("small", "", "left")] : []));
    this.time.textContent = `${clock(Math.max(0, Math.min(t, this.end()) - a.start))}${this.behind && !this.from.own ? ", looking back" : ""}`;
    const label = this.crowd.querySelector("span");
    if (label) { const down = [...dead.keys()].filter((i) => !this.cast.includes(i)).length; label.textContent = `and ${run.players.length - this.cast.length} others${down ? `, ${down} down` : ""}`; }

    const span = Math.min(WINDOW, Math.max(1, Math.min(t, this.end()) - a.start));
    for (const b of this.boards) {
      const of = (s: number) => (b.kind === "d" ? sum.get(s)!.d : sum.get(s)!.h), order = [...this.cast].sort((x, y) => of(y) - of(x) || x - y), top = Math.max(1, ...order.slice(0, 1).map(of));
      const known = run.sends.includes(b.kind === "d" ? "hit" : "heal");
      b.box.classList.toggle("none", !known);
      order.forEach((s, i) => {
        const l = b.lanes.get(s)!, n = of(s);
        l.row.style.transform = `translateY(${Math.min(i, ROWS) * 32}px)`; l.row.classList.toggle("out", i >= ROWS); l.row.classList.toggle("zero", !n); l.row.classList.toggle("me", s === this.me); l.row.classList.toggle("down", dead.has(s));
        l.bar.style.width = `${(n / top) * 100}%`; l.n.textContent = whole(n / span); l.star.hidden = i > 0 || !n;
      });
    }
    this.pull(hurt / span, healed / span);
    const m = sum.get(this.me);
    this.card.replaceChildren(...(m ? [el("b", "", this.names[this.me]), ` ${run.players[this.me].cls}: ${whole(m.dAll)} damage, ${whole(m.hAll)} healing, biggest hit ${whole(m.big)}, ${m.stops} ${plural(m.stops, "interrupt")}${dead.has(this.me) ? ", down" : ""}.`] : ["Damage and healing are for each second, over the last ten. Pick a player to follow just them."]));
    if (this.over() !== this.done) { this.done = this.over(); this.host.classList.toggle("won", won); this.stage.querySelector(".fv-stamp.big")?.remove(); if (this.done) this.finish(); }
    this.graph();
  }
  /** Healing and harm pull on one rope. The knot is where they stand. */
  private pull(hurt: number, healed: number): void {
    this.rope.hidden = this.run.players.length > 12 || !this.run.sends.includes("heal") || !this.run.sends.includes("hit");
    if (this.rope.hidden) return;
    const all = hurt + healed, lead = all ? (healed - hurt) / all : 0, word = all < 1 ? "All quiet" : lead > 0.06 ? "Healing is ahead" : lead < -0.06 ? "Going downhill" : "Holding even";
    if (!this.rope.firstChild) this.rope.append(el("span", "fv-hurt"), picture("fv-knot"), el("span", "fv-healed"), el("b", "h"));
    const [a, s, b, w] = this.rope.children, W = s.getBoundingClientRect().width, mid = W / 2, x = mid + lead * mid * 0.72;
    a.textContent = `${whole(hurt)} taken`; b.textContent = `${whole(healed)} healed`; w.textContent = word; w.className = `h ${lead < -0.06 ? "bad" : lead > 0.06 ? "good" : ""}`;
    if (!s.firstChild) s.append(svg("path", { fill: "none", stroke: "var(--cont)", "stroke-width": 7, "stroke-linecap": "round" }), svg("path", { fill: "none", stroke: "var(--map)", "stroke-width": 1.6, "stroke-dasharray": "3 7" }), svg("path", { stroke: "var(--dim)", "stroke-width": 2, "stroke-dasharray": "4 5" }), svg("path", { class: "fv-tie", d: "M-9-13L0 0L-9 13M9-13L0 0L9 13", fill: "none", stroke: "var(--pen)", "stroke-width": 4.6, "stroke-linecap": "round" }));
    const d = `M4 20Q${f1(W * 0.25)} 17 ${f1(mid)} 20T${f1(W - 4)} 20`;
    s.children[0].setAttribute("d", d); s.children[1].setAttribute("d", d); s.children[2].setAttribute("d", `M${f1(mid)} 3V37`); (s.children[3] as SVGElement).style.transform = `translate(${f1(x)}px,20px)`;
  }
  private graph(): void {
    const { a } = this, W = this.line.getBoundingClientRect().width, head = Math.min(this.from.head(), this.end()), until = this.a.going || this.from.smooth ? Math.max(60, Math.ceil((head - a.start + 15) / 60) * 60) : a.length;
    if (!W) return;
    const x = (t: number) => ((t - a.start) / until) * W, y = (h: number) => 74 - h * 0.66, b: Point[] = [], p: Point[] = [], extra: SVGElement[] = [];
    // One point for about every two pixels is all anyone can see.
    let edge = -9;
    for (const e of this.beats) {
      if (e[0] > head) break;
      if (e[1] === "H") { if (x(e[0]) - edge < 2) continue; edge = x(e[0]); if (e[3] !== null) b.push([edge, y(e[3])]); if (e[2].length) p.push([edge, y(e[2].reduce((n, [, h]) => n + h, 0) / e[2].length)]); }
      else if (e[1] === "i") extra.push(svg("path", { d: `M${f1(x(e[0]))} 80v7`, stroke: "var(--a)", "stroke-width": 3 }));
      else if (e[1] === "x" && extra.length < 200) { const g = svg("g", { transform: `translate(${f1(x(e[0]))} 66)` }); g.innerHTML = cross(0, 0, 5, e[3]); extra.push(g); }
    }
    const path = (l: Point[]) => l.map(([X, Y], i) => `${i ? "L" : "M"}${f1(X)} ${f1(Y)}`).join(""), word = (s: string, l: Point[], c: string, dy: number) => (l.length ? [svg("text", { x: f1(Math.min(W - 50, l[0][0] + 6)), y: f1(l[0][1] + dy), class: "h", "font-size": 20, fill: c, stroke: "var(--map)", "stroke-width": 4, "paint-order": "stroke" }, s)] : []);
    this.line.replaceChildren(svg("path", { d: `M0 76H${W}`, stroke: "var(--ink)", "stroke-width": 2.2 }), svg("path", { d: path(p), fill: "none", stroke: "var(--a)", "stroke-width": 2.2 }), svg("path", { d: path(b), fill: "none", stroke: "var(--foe)", "stroke-width": 2.8 }), ...extra, ...word("group", p, "var(--a)", 30), ...word("boss", b, "var(--foe)", -4),
      svg("path", { d: `M${f1(x(Math.min(this.t, this.end())))} 0V80`, stroke: "var(--pen)", "stroke-width": 2.4 }), svg("circle", { cx: f1(x(Math.min(this.t, this.end()))), cy: 3, r: 5, fill: "var(--pen)" }));
    this.scrub.min = String(a.start); this.scrub.max = String(a.start + until); this.scrub.value = String(this.t); this.scrub.setAttribute("aria-valuetext", this.time.textContent!);
  }

  /* ---------- time ---------- */
  private go(t: number): void {
    const head = Math.min(this.from.head(), this.end() + (this.from.own ? AFTER : 0));
    this.t = Math.max(this.a.start, Math.min(head, t)); this.behind = !!this.from.own || this.t < head - 1.5;
    this.back.hidden = !this.behind || !!this.from.own; this.low = 101; this.marks.replaceChildren(); this.state();
  }
  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(0.5, (now - this.last) / 1000), was = this.t, head = Math.min(this.from.head(), this.end() + AFTER);
    this.last = now;
    if (this.behind) {
      this.t = Math.min(head, this.t + dt * this.from.speed);
      if (!this.from.own && this.t >= head - 0.1) { this.behind = false; this.back.hidden = true; }
    } else if (this.from.smooth) {
      // The server tells us once a second. We stay a little behind, so blows come one by one and not in heaps.
      const aim = head - (this.a.going ? 1.3 : 0), off = aim - this.t;
      this.t = Math.abs(off) > 5 ? aim : Math.max(this.t, this.t + dt * Math.max(0, Math.min(2, 1 + off * 0.4)));
    } else this.t = head;
    if (this.t > was && this.t - was < 2) for (const e of this.beats) { if (e[0] > this.t) break; if (e[0] > was && e[1] !== "H") this.blow(e); }
    if (now - this.drawn > 240) { this.drawn = now; this.state(); this.label(); this.milestone(); }
  };

  /* ---------- what you see happen ---------- */
  private milestone(): void {
    if (this.over()) return;
    const h = this.beats.findLast((e): e is Health => e[1] === "H" && e[3] !== null && e[0] <= this.t)?.[3] ?? 101;
    for (const [at, line] of [[50, "Halfway there."], [25, "A quarter left. Keep at it!"], [10, "Ten percent left. Hold on!"]] as const) if (h <= at && this.low > at && this.low < 101) this.say(line);
    this.low = h;
  }
  private say(s: string): void { if (this.lines[0] === s) return; this.lines = [s, ...this.lines].slice(0, 2); this.said.replaceChildren(...this.lines.map((l, i) => el("p", i ? "" : "new", l))); }
  private stamp(a: string, b: string, cls = ""): void {
    const d = el("div", `fv-stamp s ${cls}`, a); d.append(el("small", "", b)); d.style.left = `${this.bossAt.x}px`; d.style.top = `${this.bossAt.y + (cls ? 14 : 40)}px`; this.stage.append(d);
    if (!cls) setTimeout(() => d.remove(), 1700);
  }
  private finish(): void {
    const { a } = this, n = this.run.deaths.filter((d) => d.attempt === this.attempt).length, died = `${clock(a.length)}, ${n ? `${n} ${plural(n, "death")}` : "nobody died"}`;
    if (a.won) { this.stamp("It's down!", died, "big"); this.say(`${shortName(a.boss)} goes down!`); }
    else if (a.reset) { this.stamp("It went home", clock(a.length), "big"); this.say("The boss went home."); }
    else { this.stamp("Wiped", `${a.left === null ? "" : `${a.left}% left, `}${clock(a.length)}`, "big"); this.say(a.left !== null && a.left <= 10 ? "So close!" : "Shake it off. Again!"); }
  }
  private blow([, kind, from, to, ability, n, crit]: Blow): void {
    const f = this.men.get(from), m = this.men.get(to), B = this.bossAt, mine = this.me < 0 || from === this.me || to === this.me, still = calm.matches, full = this.marks.childElementCount > MOST_MARKS, wait = (go: () => void) => void setTimeout(() => { if (this.frame) go(); }, still ? 0 : 300);
    if (kind === "x") { if (m || this.cast.length === this.run.players.length) { const d = this.run.deaths.find((x) => x.player === to && Math.abs(x.t - this.t) < 2); this.say(`${this.names[to]} is down!${ability || d ? ` ${ability || d!.cause}.` : ""}`); } return; }
    if (kind === "u") { if (m) this.say(`${this.names[to]} is back up!`); return; }
    if (kind === "i") { this.say(`${this.names[from]} stops it!`); if (mine) this.stamp("Interrupted!", ability); return; }
    if (!mine || full) return;
    if (kind === "d" && f) {
      const aim = { x: B.x + near(B.size * 0.34), y: B.y + near(B.size * 0.3) };
      // Hits on the boss's helpers go past it.
      if (to !== BOSS) { aim.x = B.x + Math.sign(f.at.x - B.x || 1) * B.size * 0.62; aim.y = B.y + B.size * 0.3; }
      if (!still) this.streak(f.at, aim, "var(--a)", crit ? 5 : 2.6, near(70));
      wait(() => { if (!still && to === BOSS) again(this.beast, "hurt"); if (crit || this.me >= 0) this.number(aim.x, aim.y, whole(n) + (crit ? "!" : ""), crit ? "var(--pen)" : "var(--a)", crit ? 34 : 25); });
    } else if (kind === "t" && m) {
      if (!still) this.streak({ x: B.x + near(40), y: B.y + 40 }, m.at, "var(--foe)", 4.4, near(50));
      wait(() => { if (!still) again(m.box, "hit"); this.number(m.at.x + 26, m.at.y - 22, `−${whole(n)}`, "var(--foe)", 25); });
    } else if (kind === "h" && m && f) {
      const before = this.beats.findLast((e): e is Health => e[1] === "H" && e[0] <= this.t)?.[2].find(([i]) => i === to)?.[1] ?? 100, big = n >= this.goodHeal(), saved = big && before > 0 && before < 30 && !this.dead.has(to);
      if (saved) { this.say(`${this.names[from]} pulls ${from === to ? "through" : `${this.names[to]} back`}!`); again(m.box, "saved"); }
      if (!big && this.me < 0) return;
      if (!still && from !== to) this.streak(f.at, m.at, "var(--o)", saved ? 5 : 3, near(30) - 40);
      wait(() => this.number(m.at.x - 28, m.at.y - 22, `+${whole(n)}${crit ? "!" : ""}`, "var(--o)", saved || crit ? 32 : 23));
    } else if (kind === "m" && m) this.number(m.at.x, m.at.y - 30, "missed!", "var(--a)", 24);
  }
  /** Small heals come by the dozen. Only the bigger half of them gets a line of its own. */
  private goodHeal(): number { const l = this.beats.filter((e): e is Blow => e[1] === "h" && e[0] <= this.t && e[0] > this.t - 30).map((e) => e[5]).sort((a, b) => a - b); return l[Math.floor(l.length * 0.6)] ?? 0; }
  private streak(a: { x: number; y: number }, b: { x: number; y: number }, color: string, width: number, bend: number): void {
    const p = svg("path", { d: `M${f1(a.x)} ${f1(a.y)}Q${f1((a.x + b.x) / 2 + bend)} ${f1((a.y + b.y) / 2 - Math.abs(bend) * 0.6)} ${f1(b.x)} ${f1(b.y)}`, fill: "none", stroke: color, "stroke-width": width, "stroke-linecap": "round" }) as SVGPathElement;
    this.marks.append(p);
    const L = p.getTotalLength(), s = Math.min(90, L * 0.45);
    p.setAttribute("stroke-dasharray", `${f1(s)} ${f1(L + s)}`);
    p.animate([{ strokeDashoffset: s, opacity: 0.95 }, { strokeDashoffset: -L * 0.75, opacity: 0.9, offset: 0.75 }, { strokeDashoffset: -L, opacity: 0 }], { duration: 420, easing: "ease-in", fill: "forwards" }).onfinish = () => p.remove();
  }
  private number(x: number, y: number, s: string, color: string, size: number): void {
    const e = svg("text", { x: f1(x), y: f1(y), class: "h", "font-size": size, fill: color, "text-anchor": "middle", stroke: "var(--map)", "stroke-width": 5, "paint-order": "stroke" }, s);
    this.marks.append(e);
    e.animate(calm.matches ? [{ opacity: 1 }, { opacity: 1 }] : [{ transform: "translateY(8px)", opacity: 0 }, { transform: "none", opacity: 1, offset: 0.12 }, { transform: "translateY(-20px)", opacity: 1, offset: 0.7 }, { transform: "translateY(-30px)", opacity: 0 }], { duration: 1150, fill: "forwards" }).onfinish = () => e.remove();
  }
}
