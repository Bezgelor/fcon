import type { Attempt, Death, Run } from "./types.ts";

/** Everything the page says in words. Fixed sentences, filled in from the run, so they can't invent anything. */

export const clock = (s: number): string => {
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};
export const whole = (n: number): string => Math.round(n).toLocaleString("en-US");
export const short = (n: number): string => (n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e4 ? Math.round(n / 1e3) + "K" : whole(n));
export const plural = (n: number, one: string, many = one + "s"): string => (n === 1 ? one : many);
const NUM = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const cap = (n: number) => NUM[n] ?? String(n), low = (n: number) => cap(n).toLowerCase();
export const groupSize = (n: number): string => (n === 1 ? "Solo" : `${n} players`);
/** "Blade-Wind the Invoker" becomes "Blade-Wind" where space is short. */
export const shortName = (boss: string): string => boss.split(/ the |, /)[0];

/** What to call each player: a name if it may be shown, otherwise the class, numbered when two are the same. */
export function labels(run: Run): string[] {
  const seen = new Map<string, number>(), hidden = run.players.filter((p) => !p.name);
  return run.players.map((p) => {
    if (p.name) return p.name;
    const n = (seen.get(p.cls) ?? 0) + 1;
    seen.set(p.cls, n);
    return hidden.filter((q) => q.cls === p.cls).length > 1 ? `${p.cls} ${n}` : p.cls;
  });
}

function causes(deaths: Death[]): [string, number][] {
  const n = new Map<string, number>();
  for (const d of deaths) if (d.by !== "Not known") n.set(d.cause, (n.get(d.cause) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
}

export const failed = (a: Attempt): boolean => !a.won && !a.going && !a.reset;
export const wipes = (run: Run): number => run.attempts.filter(failed).length;
/** How an attempt ended, or stands, in a few words. */
export const outcome = (a: Attempt): string => (a.won ? "Defeated" : a.going ? (a.left === null ? "Fighting now" : `Fighting, ${a.left}% left`) : `${a.reset ? "Reset, " : ""}${a.left === null ? "ended" : a.left + "% left"}`);
export const wins = (run: Run): number => run.attempts.filter((a) => a.won).length;

/** The two lines at the top of the map. */
export function verdict(run: Run): [string, string] {
  const w = wipes(run), b = wins(run), now = run.attempts.find((a) => a.going);
  if (now) return [`${shortName(now.boss)}, attempt ${now.no}.`, now.left === null ? "Fighting now." : `Fighting now: ${now.left}% left.`];
  if (run.live && !run.attempts.length) return ["On the way in.", "No fight yet."];
  const first = `${cap(w)} ${plural(w, "wipe")}, ${low(b)} ${plural(b, "boss", "bosses")} down.`;
  if (!run.deaths.length) return [first, "Nobody died."];
  const all = causes(run.deaths), most = all[0]?.[1] ?? 0, top = all.filter((c) => c[1] === most).map((c) => c[0]);
  if (most < 2 || top.length > 2) return [first, `${cap(run.deaths.length)} ${plural(run.deaths.length, "death")}.`];
  return [first, `Look out for ${top.join(" and ")}: ${low(most)} deaths${top.length > 1 ? " each" : ""}.`];
}

/** The handwritten line beside one attempt. It never makes fun of a player by name. */
export function remark(run: Run, i: number): string {
  const a = run.attempts[i], deaths = run.deaths.filter((d) => d.attempt === i);
  if (a.won) return `Down in ${clock(a.length)}. ${deaths.length ? `${cap(deaths.length)} ${plural(deaths.length, "death")}.` : "Nobody died."}`;
  if (a.going) return `${a.left === null ? "Fighting now." : `Fighting now, ${a.left}% left.`} ${deaths.length ? `${cap(deaths.length)} ${plural(deaths.length, "death")} so far.` : "Everybody's up."}`;
  const top = causes(deaths)[0], last = deaths.at(-1), out = [a.reset ? "The boss went home." : a.left === null ? "It ended here." : `${a.left}% left.`];
  if (top && top[1] > 1) out.push(`${top[0]}: ${low(top[1])} deaths.`);
  if (run.players.length > 1 && deaths.length === run.players.length && last) out.push(`Last one standing: ${labels(run)[last.player]}.`);
  return out.join(" ");
}

/** The note beside a boss on the map, from all attempts at it. */
export function bossNote(attempts: Attempt[]): string {
  const now = attempts.find((a) => a.going), lost = attempts.filter(failed), won = attempts.some((a) => a.won), best = Math.min(...lost.map((a) => a.left ?? 100));
  if (now) return now.left === null ? "Fighting now!" : `Fighting now! ${now.left}% left.`;
  if (!lost.length) return won ? "First try!" : "It went home.";
  if (lost.length === 1) return won ? `${best}% left, then down!` : `${best}% left.`;
  return won ? `${cap(lost.length)} wipes, then down!` : `${cap(lost.length)} wipes. Best: ${best}% left.`;
}

/** The line in the list of runs. */
export function oneLiner(run: Run): string {
  const w = wipes(run);
  if (run.live) return "Happening now.";
  if (!run.finished) return "Not finished.";
  if (!run.deaths.length) return "Nobody died.";
  return w ? `${cap(w)} ${plural(w, "wipe")}, then done.` : "No wipes.";
}

export interface Killer { by: string; n: number; who: number[] }
export function killers(run: Run): Killer[] {
  const m = new Map<string, Killer>();
  for (const d of run.deaths) {
    const k = m.get(d.by) ?? { by: d.by, n: 0, who: run.players.map(() => 0) };
    k.n++; k.who[d.player]++; m.set(d.by, k);
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

export function compareLine(a: Run, b: Run, bDate: string): string {
  const dt = Math.round(b.length) - Math.round(a.length), dd = b.deaths.length - a.deaths.length;
  const time = dt === 0 ? `The same time as ${bDate}.` : `${clock(Math.abs(dt))} ${dt > 0 ? "faster" : "slower"} than ${bDate}.`;
  return `${time} ${dd === 0 ? "The same number of deaths." : `${cap(Math.abs(dd))} ${dd > 0 ? "fewer" : "more"} ${plural(Math.abs(dd), "death")}.`}`;
}

export interface Row { label: string; a: string; b: string; diff: string; better: -1 | 0 | 1; unit: "seconds" | "count" | "per second" | "percent"; raw: [number, number] }
/** Two numbers and how far apart they are. `more`: whether more is better (1) or worse (-1), or neither. */
export function row(label: string, x: number, y: number, unit: Row["unit"], more: Row["better"]): Row {
  const raw: Row["raw"] = [Math.round(x * 100) / 100, Math.round(y * 100) / 100], f = unit === "seconds" ? clock : unit === "percent" ? (n: number) => `${whole(n)}%` : whole;
  x = Math.round(x); y = Math.round(y);
  return { label, unit, raw, a: f(x), b: f(y), diff: x === y ? "Same" : (x > y ? "+" : "−") + f(Math.abs(x - y)), better: x === y || !more ? 0 : ((Math.sign(x - y) * more) as 1 | -1) };
}
/** The exact numbers for two runs. Bosses only one group defeated are left out of the winning attempts. */
export function compareTables(a: Run, b: Run): { title: string; rows: Row[] }[] {
  const sum = (l: number[]) => l.reduce((p, q) => p + q, 0);
  const rate = (r: Run) => sum(r.attempts.map((t) => sum(t.damage))) / Math.max(1, sum(r.attempts.map((t) => t.length)));
  const out = [{ title: "Whole run", rows: [row("Length", a.length, b.length, "seconds", -1), row("Deaths", a.deaths.length, b.deaths.length, "count", -1), row("Failed attempts", wipes(a), wipes(b), "count", -1), row("Damage per second", rate(a), rate(b), "per second", 1)] }];
  for (const boss of bossesOf(a)) {
    const w = (r: Run) => r.attempts.find((t) => t.boss === boss && t.won), x = w(a), y = w(b);
    if (!x || !y) continue;
    const dead = (r: Run) => r.deaths.filter((d) => d.attempt >= 0 && r.attempts[d.attempt].boss === boss).length;
    out.push({ title: boss, rows: [row("Winning attempt", x.length, y.length, "seconds", -1), row("Deaths", dead(a), dead(b), "count", -1), row("Damage per second", sum(x.damage) / x.length, sum(y.damage) / y.length, "per second", 1)] });
  }
  return out;
}
export const bossesOf = (run: Run): string[] => [...new Set(run.attempts.map((a) => a.boss))];
