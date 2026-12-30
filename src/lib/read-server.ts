import { BadRecording, CLASSES, explain, ROLES, type Dead, type Hit } from "./read.ts";
import { GROUND, type Attempt, type Blow, type Player, type Role, type Run, type Use } from "./types.ts";

/**
 * What a game server sends when a run ends, format S1. It sees every player and every hit, so it carries far more than
 * a player's recording. One event a line, fields separated by "|", the time in milliseconds since the run began:
 *
 *   milliseconds | KIND | fields...
 *
 *   RUN     S1, realm, place, start (ms since 1970), server version, difficulty     always the first line
 *   PLAYER  slot, class, role, who          `who` is the player's id at the sign-in server. Never a name
 *   UNIT    id, name, boss (0 or 1)
 *   ABILITY id, name
 *   PULL    unit
 *   OVER    unit, won (0 or 1), percent left
 *   HIT     from, to, ability, amount, shield, absorbed, overkill, flags
 *   HEAL    from, to, ability, amount, overhealing, flags
 *   MISS    from, to, ability                deflected
 *   FALL    slot, damage
 *   DEAD    slot
 *   HP      percent for each slot, separated by commas
 *   END     finished (0 or 1)                                always the last line
 *
 * `from` and `to` are "p" and a slot for a player, or "u" and an id for a unit; "-" is nobody. `amount` is the health
 * actually lost or restored. `flags` is any of c (critical), p (periodic), m (multi-hit), or empty.
 */
export const MAX_SERVER_LINES = 1_200_000;
export interface ServerRun { run: Run; version: string; difficulty: string; who: string[] }

export function readServerRecording(text: string): ServerRun {
  const players: Player[] = [], who: string[] = [], attempts: Attempt[] = [], health: Run["health"] = [], hits: Hit[] = [], dead: Dead[] = [];
  const units = new Map<string, { name: string; boss: boolean }>(), abilities = new Map<string, string>();
  let head: { realm: string; place: string; startedAt: number } | undefined, version = "", difficulty = "", end: { ms: number; finished: boolean } | undefined;
  let open: { a: Attempt; unit: string; did: Map<string, Use>; took: Map<string, Blow> } | undefined, last = 0, at = 0;

  const bad = (why: string): never => { throw new BadRecording(`Line ${at}: ${why}`); };
  const word = (s: string | undefined, max: number, what: string): string => (s && s.length <= max && !/[\p{C}<>]/u.test(s) ? s : bad(`${what} isn't valid.`));
  const int = (s: string | undefined, max: number, what: string): number => (s && /^\d{1,15}$/.test(s) && Number(s) <= max ? Number(s) : bad(`${what} isn't valid.`));
  const slotOf = (s: string | undefined) => { const n = int(s, 39, "The player"); return players[n] ? n : bad("There's no such player."); };
  /** A player's slot, or -1 for a unit or nobody. */
  const side = (s: string | undefined): number => {
    if (s?.[0] === "p") return slotOf(s.slice(1));
    return s === "-" || (s?.[0] === "u" && units.has(s.slice(1))) ? -1 : bad("There's no such unit.");
  };
  const nameOf = (s: string) => (s === "-" ? "Something" : units.get(s.slice(1))!.name);
  const ability = (s: string | undefined) => (s === "-" ? "Something" : abilities.get(s ?? "") ?? bad("There's no such ability."));
  const add = (l: number[], i: number, n: number) => { l[i] = (l[i] ?? 0) + n; };
  const did = (player: number, name: string, heal: boolean): Use => {
    const k = `${player}|${heal}|${name}`; let u = open!.did.get(k);
    if (!u) open!.did.set(k, (u = { player, ability: name, heal, n: 0, crits: 0, total: 0, most: 0, over: 0 }));
    return u;
  };
  const took = (player: number, by: string, name: string): Blow => {
    const k = `${player}|${by}|${name}`; let b = open!.took.get(k);
    if (!b) open!.took.set(k, (b = { player, by, ability: name, n: 0, crits: 0, total: 0, most: 0, stopped: 0, missed: 0 }));
    return b;
  };
  const tally = (x: Use | Blow, n: number, flags: string | undefined) => { if (flags === undefined || !/^[cpm]{0,3}$/.test(flags)) bad("The flags aren't valid."); x.n++; x.total += n; x.most = Math.max(x.most, n); if (flags!.includes("c")) x.crits++; };

  for (let from = 0; from < text.length; ) {
    let to = text.indexOf("\n", from); if (to < 0) to = text.length;
    const line = text.slice(from, to); from = to + 1;
    if (!line) continue;
    if (++at > MAX_SERVER_LINES) bad("The recording is too long.");
    if (end) bad("Something follows the end of the run.");
    const f = line.split("|"), ms = int(f[0], 12 * 3600_000, "The time"), kind = f[1], v = f.slice(2);
    if (ms < last) bad("The clock runs backward.");
    last = ms;
    const count = (k: number) => { if (v.length !== k) bad(`${kind} has the wrong number of fields.`); };
    if (!head) {
      if (kind !== "RUN" || v[0] !== "S1") bad("A server's recording starts with RUN and S1.");
      count(6);
      head = { realm: word(v[1], 40, "The realm"), place: word(v[2], 60, "The place"), startedAt: int(v[3], 4e12, "The start") };
      version = word(v[4], 30, "The version"); difficulty = word(v[5], 20, "The difficulty");
      continue;
    }
    switch (kind) {
      case "PLAYER":
        count(4);
        if (int(v[0], 39, "The player") !== players.length) bad("The players are out of order.");
        if (!CLASSES.includes(v[1])) bad("There's no such class.");
        if (!ROLES.includes(v[2] as Role)) bad("There's no such role.");
        if (!/^[\w-]{8,80}$/.test(v[3])) bad("The player's id isn't valid.");
        players.push({ cls: v[1], role: v[2] as Role, self: false }); who.push(v[3]);
        break;
      case "UNIT": count(3); if (units.size > 5000) bad("Too many units."); int(v[0], 1e12, "The unit"); units.set(v[0], { name: word(v[1], 80, "The unit"), boss: int(v[2], 1, "Boss") === 1 }); break;
      case "ABILITY": count(2); if (abilities.size > 5000) bad("Too many abilities."); int(v[0], 1e9, "The ability"); abilities.set(v[0], word(v[1], 80, "The ability")); break;
      case "PULL": {
        count(1);
        const boss = units.get(v[0]);
        if (!boss?.boss) bad("There's no such boss.");
        if (open) bad("A fight started inside another one.");
        if (attempts.length > 300) bad("Too many attempts.");
        const zero = () => players.map(() => 0);
        const a: Attempt = { boss: boss!.name, no: attempts.filter((x) => x.boss === boss!.name).length + 1, start: ms / 1000, length: 0, won: false, left: 100, damage: zero(), healing: zero(), taken: zero() };
        attempts.push(a); open = { a, unit: v[0], did: new Map(), took: new Map() };
        break;
      }
      case "OVER": {
        count(3);
        if (open?.unit !== v[0]) bad("That fight wasn't going on.");
        const won = int(v[1], 1, "The result") === 1, left = int(v[2], 100, "The health left"), most = (x: { total: number }, y: { total: number }) => y.total - x.total;
        if (won && left > 0) bad("A defeated boss has no health left.");
        Object.assign(open!.a, { won, left, length: ms / 1000 - open!.a.start, detail: { did: [...open!.did.values()].sort(most), took: [...open!.took.values()].sort(most) } });
        open = undefined;
        break;
      }
      case "HIT": {
        count(8);
        const a = side(v[0]), b = side(v[1]), name = ability(v[2]), n = int(v[3], 1e9, "The damage"), stopped = int(v[4], 1e9, "The shield") + int(v[5], 1e9, "The absorbed damage"), over = int(v[6], 1e9, "The overkill");
        if (b >= 0) hits.push({ ms, slot: b, by: a >= 0 ? "Another player" : nameOf(v[0]), what: name, amount: n });
        if (!open) break;
        if (a >= 0 && b < 0) { add(open.a.damage, a, n); const u = did(a, name, false); tally(u, n, v[7]); u.over += over; }
        if (b >= 0) { add(open.a.taken, b, n); const w = took(b, a >= 0 ? "Another player" : nameOf(v[0]), name); tally(w, n, v[7]); w.stopped += stopped; }
        break;
      }
      case "HEAL": {
        count(6);
        const a = side(v[0]), b = side(v[1]), name = ability(v[2]), n = int(v[3], 1e9, "The healing"), over = int(v[4], 1e9, "The overhealing");
        // Healing counts when a player heals a player.
        if (open && a >= 0 && b >= 0) { add(open.a.healing, a, n); const u = did(a, name, true); tally(u, n, v[5]); u.over += over; }
        break;
      }
      case "MISS": { count(3); const a = side(v[0]), b = side(v[1]), name = ability(v[2]); if (open && b >= 0 && a < 0) took(b, nameOf(v[0]), name).missed++; break; }
      case "FALL": { count(2); const s = slotOf(v[0]), n = int(v[1], 1e9, "The damage"); hits.push({ ms, slot: s, by: GROUND, what: "A fall", amount: n }); if (open) add(open.a.taken, s, n); break; }
      case "DEAD": count(1); if (dead.length > 4000) bad("Too many deaths."); dead.push({ ms, slot: slotOf(v[0]), attempt: open ? attempts.length - 1 : -1 }); break;
      case "HP": {
        count(1);
        const h = v[0].split(",").map((x) => int(x, 100, "The health"));
        if (h.length !== players.length) bad("Health is missing for a player.");
        health.push({ t: ms / 1000, h: h.reduce((x, y) => x + y, 0) / h.length });
        break;
      }
      case "END": count(1); if (open) bad("The run ended inside a fight."); end = { ms, finished: int(v[0], 1, "The result") === 1 }; break;
      default: bad("This kind of line isn't known.");
    }
  }
  if (!head || !players.length) throw new BadRecording("The recording is empty.");
  if (!end) throw new BadRecording("The recording stops before the end of the run.");
  if (health.length < 2) throw new BadRecording("The recording has no health in it.");
  for (const a of attempts) for (const list of [a.damage, a.healing, a.taken]) for (let i = 0; i < players.length; i++) list[i] ??= 0;
  return { run: { ...head, length: end.ms / 1000, finished: end.finished, players, attempts, deaths: explain(dead, hits), health }, version, difficulty, who };
}
