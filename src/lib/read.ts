import { GROUND, UNKNOWN, type Attempt, type Death, type Player, type Role, type Run } from "./types.ts";

/**
 * The recording format, version 1. One event a line, fields separated by "|":
 *
 *   number | milliseconds | KIND | fields...
 *
 *   RUN    format, realm, place, start (ms since 1970)     always the first line
 *   PLAYER slot, class, role, self (0 or 1), name          the name is allowed for self only
 *   BOSS   unit, name
 *   PULL   unit
 *   OVER   unit, won (0 or 1), percent left
 *   DMG    slot, unit, amount
 *   HEAL   slot, amount
 *   HIT    slot, source name, ability, amount               damage a player took
 *   FALL   slot, meters
 *   DEAD   slot
 *   HP     percent for each slot, separated by commas
 *   END    finished (0 or 1)                                always the last line
 *
 * In the game's chat file each line carries MARK in front. DRED cuts everything else away before anything is kept or sent.
 */
export const MARK = "~FC1~|";
export const MAX_LINES = 400_000;

export class BadRecording extends Error {}

export const CLASSES = ["Warrior", "Medic", "Esper", "Stalker", "Spellslinger", "Engineer"];
export const ROLES: Role[] = ["Tank", "Healer", "Damage"];
/** Damage in the last ten seconds before a death counts as its cause. Hits may also arrive just after it. */
const CAUSE_BEFORE = 10_000, CAUSE_AFTER = 500;

/** The marked lines of a chat file, without the mark. Everything else, the player's chat above all, is dropped here. */
export function markedLines(chatFile: string): string[] {
  const out: string[] = [];
  for (const line of chatFile.split(/\r?\n/)) {
    // The mark must directly follow the game's own "[time]Channel.(n, n) <-: ", so quoting it in chat does nothing.
    const m = /^\[[^\]]*\](?:Combat|Debug)\.\(\d+, \d+\) <-: ~FC1~\|(.*)$/.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

export interface Hit { ms: number; slot: number; by: string; what: string; amount: number }
export interface Dead { ms: number; slot: number; attempt: number }
/** Gives each death its cause: the last hit just before it. Both lists are in order of time. */
export function explain(dead: Dead[], hits: Hit[]): Death[] {
  let from = 0;
  return dead.map((d) => {
    while (from < hits.length && hits[from].ms < d.ms - CAUSE_BEFORE) from++;
    let cause: Hit | undefined;
    for (let i = from; i < hits.length && hits[i].ms <= d.ms + CAUSE_AFTER; i++) if (hits[i].slot === d.slot && hits[i].amount > 0) cause = hits[i];
    return { t: d.ms / 1000, player: d.slot, cause: cause?.what ?? UNKNOWN, by: cause?.by ?? UNKNOWN, attempt: d.attempt };
  });
}

/** Turns a recording into a run. Anything it doesn't know is an error, because uploads come from strangers. */
export function readRecording(text: string): Run {
  const lines = text.split("\n").filter((l) => l !== "");
  if (lines.length > MAX_LINES) throw new BadRecording("The recording is too long.");
  let at = 0;
  const bad = (why: string): never => { throw new BadRecording(`Line ${at + 1}: ${why}`); };
  const word = (s: string | undefined, max: number, what: string): string => {
    if (!s || s.length > max || !/^[\p{L}\p{N} .,'’:!()-]+$/u.test(s)) bad(`${what} isn't valid.`);
    return s!;
  };
  const int = (s: string | undefined, max: number, what: string): number => {
    if (!s || !/^\d{1,15}$/.test(s) || Number(s) > max) bad(`${what} isn't valid.`);
    return Number(s);
  };

  const players: Player[] = [], attempts: Attempt[] = [], deaths: Death[] = [], health: Run["health"] = [];
  const bosses = new Map<number, string>();
  const hits: Hit[] = [], dead: Dead[] = [];
  let head: { realm: string; place: string; startedAt: number } | undefined;
  let open: { a: Attempt; unit: number } | undefined, end: { ms: number; finished: boolean } | undefined;
  let zero = 0, seq = -1, last = 0;

  for (; at < lines.length; at++) {
    const f = lines[at].split("|");
    const n = int(f[0], 1e9, "The line number"), stamp = int(f[1], 1e13, "The time"), kind = f[2], v = f.slice(3);
    if (end) bad("Something follows the end of the run.");
    if (n <= seq) bad("The lines are out of order.");
    if (n !== seq + 1 && seq >= 0) bad("A line is missing.");
    seq = n;
    if (!head) {
      if (kind !== "RUN") bad("A recording starts with RUN.");
      if (v[0] !== "1") bad("This recording's format isn't known.");
      zero = last = stamp;
      head = { realm: word(v[1], 40, "The realm"), place: word(v[2], 60, "The place"), startedAt: int(v[3], 4e12, "The start") };
      continue;
    }
    if (stamp < last) bad("The clock runs backward.");
    if (stamp - zero > 6 * 3600_000) bad("The run is longer than six hours.");
    last = stamp;
    const ms = stamp - zero, slot = () => { const s = int(v[0], 39, "The player"); if (!players[s]) bad("There's no such player."); return s; };
    const count = (k: number) => { if (v.length !== k) bad(`${kind} has the wrong number of fields.`); };
    switch (kind) {
      case "PLAYER": {
        if (v.length !== 4 && v.length !== 5) bad("PLAYER has the wrong number of fields.");
        if (int(v[0], 39, "The player") !== players.length) bad("The players are out of order.");
        if (!CLASSES.includes(v[1])) bad("There's no such class.");
        if (!ROLES.includes(v[2] as Role)) bad("There's no such role.");
        const self = int(v[3], 1, "Self") === 1;
        if (self && players.some((p) => p.self)) bad("Two players can't both be the one recording.");
        if (v.length === 5 && !self) bad("Another player's name doesn't belong in a recording.");
        players.push({ cls: v[1], role: v[2] as Role, self, ...(v.length === 5 ? { name: word(v[4], 40, "The name") } : {}) });
        break;
      }
      case "BOSS": count(2); if (bosses.size > 60) bad("Too many bosses."); bosses.set(int(v[0], 1e10, "The unit"), word(v[1], 60, "The boss")); break;
      case "PULL": {
        count(1);
        const unit = int(v[0], 1e10, "The unit"), boss = bosses.get(unit);
        if (!boss) bad("There's no such boss.");
        if (open) bad("A fight started inside another one.");
        if (attempts.length > 200) bad("Too many attempts.");
        const a: Attempt = { boss: boss!, no: attempts.filter((x) => x.boss === boss).length + 1, start: ms / 1000, length: 0, won: false, left: 100, damage: players.map(() => 0), healing: players.map(() => 0), taken: players.map(() => 0) };
        attempts.push(a); open = { a, unit };
        break;
      }
      case "OVER": {
        count(3);
        if (!open || open.unit !== int(v[0], 1e10, "The unit")) bad("That fight wasn't going on.");
        const won = int(v[1], 1, "The result") === 1, left = int(v[2], 100, "The health left");
        if (won && left > 0) bad("A defeated boss has no health left.");
        Object.assign(open!.a, { won, left, length: ms / 1000 - open!.a.start });
        open = undefined;
        break;
      }
      case "DMG": { count(3); const s = slot(), unit = int(v[1], 1e10, "The unit"), n = int(v[2], 1e9, "The damage"); if (open?.unit === unit) open.a.damage[s] = (open.a.damage[s] ?? 0) + n; break; }
      case "HEAL": { count(2); const s = slot(), n = int(v[1], 1e9, "The healing"); if (open) open.a.healing[s] = (open.a.healing[s] ?? 0) + n; break; }
      case "HIT": { count(4); const s = slot(), n = int(v[3], 1e9, "The damage"); hits.push({ ms, slot: s, by: word(v[1], 60, "The source"), what: word(v[2], 80, "The ability"), amount: n }); if (open) open.a.taken[s] = (open.a.taken[s] ?? 0) + n; break; }
      case "FALL": count(2); { const m = int(v[1], 5000, "The height"); hits.push({ ms, slot: slot(), by: GROUND, what: `Fell ${m} ${m === 1 ? "meter" : "meters"}`, amount: 1 }); } break;
      case "DEAD": count(1); if (dead.length > 2000) bad("Too many deaths."); dead.push({ ms, slot: slot(), attempt: open ? attempts.length - 1 : -1 }); break;
      case "HP": {
        count(1);
        const h = v[0].split(",").map((x) => int(x, 100, "The health"));
        if (h.length !== players.length) bad("Health is missing for a player.");
        health.push({ t: ms / 1000, h: h.reduce((a, b) => a + b, 0) / h.length });
        break;
      }
      case "END": count(1); if (open) bad("The run ended inside a fight."); end = { ms, finished: int(v[0], 1, "The result") === 1 }; break;
      default: bad("This kind of line isn't known.");
    }
  }
  if (!head || !players.length) throw new BadRecording("The recording is empty.");
  if (!end) throw new BadRecording("The recording stops before the end of the run.");
  if (health.length < 2) throw new BadRecording("The recording has no health in it.");

  deaths.push(...explain(dead, hits));
  // Totals for players who joined late.
  for (const a of attempts) for (const list of [a.damage, a.healing, a.taken]) while (list.length < players.length) list.push(0);
  return { ...head, length: end.ms / 1000, finished: end.finished, players, attempts, deaths, health };
}
