import { stretches, strip, type Band } from "../lib/bands.ts";
import { between, full, lane, OVER, rates, ruler, sum, type Curves, type Over } from "../lib/curves.ts";
import { sign } from "../lib/doodles.ts";
import { parts } from "../lib/fight.ts";
import { joined } from "../lib/openings.ts";
import { esc } from "../lib/pencil.ts";
import type { Attempt, Death, Player, Run } from "../lib/types.ts";
import { clock, labels, plural, short, shortName, whole } from "../lib/words.ts";

/* One fight over time: a line for each player, or for each ability of one player, and a part of it to look at. Buffs and debuffs have a bar for when they were on. */
type Answer = Omit<Curves, "players"> & { lines: Curves["players"]; players: Player[]; left: number | null; boss_health: Attempt["boss_health"]; deaths: Death[] };
/** The views with bars instead of lines. */
const AURAS = { buffs: "Buffs", debuffs: "Debuffs" } as const;
type Show = Over | keyof typeof AURAS;
const isAura = (k: Show): k is keyof typeof AURAS => k in AURAS;
interface Row { /** A heading above this row. */ head?: string; /** Choosing the name shows who had this buff. */ what?: string; /** When it was on. */ on?: [number, number][]; /** For a whole group: the seconds of all its players together. */ each?: number[]; name: string; about?: string; sign?: string; who?: number; n?: number[]; line: [number, number][]; /** The boss's interrupt armor: how much from when on. */ armor?: [number, number][]; top: number; color: string; deaths: Answer["deaths"]; high?: boolean }
const COLOR: Record<Show, string> = { buffs: "var(--a)", debuffs: "var(--foe)", damage: "var(--a)", healing: "var(--o)", taken: "var(--foe)" }, MOST = 10, MOST_BARS = 12;
const el = <T extends keyof HTMLElementTagNameMap>(tag: T, cls = "", text = ""): HTMLElementTagNameMap[T] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
/** What somebody chose stays when they go on to another attempt. */
const kept: { kind: Show; who?: number; /** One buff, by its name. */ what?: string; /** Every bar, not only the first ones. */ all?: boolean } = { kind: "damage" };

class View {
  private data: Answer | undefined;
  private part: [number, number] | undefined;
  private rows: { row: Row; total: HTMLElement }[] = [];
  private box: HTMLElement | undefined;
  private width = 0;
  private drag: { at: number; x: number; moved: boolean } | undefined;
  private shades: HTMLElement[] = [];
  private ends: HTMLInputElement[] = [];
  private says: HTMLElement | undefined;
  private whole: HTMLElement | undefined;
  private firsts: HTMLElement[] = [];
  private moments: HTMLElement[] = [];
  private open: [number, number][] = [];
  private more: HTMLAnchorElement | undefined;
  private readonly host: HTMLElement;
  private readonly run: () => Run;
  constructor(host: HTMLElement, run: () => Run) {
    this.host = host; this.run = run;
    const q = new URLSearchParams(location.search), at = (k: string) => (/^\d{1,5}$/.test(q.get(k) ?? "") ? Number(q.get(k)) : undefined), a = at("from"), b = at("to"), who = at("player");
    if (Object.hasOwn({ ...OVER, ...AURAS }, q.get("show") ?? "")) { kept.kind = q.get("show") as Show; kept.who = who ? who - 1 : undefined; kept.what = isAura(kept.kind) ? q.get("buff") ?? undefined : undefined; }
    if (a !== undefined && b !== undefined && a < b) this.part = [a, b];
    host.addEventListener("pointerdown", (e) => this.down(e)); host.addEventListener("pointermove", (e) => this.move(e));
    for (const k of ["pointerup", "pointercancel", "lostpointercapture"] as const) host.addEventListener(k, () => this.up());
    void this.load();
  }
  async load(): Promise<void> {
    try {
      const res = await fetch(this.host.dataset.over!);
      if (res.status === 404) return void this.host.replaceChildren(el("p", "note tight", "There's no graph of this fight. Its recording was already gone when FCON learned to draw them."));
      if (!res.ok) throw new Error();
      const { players: lines, ...x } = await res.json() as Curves, r = this.run(), n = Number(this.host.dataset.attempt) - 1, a = r.attempts[n];
      this.data = { ...x, lines, players: r.players, left: a?.left ?? null, boss_health: a?.boss_health ?? [], deaths: r.deaths.filter((d) => d.attempt === n) }; this.show();
    } catch { if (!this.data) this.host.replaceChildren(el("p", "note tight", "The graph didn't load. Try again in a minute.")); }
  }

  private choices(d: Answer): { rows: Row[]; kind: Show; who?: number; what?: string; more?: number } {
    if (isAura(kept.kind) && d.bands) return this.bars(d, d.bands, kept.kind);
    const run = this.run(), names = labels({ players: d.players } as Run), does = parts(run), sends = { damage: "hit", healing: "heal", taken: "hit" }, kind: Over = !isAura(kept.kind) && run.sends.includes(sends[kept.kind]) ? kept.kind : run.sends.includes("hit") ? "damage" : "healing", color = COLOR[kind];
    const who = d.players.length === 1 ? 0 : d.lines.some((p) => p.player === kept.who) ? kept.who : undefined, line = (n: number[]) => rates(n, d.step, d.length).map((v, i): [number, number] => [Math.min(d.length, (i + 0.5) * d.step), v]), peak = (l: Row[]) => Math.max(1, ...l.flatMap((r) => r.line.map((p) => p[1]))), same = (l: Row[]) => { const top = peak(l); return l.map((r) => ({ ...r, top })); };
    const row = (name: string, n: number[], more: Partial<Row> = {}): Row => ({ name, n, line: line(n), top: 1, color, deaths: [], ...more }), died = (p?: number) => d.deaths.filter((x) => p === undefined || x.player === p), person = (p: number): Partial<Row> => ({ about: d.players[p].cls, sign: does[p] && sign(does[p].role, does[p].role), deaths: died(p) }), rows: Row[] = [];
    if (d.boss_health.length > 1) rows.push({ name: "Boss health", line: d.boss_health.map((x) => [Math.max(0, x.t - d.start), x.h]), top: 100, color: "var(--dim)", deaths: [] });
    if (kind === "damage") rows.push(...this.armor(d));
    if (who === undefined) {
      rows.push(...same([row(run.crowd ? "Everyone" : "The group", d.everyone[kind], { deaths: died(), high: true })]));
      rows.push(...same(d.lines.map((p) => row(names[p.player], p[kind], { who: p.player, ...person(p.player) })).sort((a, b) => sum(b.n!) - sum(a.n!))));
    } else {
      const size = d.everyone[kind].length, own = d.abilities.filter((c) => c.player === who && c.kind === kind), few = own.length > MOST + 1 ? own.slice(0, MOST) : own, rest = own.slice(few.length);
      rows.push(...same([row(d.players.length === 1 ? OVER[kind] : names[who], d.lines.find((p) => p.player === who)![kind], { ...person(who), high: true })]));
      const each = few.map((c) => row(c.ability, full(c, size), { about: c.by }));
      if (rest.length) { const all = rest.map((c) => full(c, size)); each.push(row(`${rest.length} others`, all[0].map((_, i) => sum(all.map((l) => l[i]))))); }
      rows.push(...same(each));
    }
    return { rows, kind, who };
  }
  /** A line for each boss's interrupt armor, if it ever had any. */
  private armor(d: Answer): Row[] {
    return (d.armor ?? []).filter((a) => a.at.some((p) => p[1])).map((a, _, l): Row => {
      const most = Math.max(1, ...a.at.map((p) => p[1])), top = a.at.some((p) => p[1] < 0) ? most + 1 : most, y = (n: number) => (n < 0 ? top : n);
      return { name: "Interrupt armor", about: l.length > 1 ? shortName(a.to) : undefined, armor: a.at, line: a.at.flatMap(([t, n], i): [number, number][] => (i ? [[t, y(a.at[i - 1][1])], [t, y(n)]] : [[t, y(n)]])), top, color: "var(--o)", deaths: [] };
    });
  }
  /** Who had which buff, and when. For the group: how many had it. For one player: what they had, and what they gave. For one buff: everybody who had it. */
  private bars(d: Answer, bands: Band[], kind: keyof typeof AURAS): ReturnType<View["choices"]> {
    const run = this.run(), names = labels({ players: d.players } as Run), does = parts(run), size = Math.ceil(d.length / d.step), here = bands.filter((b) => !!b.harmful === (kind === "debuffs")), color = COLOR[kind], solo = d.players.length === 1;
    const what = here.some((b) => b.ability === kept.what) ? kept.what : undefined, who = solo ? 0 : what === undefined && d.lines.some((p) => p.player === kept.who) ? kept.who : undefined, secs = (l: number[]) => Array.from({ length: size }, (_, i) => l[i] ?? 0);
    const bar = (b: Band, name: string, more: Partial<Row> = {}): Row => { const pad = (l: number[]) => secs([...Array(b.from).fill(0), ...l]), n = pad(b.n); return { name, n, on: stretches(n, d.step, d.length), line: [], top: 1, color, deaths: [], ...more, ...(b.each ? { each: pad(b.each) } : {}) }; };
    // What's always on says the least, so it comes last.
    const order = (l: Row[]) => { const on = (r: Row) => sum(r.n!), always = (r: Row) => +(on(r) > d.length * 0.99); return l.sort((a, b) => always(a) - always(b) || sum(b.each ?? b.n!) - sum(a.each ?? a.n!) || a.name.localeCompare(b.name)); };
    const rows: Row[] = [], part = (head: string, l: Row[]) => { if (l.length) { const some = kept.all ? l : l.slice(0, MOST_BARS); left += l.length - some.length; rows.push({ ...some[0], head }, ...some.slice(1)); } }, person = (p: number): Partial<Row> => ({ who: p, about: d.players[p].cls, sign: does[p] && sign(does[p].role, does[p].role) }), bosses = [...new Set(here.flatMap((b) => b.to !== undefined && b.giver === undefined ? [b.to] : []))];
    let left = 0;
    if (d.boss_health.length > 1) rows.push({ name: "Boss health", line: d.boss_health.map((x) => [Math.max(0, x.t - d.start), x.h]), top: 100, color: "var(--dim)", deaths: d.deaths.filter((x) => (who === undefined ? !run.crowd : x.player === who)) });
    if (kind === "debuffs") rows.push(...this.armor(d));
    if (what !== undefined) {
      const mine = here.filter((b) => b.ability === what);
      part(what, order(mine.filter((b) => b.to !== undefined && b.giver === undefined).map((b) => bar(b, shortName(b.to!)))));
      part(rows.some((r) => r.head) ? "Who it was from" : `Who had ${what}`, order(mine.flatMap((b) => (b.player !== undefined ? [bar(b, names[b.player], person(b.player))] : b.giver !== undefined && b.to !== undefined ? [bar(b, names[b.giver], person(b.giver))] : []))));
    } else if (who !== undefined) {
      part(solo ? "On the player" : `On ${names[who]}`, order(here.filter((b) => b.player === who).map((b) => bar(b, b.ability, solo ? {} : { what: b.ability }))));
      part(solo ? "On the boss" : `From ${names[who]}`, order(here.filter((b) => (solo ? b.to !== undefined && b.giver === undefined : b.giver === who)).map((b) => bar(b, b.ability, { ...(solo ? {} : { what: b.ability }), about: `on ${b.to === undefined ? names[b.ally!] : shortName(b.to)}` }))));
    } else {
      const group = () => part(run.crowd ? "On the players" : "On the group", order(here.filter((b) => b.all).map((b) => bar(b, b.ability, { what: b.ability })))), boss = () => { for (const x of bosses) part(`On ${shortName(x)}`, order(here.filter((b) => b.to === x && b.giver === undefined).map((b) => bar(b, b.ability, { what: b.ability })))); };
      if (kind === "buffs") { group(); boss(); } else { boss(); group(); }
    }
    // In a small group a line can go up to everyone. Of two hundred players, few ever have the same one.
    const top = run.crowd ? Math.max(1, ...rows.flatMap((r) => (r.each ?? []).map((n, i) => n / this.seconds(i)))) : d.players.length;
    return { rows: rows.map((r) => (r.each ? { ...r, top } : r)), kind, who, what, more: left };
  }
  show(): void {
    const d = this.data;
    if (!d || !this.host.clientWidth) return;
    const { rows, kind, who, what, more = 0 } = this.choices(d), aura = isAura(kind), run = this.run(), names = labels({ players: d.players } as Run), focus = (document.activeElement as HTMLElement | null)?.dataset?.k;
    const size = Math.ceil(d.length / d.step), top = el("div", "tabs one sums"), box = el("div", "ov-rows"), axis = el("div", "ov-row ov-axis"), ground = el("div", "ov-plot");
    const press = (text: string, k: string, go: () => void, on?: boolean) => { const b = el("button", "", text); b.type = "button"; b.dataset.k = k; if (on !== undefined) b.setAttribute("aria-pressed", String(on)); b.onclick = () => { go(); this.show(); this.keep(); }; return b; };
    top.append(...(Object.keys(OVER) as Over[]).filter((k) => run.sends.includes(k === "healing" ? "heal" : "hit")).map((k) => press(OVER[k], k, () => { kept.kind = k; kept.what = undefined; }, k === kind)), ...(d.bands ? (Object.keys(AURAS) as (keyof typeof AURAS)[]).map((k) => press(AURAS[k], k, () => { kept.kind = k; kept.what = undefined; kept.all = false; }, k === kind)) : []));
    this.says = el("p", "ov-says"); this.whole = press("Whole fight", "whole", () => { this.part = undefined; });
    // After a few deaths most groups give up, so the time before says more.
    const nth = ["first", "second", "third"], told = d.players.length > 1 && !run.crowd ? d.deaths.slice(0, 3).map((x, i) => ({ n: Math.floor((x.t - d.start) / d.step) + 1, name: nth[i] })).filter((x, i, l) => x.n < size && x.n !== l[i - 1]?.n) : [];
    // Each moment the boss was open, to look at with one click. A long fight has too many to list.
    this.open = joined((d.open ?? []).flatMap((o) => o.at));
    const open = this.open.length <= 12 ? this.open.map(([a, b], i) => press(clock(a), "m" + i, () => this.choose(Math.floor(a / d.step), Math.max(Math.floor(a / d.step) + 1, Math.ceil(b / d.step))))) : [];
    this.moments = this.open.length ? [el("span", "ov-open", this.open.length > 1 ? "Moments of Opportunity" : "Moment of Opportunity"), ...open] : [];
    this.firsts = told.map((x, i) => press(`${i ? "" : "Up to the "}${x.name}${i === told.length - 1 ? " death" : ""}`, "d" + i, () => this.choose(0, x.n)));
    const group = run.crowd ? "Everyone" : "The group", people = el("div", "tabs one sums");
    if (aura && d.players.length > 1) people.append(...[undefined, ...d.lines.map((p) => p.player).sort((a, b) => a - b)].map((p) => press(p === undefined ? group : names[p], "n" + (p ?? ""), () => { kept.who = p; kept.what = undefined; kept.all = false; }, what === undefined && p === who)));
    if (what !== undefined) top.append(press(`Back to all ${AURAS[kind as keyof typeof AURAS].toLowerCase()}`, "back", () => { kept.what = undefined; }));
    if (!aura && who !== undefined && d.players.length > 1) { top.append(press(`Back to ${run.crowd ? "everyone" : "the group"}`, "back", () => { kept.who = undefined; })); }
    this.rows = rows.map((r, i) => {
      const e = el("div", r.on ? "ov-row ov-bar" : "ov-row"), name = r.who === undefined && r.what === undefined ? el("span", "ov-name") : press("", r.what === undefined ? "p" + r.who : "w" + r.what, () => { if (r.what === undefined) { kept.who = r.who; kept.what = undefined; } else kept.what = r.what; kept.all = false; }), plot = el("div", "ov-plot"), total = el("span", "ov-n tn");
      name.classList.add("ov-name"); name.innerHTML = `${r.sign ?? ""}<b>${esc(r.name)}</b>${r.about ? `<small>${esc(r.about)}</small>` : ""}`;
      if (r.what !== undefined) name.title = `Who had ${r.what}`;
      else if (aura && r.who !== undefined) name.title = `All ${AURAS[kind as keyof typeof AURAS].toLowerCase()} of ${r.name}`;
      else if (r.who !== undefined) name.title = `What ${r.name} did, ability by ability`.replace("did", kind === "taken" ? "was hit by" : "did");
      if (r.head) box.append(el("h3", "ov-head", r.head));
      plot.dataset.row = String(i); e.append(name, plot, total); box.append(e);
      return { row: r, total };
    });
    axis.append(el("span", "ov-name"), ground, el("span", "ov-n")); box.append(axis);
    this.shades = [el("i", "ov-shade"), el("i", "ov-shade")]; box.append(...this.shades);
    this.ends = ["From", "To"].map((text, i) => {
      const x = el("input"); x.type = "range"; x.min = "0"; x.max = String(size); x.step = "1"; x.dataset.k = text; x.setAttribute("aria-label", text);
      x.oninput = () => { const a = Number(this.ends[0].value), b = Number(this.ends[1].value), o = Number(x.value); this.choose(...(i ? [Math.min(a, o - 1), Math.max(1, o)] : [Math.min(o, size - 1), Math.max(b, o + 1)]) as [number, number]); };
      x.onchange = () => this.keep();
      return x;
    });
    this.more = el("a"); const hint = el("p", "note tight"), all = d.players.length > d.lines.length ? " Only the eight with the most damage and four more with the most healing have a line." : "";
    if (aura) hint.append(!rows.some((r) => r.n) ? `No ${AURAS[kind as keyof typeof AURAS].toLowerCase()} in this fight. ` : what !== undefined || who !== undefined ? "A bar shows when it was on. Two players' copies of the same one count once. " : `A line shows how many players had it at the same time, and a bar when the boss did. Choose a name to see who had it. `, this.more);
    else hint.append(who === undefined ? `Drag across the lines to look at one part of the fight, and choose a name for the abilities. All players share one scale, and ${run.crowd ? "everyone together has" : "the group has"} its own.${all} ` : `Drag across the lines to look at one part of the fight. The abilities share one scale, and the line above them has its own. `, this.more);
    if (!aura && who !== undefined && this.host.dataset.beside) { const beside = el("a", "", `Put ${names[who]} beside another player`); beside.href = `${this.host.dataset.beside}&player=${who + 1}`; hint.append(" ", beside); }
    this.host.replaceChildren(top, ...(people.childElementCount ? [people] : []), this.says, box, ...(more ? [press(`Show ${more} more`, "all", () => { kept.all = true; })] : []), hint);
    this.box = box; this.width = this.host.clientWidth;
    const w = ground.clientWidth;
    for (const [i, p] of box.querySelectorAll<HTMLElement>(".ov-plot[data-row]").entries()) { const r = rows[i]; const many = r.each && d.players.length > 1;
      if (r.on && !many) { p.innerHTML = strip(r.on, w, 30, { length: d.length, color: r.color, seed: 11 + i * 7 }); continue; }
      if (many) { p.innerHTML = lane(r.each!.map((n, k): [number, number] => [Math.min(d.length, (k + 0.5) * d.step), n / this.seconds(k)]), w, 38, { open: this.open, length: d.length, top: r.top, color: r.color, seed: 11 + i * 7 }); continue; }
      p.innerHTML = lane(r.line, w, r.high ? 84 : r.n ? 54 : 40, { ...(r.armor ? { steps: true as const } : { open: this.open }), length: d.length, top: r.top, color: r.color, seed: 11 + i * 7, deaths: r.deaths.map((x) => x.t - d.start) }); }
    ground.innerHTML = ruler(w, d.length); ground.append(...this.ends);
    this.paint();
    if (focus) this.host.querySelector<HTMLElement>(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }
  /** Everything that depends on the chosen part. */
  private paint(): void {
    const d = this.data, box = this.box;
    if (!d || !box) return;
    const size = Math.ceil(d.length / d.step), [a, b] = this.seen(), ground = box.querySelector<HTMLElement>(".ov-axis .ov-plot")!, x = (t: number) => (Math.min(t, d.length) / d.length) * ground.offsetWidth, left = ground.offsetLeft, cut = !!this.part, secs = Math.max(0.1, b - a);
    this.says!.replaceChildren(el("b", "", cut ? `${clock(a)} to ${clock(b)}` : "The whole fight"), ` ${cut ? `${whole(secs)} ${plural(Math.round(secs), "second")}` : clock(d.length)} `, ...(cut ? [this.whole!] : this.firsts), ...this.moments);
    for (const { row, total } of this.rows) {
      if (row.on) { const on = between(row.n!, d.step, a, b), many = row.each && d.players.length > 1; total.replaceChildren(`${Math.min(100, Math.round((100 * on) / secs))}%`, el("small", "", many ? `${(between(row.each!, d.step, a, b) / secs).toFixed(1)} at a time` : on && on < 10 ? `${on.toFixed(1)} sec.` : clock(on))); }
      else if (row.armor) { const most = Math.max(...row.armor.map((p) => p[1])); total.replaceChildren(most > 0 ? String(most) : "Endless", ...(most > 0 ? [el("small", "", "at most")] : [])); }
      else if (row.n) { const n = between(row.n, d.step, a, b); total.replaceChildren(short(n), el("small", "", `${short(n / secs)} per sec.`)); }
      else { const h = (t: number) => (t >= d.length ? d.left : null) ?? d.boss_health.findLast((p) => p.t - d.start <= t + 0.01)?.h ?? d.boss_health[0].h; total.replaceChildren(`${h(b)}%`, el("small", "", cut ? `from ${h(a)}%` : "at the end")); }
    }
    const [l, r] = this.shades;
    l.hidden = r.hidden = !cut;
    l.style.left = `${left}px`; l.style.width = `${x(a)}px`; r.style.left = `${left + x(b)}px`; r.style.width = `${ground.offsetWidth - x(b)}px`;
    this.ends[0].value = String(Math.round(a / d.step)); this.ends[1].value = String(Math.min(size, Math.ceil(b / d.step)));
    for (const [i, e] of this.ends.entries()) e.setAttribute("aria-valuetext", clock(i ? b : a));
    const q = new URLSearchParams(cut ? { from: String(a), to: String(b) } : {}), who = this.rows.length && this.data!.players.length > 1 && kept.who !== undefined ? kept.who : undefined;
    if (who !== undefined) q.set("player", String(who + 1));
    const aura = isAura(kept.kind) && !!d.bands;
    if (aura) { q.set("kind", "buff"); if (kept.what !== undefined) { q.set("ability", kept.what); q.delete("player"); } }
    this.more!.href = `${this.host.dataset.events}${q.size ? "&" + q : ""}`; this.more!.textContent = aura ? "Each time one landed or ended" : cut ? "Everything that happened in this part" : "";
  }
  private seen(): [number, number] { const d = this.data!, [a, b] = this.part ?? [0, d.length]; return a >= d.length ? [0, d.length] : [a, Math.min(b, d.length)]; }
  /** How many seconds a step has. The last one can be shorter. */
  private seconds(i: number): number { const d = this.data!; return Math.max(0.1, Math.min(d.length, (i + 1) * d.step) - i * d.step); }
  /** Both in steps. */
  private choose(a: number, b: number): void { const d = this.data!, size = Math.ceil(d.length / d.step); this.part = a <= 0 && b >= size ? undefined : [Math.max(0, a) * d.step, Math.min(size, b) * d.step]; this.paint(); }
  /** The address leads back to what's on the screen. */
  private keep(): void {
    const u = new URL(location.href), d = this.data, set = (k: string, v?: string | number) => (v === undefined ? u.searchParams.delete(k) : u.searchParams.set(k, String(v)));
    set("show", kept.kind === "damage" && kept.who === undefined && !this.part ? undefined : kept.kind); set("player", kept.who === undefined ? undefined : kept.who + 1); set("buff", isAura(kept.kind) ? kept.what : undefined); set("from", this.part?.[0]); set("to", this.part?.[1]);
    // Somebody watching a live run goes on to its next fight, unless they picked a part of this one.
    if (d && (this.part || !this.host.dataset.going) && !u.searchParams.has("attempt")) u.searchParams.set("attempt", this.host.dataset.attempt!);
    history.replaceState(null, "", u);
  }

  /* ---------- the pointer ---------- */
  private at(e: PointerEvent): { step: number; plot?: HTMLElement } {
    const r = this.box!.querySelector(".ov-axis .ov-plot")!.getBoundingClientRect(), d = this.data!, plot = (e.target as Element).closest<HTMLElement>(".ov-plot[data-row]") ?? undefined;
    return { step: Math.max(0, Math.min(d.length - 0.001, ((e.clientX - r.left) / r.width) * d.length)) / d.step, plot };
  }
  private down(e: PointerEvent): void {
    if (!this.data || !this.box || e.button || !this.at(e).plot) return;
    this.drag = { at: Math.floor(this.at(e).step), x: e.clientX, moved: false };
    if (e.pointerType === "mouse") e.preventDefault();
  }
  private move(e: PointerEvent): void {
    if (!this.data || !this.box) return;
    const { step, plot } = this.at(e), g = this.drag, i = Math.floor(step);
    if (g && (g.moved || Math.abs(e.clientX - g.x) > 6)) { if (!g.moved) { g.moved = true; this.host.setPointerCapture(e.pointerId); } this.choose(Math.min(g.at, i), Math.max(g.at, i) + 1); }
    if (plot) plot.dataset.tip = this.tip(this.rows[Number(plot.dataset.row)].row, i);
  }
  private tip(r: Row, i: number): string {
    const d = this.data!, t = Math.min(d.length, (i + 0.5) * d.step), dead = r.deaths.filter((x) => Math.abs(x.t - d.start - t) <= Math.max(d.step, d.length / 150)), names = labels({ players: d.players } as Run);
    const many = r.each && d.players.length > 1, v = many ? `${Math.round(r.each![i] / this.seconds(i))} of ${d.players.length} players` : r.on ? (r.n![i] > 0.01 ? "On" : "Not on") : r.armor ? ((n) => (n < 0 ? "Can't be interrupted" : `${n} ${plural(n, "point")}`))(r.armor.findLast((p) => p[0] <= t)?.[1] ?? r.armor[0][1]) : r.n ? `${short(r.line[Math.min(i, r.line.length - 1)][1])} per second` : `${r.line.findLast((p) => p[0] <= t)?.[1] ?? r.line[0][1]}%`;
    return [`${clock(i * d.step)}  ${r.name}`, v, ...(this.open.some(([a, b]) => a < (i + 1) * d.step && b > i * d.step) ? ["Moment of Opportunity"] : []), ...dead.slice(0, 3).map((x) => `${names[x.player]} died: ${x.cause}`)].join("\n");
  }
  private up(): void {
    const g = this.drag;
    if (!g) return;
    this.drag = undefined;
    if (!g.moved && this.part) { this.part = undefined; this.paint(); }
    this.keep();
  }
  fit(): void { if (this.host.clientWidth !== this.width) this.show(); }
}

const views = new WeakMap<HTMLElement, View>();
/** Starts every graph on the page that isn't there yet, and fits the others to the width. */
export function over(run: () => Run): void { for (const e of document.querySelectorAll<HTMLElement>("[data-over]")) { const v = views.get(e); if (v) v.fit(); else views.set(e, new View(e, run)); } }
/** A page that comes in new keeps the graph that's already there, and a fight that's going on gets its newest numbers. */
export function keepOver(next: ParentNode): void {
  for (const fresh of next.querySelectorAll<HTMLElement>("[data-over]")) {
    const old = [...document.querySelectorAll<HTMLElement>("[data-over]")].find((e) => e.dataset.over === fresh.dataset.over), v = old && views.get(old);
    if (!old || !v) continue;
    const going = old.dataset.going;
    old.dataset.going = fresh.dataset.going; fresh.replaceWith(old);
    if (going) void v.load();
  }
}
