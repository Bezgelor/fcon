import { single, type Sum } from "./sums.ts";
import type { Run } from "./types.ts";
import { labels, row, shortName, type Row } from "./words.ts";

/** One attempt, of the whole group or of one player. */
export interface Side { attempt: number; player?: number }
/** What one side did with an ability, or took from one. Undefined where it never came up. */
export interface Part { total: number; n: number }
export interface Both { ability: string; does: "damage" | "healing" | "damage_taken"; by?: string; a?: Part; b?: Part }

/**
 * What to set side by side. Without a second attempt or player, the one that tells the most: for a group the best other attempt at the same boss,
 * and for a player another one of the same class, or whoever did most of what they do. Alone, any other attempt will do. Undefined when there's nothing to compare.
 */
export function sides(r: Run, asked: { attempt?: number; player?: number; withAttempt?: number; withPlayer?: number }): [Side, Side] | undefined {
  if (!r.attempts.length) return undefined;
  const attempt = asked.attempt ?? r.attempts.length - 1, boss = r.attempts[attempt].boss, left = (i: number) => r.attempts[i].left ?? 101;
  const other = r.attempts.flatMap((a, i) => (i !== attempt && a.boss === boss && !a.going ? [i] : [])).sort((a, b) => left(a) - left(b) || b - a)[0], given = asked.withAttempt;
  // One side for the group and one for a player would say nothing.
  let player = asked.player ?? asked.withPlayer;
  if (player === undefined && (given === undefined ? other === undefined : given === attempt)) {
    if (r.players.length > 1) player = most(r, attempt);
    else { const any = other ?? [...r.attempts.keys()].findLast((i) => i !== attempt); return any === undefined ? undefined : [{ attempt }, { attempt: any }]; }
  }
  if (player === undefined) return [{ attempt }, { attempt: given ?? other }];
  const withAttempt = given ?? (r.players.length > 1 ? attempt : other);
  if (withAttempt === undefined) return undefined;
  const second = asked.withPlayer !== undefined && asked.player !== undefined ? asked.withPlayer : withAttempt !== attempt ? player : like(r, attempt, player);
  return second === undefined ? undefined : [{ attempt, player }, { attempt: withAttempt, player: second }];
}
const most = (r: Run, attempt: number, l: number[] = [...r.players.keys()], of = r.attempts[attempt].damage): number => l.reduce((a, b) => ((of[b] ?? 0) > (of[a] ?? 0) ? b : a));
function like(r: Run, attempt: number, player: number): number | undefined {
  const a = r.attempts[attempt], others = [...r.players.keys()].filter((i) => i !== player), same = others.filter((i) => r.players[i].cls === r.players[player].cls);
  return others.length ? most(r, attempt, same.length ? same : others, a.healing[player] > a.damage[player] ? a.healing : a.damage) : undefined;
}

/** What each side is called: only what tells them apart. */
export function called(r: Run, [a, b]: [Side, Side]): [string, string] {
  const names = labels(r), sameBoss = r.attempts[a.attempt].boss === r.attempts[b.attempt].boss;
  const one = (s: Side) => { const x = r.attempts[s.attempt], at = sameBoss ? `attempt ${x.no}` : `${shortName(x.boss)}, attempt ${x.no}`; return s.player === undefined ? at[0].toUpperCase() + at.slice(1) : a.attempt === b.attempt ? names[s.player] : `${names[s.player]}, ${at}`; };
  return [one(a), one(b)];
}

/** The numbers of both. What's better is only said when it's the same people, because a healer and a stalker don't do the same job. */
export function besideRows(r: Run, pair: [Side, Side]): Row[] {
  const hits = r.sends.includes("hit"), heals = r.sends.includes("heal"), stops = r.sends.includes("interrupt"), [a, b] = pair, same = a.player === b.player, adds = pair.every((s) => r.attempts[s.attempt].detail?.to?.some((t) => t.boss));
  const sum = (l: number[]) => l.reduce((x, y) => x + y, 0);
  const of = (s: Side) => {
    const x: Sum = single(r, s.attempt), d = x.detail, mine = (u: { player: number }) => s.player === undefined || u.player === s.player, n = (l: number[]) => (s.player === undefined ? sum(l) : l[s.player]), uses = (heal: boolean) => (d?.did ?? []).filter((u) => mine(u) && u.heal === heal), sec = Math.max(1, x.length);
    const crit = (heal: boolean) => { const l = uses(heal), all = sum(l.map((u) => u.n)); return all ? (100 * sum(l.map((u) => u.crits))) / all : 0; }, biggest = (heal: boolean) => Math.max(0, ...uses(heal).map((u) => u.most));
    return { length: x.length, left: r.attempts[s.attempt].left, damage: n(x.damage), dps: n(x.damage) / sec, boss: sum((d?.to ?? []).filter((t) => mine(t) && t.boss && !t.heal).map((t) => t.total)), healing: n(x.healing), hps: n(x.healing) / sec, over: sum(uses(true).map((u) => u.over)), taken: n(x.taken), deaths: n(x.deaths), stops: sum((d?.stops ?? []).filter(mine).map((y) => y.n)), crit: crit(false), healCrit: crit(true), hit: biggest(false), heal: biggest(true), active: x.active && (100 * n(x.active)) / sec / (s.player === undefined ? r.players.length : 1), detail: !!d };
  };
  const x = of(a), y = of(b), better = (n: 1 | -1) => (same ? n : 0), apart = a.attempt !== b.attempt, detail = x.detail && y.detail;
  return [
    ...(apart ? [row("Length", x.length, y.length, "seconds", 0)] : []),
    ...(apart && x.left !== null && y.left !== null ? [row("Boss health left", x.left, y.left, "percent", better(-1))] : []),
    ...(hits ? [row("Damage", x.damage, y.damage, "count", 0), row("Damage per second", x.dps, y.dps, "per second", better(1)), ...(adds ? [row("Damage on the boss", x.boss, y.boss, "count", 0)] : []), ...(detail ? [row("Critical hits", x.crit, y.crit, "percent", 0), row("Biggest hit", x.hit, y.hit, "count", 0)] : [])] : []),
    ...(heals && (x.healing || y.healing) ? [row("Healing", x.healing, y.healing, "count", 0), row("Healing per second", x.hps, y.hps, "per second", 0), ...(detail ? [row("Healing that was too much", x.over, y.over, "count", 0), row("Critical heals", x.healCrit, y.healCrit, "percent", 0), row("Biggest heal", x.heal, y.heal, "count", 0)] : [])] : []),
    ...(hits ? [row("Damage taken", x.taken, y.taken, "count", 0)] : []),
    ...(x.active !== undefined && y.active !== undefined ? [row("Active", x.active, y.active, "percent", better(1))] : []),
    row("Deaths", x.deaths, y.deaths, "count", better(-1)),
    ...(stops && detail ? [row("Interrupts", x.stops, y.stops, "count", 0)] : []),
  ];
}

/** Each ability of either side, the biggest first. */
export function besideAbilities(r: Run, pair: [Side, Side]): Both[] {
  const all = new Map<string, Both>();
  pair.forEach((s, i) => {
    const d = r.attempts[s.attempt].detail, mine = (u: { player: number }) => s.player === undefined || u.player === s.player;
    const add = (does: Both["does"], ability: string, by: string | undefined, x: Part) => {
      const k = `${does}|${by ?? ""}|${ability}`, had = all.get(k) ?? { does, ability, ...(by === undefined ? {} : { by }) }, side = i ? "b" : "a", p = (had[side] ??= { total: 0, n: 0 });
      p.total += x.total; p.n += x.n; all.set(k, had);
    };
    for (const u of d?.did ?? []) if (mine(u)) add(u.heal ? "healing" : "damage", u.ability, undefined, u);
    for (const u of d?.took ?? []) if (mine(u)) add("damage_taken", u.ability, u.by, u);
  });
  const big = (x: Both) => Math.max(x.a?.total ?? 0, x.b?.total ?? 0);
  return [...all.values()].sort((x, y) => big(y) - big(x));
}
