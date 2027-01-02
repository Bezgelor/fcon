import type { Event } from "../lib/build.ts";
import { rng } from "../lib/pencil.ts";

/** Made-up runs, written in the protocol, so they pass through the same receiver as a real server's. */
interface Fight { boss: string; hp: number; at: number; for: number; left: number; dead: [after: number, slot: number, ability: string][] }
type Member = [cls: string, role: string, damage: number, healing: number, name?: string];
export interface Made { seed: number; place: string; world: number; daysAgo: number; length: number; group: Member[]; guild?: boolean; fights: Fight[]; falls?: [at: number, slot: number][]; finished?: boolean; public?: boolean; version?: string; crowd?: boolean }

const DOES: Record<string, [name: string, share: number][]> = {
  warrior: [["Rampage", 5], ["Relentless Strikes", 4], ["Breaching Strikes", 2], ["Power Strike", 2]], medic: [["Discharge", 5], ["Gamma Rays", 3], ["Quantum Cascade", 2]],
  spellslinger: [["Quick Draw", 4], ["Charged Shot", 5], ["Wild Barrage", 3], ["Rapid Fire", 2]], stalker: [["Shred", 4], ["Impale", 5], ["Concussive Kicks", 2]],
  esper: [["Telekinetic Strike", 4], ["Mind Burst", 5], ["Haunt", 1]], engineer: [["Pulse Blast", 4], ["Bio Shell", 3], ["Electrocute", 3]],
};
const HEALS: Record<string, string[]> = { medic: ["Emission", "Crisis Wave", "Dual Shock"], warrior: ["Bolstering Strike"], spellslinger: ["Runes of Protection"], esper: ["Mending Banner"], stalker: ["Nano Virus"], engineer: ["Recursive Matrix"] };
/** What each class keeps up: on itself, on the tank, on everyone, or on the boss. Seconds from one to the next, and how long it lasts. One without times is always on. */
const KEEPS: Record<string, [name: string, on: "self" | "tank" | "all" | "boss", every?: number, lasts?: number, stacks?: number][]> = {
  warrior: [["Bolstering Strike", "self", 9, 8], ["Power Link", "all", 42, 10]], medic: [["Empowering Probes", "all", 30, 10], ["Protection Probes", "tank", 14, 10], ["Devastator Probes", "boss", 20, 12]],
  spellslinger: [["Spell Surge", "self", 11, 5], ["Void Pact", "all", 45, 12], ["Ignite", "boss", 9, 9]], stalker: [["Nano Skin", "self"], ["Ruin", "boss", 11, 9, 3]],
  esper: [["Fixation", "self", 24, 8], ["Bolster", "tank", 16, 12], ["Haunt", "boss", 10, 9]], engineer: [["Mode: Provoke", "self"], ["Volatile Injection", "self", 20, 7], ["Electrocute", "boss", 13, 8]],
};
/** Bosses that call for help, so some of the damage goes elsewhere. */
const ADDS: Record<string, string> = { Stormtalon: "Storm Wisp" };
const id = (s: string) => "sample-" + s.toLowerCase().replaceAll(" ", "-");

export function stream(m: Made, started: number): Event[] {
  const r = rng(m.seed), first: Event[] = [], later: Event[] = [], bosses = [...new Set(m.fights.map((f) => f.boss))], abilities = new Map<string, number>(), all = m.group.map((_, i) => i);
  const say = (t: number, e: string, rest: object = {}) => later.push({ t: Math.round(t * 1000), e, ...rest }), p = (s: number) => `p${s + 1}`;
  const ab = (name: string) => { if (!abilities.has(name)) { abilities.set(name, 1000 + abilities.size); first.push({ t: 0, e: "ability", id: 1000 + abilities.size - 1, name }); } return abilities.get(name)!; };
  const pick = (l: [string, number][]) => { let n = r() * l.reduce((a, x) => a + x[1], 0); return (l.find((x) => (n -= x[1]) < 0) ?? l[0])[0]; };
  first.push({ t: 0, e: "run", ...(m.crowd ? { kind: "world_boss" } : {}), place: { world: m.world, name: m.place }, started: new Date(started).toISOString(), version: m.version ?? "1.0", difficulty: "normal", sends: ["hit", "heal", "miss", "interrupt", "buff", "moment", "armor", "health", "loot"] });
  if (m.guild) first.push({ t: 0, e: "guild", id: "g1", who: "sample-paper-tigers", name: "Paper Tigers" });
  m.group.forEach(([cls, role,,, name], i) => first.push({ t: 0, e: "player", id: p(i), class: cls, role, ...(i ? {} : { leader: true }), ...(name ? { who: id(name), name, ...(m.guild ? { guild: "g1" } : {}) } : {}) }));
  if (m.public) first.push({ t: 0, e: "public", on: true });
  bosses.forEach((name, i) => first.push({ t: 0, e: "unit", id: `u${i + 1}`, name, boss: true }));
  const help = bosses.filter((b) => ADDS[b]); help.forEach((b, i) => first.push({ t: 0, e: "unit", id: `a${i + 1}`, name: ADDS[b] }));
  const deadAt: [t: number, slot: number][] = [];
  // Buffs have their own dice, so everything else stays as it was.
  const q = rng(m.seed + 7000), always = (s: number, t: number) => { for (const [name, on, every] of KEEPS[m.group[s][0]]) if (!every && on === "self" && t < m.length) say(t, "buff", { to: p(s), from: p(s), ability: ab(name) }); };
  all.forEach((s) => always(s, 0));
  /** When the boss of a fight is open, and who stopped its cast. The group breaks its armor first. */
  const OPEN = 6, moments = (f: Fight) => { const out: [t: number, slot: number][] = []; for (let t = f.at + 17, i = 1; t < f.at + f.for; t += 24, i++) { const s = all[(i * 2) % all.length]; if (!f.dead.some((d) => d[1] === s && f.at + d[0] <= t)) out.push([t, s]); } return out; };
  const buffs = (f: Fight, unit: string, own: string[]) => {
    const end = f.at + f.for, died = (s: number) => f.at + (f.dead.find((d) => d[1] === s)?.[0] ?? Infinity), still = end;
    /** Each time it lands, until somebody isn't there anymore. It ends by itself when the next one comes too late. */
    const keep = (times: number[], from: string, to: string, until: number, ability: number, lasts: number, more: object, stacks = 1) => times.forEach((t, i) => {
      if (t >= until) return;
      const next = times[i + 1] ?? Infinity, off = t + lasts;
      say(t, "buff", { to, from, ability, ...(stacks > 1 ? { stacks: Math.min(stacks, i + 1) } : {}), ms: lasts * 1000, ...more });
      if (off < until && (off < next || next >= until) && off < m.length) say(off, "buff_end", { to, from, ability, why: "expired" });
    });
    for (const s of all) for (const [name, on, every, lasts, stacks] of KEEPS[m.group[s][0]]) {
      if (!every || (on === "tank" && m.group[s][1] !== "healer")) continue;
      const times: number[] = [];
      for (let t = f.at + 1 + q() * Math.min(8, every); t < Math.min(end, died(s)); t += every * (0.85 + q() * 0.4)) times.push(t);
      const to = on === "boss" ? [] : on === "self" ? [s] : on === "tank" ? [0] : m.crowd ? [s] : all;
      for (const o of to) keep(times, p(s), p(o), died(o), ab(name), lasts!, {}, stacks);
      if (on === "boss") keep(times, p(s), unit, still, ab(name), lasts!, { harmful: true }, stacks);
    }
    // What the boss leaves on somebody, until it's over or a healer takes it off.
    const healer = all.find((s) => m.group[s][1] === "healer");
    for (let t = f.at + 9; t < end - 1 && own.length; t += 11 + q() * 8) {
      const up = all.filter((s) => died(s) > t), s = up[Math.floor(q() * up.length)], ability = ab(own[Math.floor(q() * own.length)]), helped = healer !== undefined && q() < 0.65, off = t + (helped ? 1.5 + q() * 4 : 9);
      if (s === undefined) break;
      say(t, "buff", { to: p(s), from: unit, ability, ms: 9000, harmful: true });
      if (off < Math.min(died(s), m.length)) say(off, "buff_end", { to: p(s), from: unit, ability, ...(helped && died(healer) > off ? { why: "dispelled", by: p(healer) } : { why: "expired" }) });
    }
    const points = Math.min(2, all.length);
    say(f.at, "armor", { id: unit, n: points });
    for (const [t] of moments(f)) {
      const up = all.filter((s) => died(s) > t);
      for (let n = points - 1; n >= 0; n--) say(t - 0.4 * (n + 1), "armor", { id: unit, n, by: p(up[Math.floor(q() * up.length)]) });
      keep([t + 0.1], unit, unit, end, ab("Moment of Opportunity"), OPEN, { harmful: true, moment: true });
      if (t + 0.1 + OPEN < end) say(t + 0.1 + OPEN, "armor", { id: unit, n: points });
    }
  };
  m.fights.forEach((f, n) => {
    const unit = `u${bosses.indexOf(f.boss) + 1}`, add = ADDS[f.boss] && `a${help.indexOf(f.boss) + 1}`, end = f.at + f.for, alive = (s: number, t: number) => !f.dead.some((d) => d[1] === s && f.at + d[0] <= t), mine = f.hp * (1 - f.left / 100), own = [...new Set(f.dead.map((d) => d[2]))];
    say(f.at, "pull", { fight: n + 1, name: f.boss, units: [unit] });
    const opened = moments(f);
    for (const s of all) {
      const [cls,, dmg, heal] = m.group[s], times: number[] = [];
      for (let t = f.at + 0.8 + s * 0.13; t < end; t += 1.5) if (alive(s, t)) times.push(t);
      for (const [i, t] of times.entries()) {
        const crit = r() < 0.22, d = Math.round(((mine * dmg) / times.length) * (0.6 + r() * 0.5) * (crit ? 1.9 : 1)), h = Math.round(((mine * 0.58 * heal) / times.length) * (0.7 + r() * 0.6));
        const at = add && i % 9 > 6 ? add : unit, wide = at === unit && opened.some(([o]) => t >= o + 0.1 && t < o + 0.1 + OPEN);
        say(t, "hit", { from: p(s), to: at, ability: ab(pick(DOES[cls])), n: wide ? Math.round(d * 1.5) : d, ...(crit ? { crit } : {}), ...((i + s) % 8 === 3 ? { multi: true } : {}) });
        if ((i + s) % 37 === 20) say(t + 0.1, "miss", { from: p(s), to: at, ability: ab(DOES[cls][0][0]), why: "deflect" });
        const up = all.filter((x) => alive(x, t + 0.2)), to = r() < 0.6 && up.includes(0) ? 0 : up[Math.floor(r() * up.length)];
        if (h && to !== undefined) say(t + 0.2, "heal", { from: p(s), to: p(to), ability: ab(HEALS[cls][Math.floor(r() * HEALS[cls].length)]), n: h, over: Math.round(h * r() * 0.3) });
      }
    }
    for (let t = f.at + 1.1; t < end; t += 2) {
      const up = all.filter((s) => alive(s, t));
      if (!up.length) break;
      const s = up.includes(0) && r() < 0.7 ? 0 : up[Math.floor(r() * up.length)], what = own.length && r() < 0.3 ? own[Math.floor(r() * own.length)] : "Strike";
      if (r() < 0.08) say(t, "miss", { from: unit, to: p(s), ability: ab(what), why: "deflect" });
      else say(t, "hit", { from: unit, to: p(s), ability: ab(what), n: Math.round(((mine * 1.1) / f.for) * (0.7 + r() * 0.6) + 50), shield: Math.round(r() * 300) });
    }
    opened.forEach(([t, s], i) => say(t, "interrupt", { from: p(s), to: unit, ability: ab(own[i % Math.max(1, own.length)] ?? "Strike") }));
    buffs(f, unit, own);
    for (const [after, s, name] of f.dead) { const t = f.at + after; say(t - 0.01, "hit", { from: unit, to: p(s), ability: ab(name), n: Math.round(3000 + r() * 6000), over: Math.round(r() * 900) }); say(t, "death", { id: p(s), by: unit, ability: ab(name) }); say(t, "buff_end", { to: p(s) }); deadAt.push([t, s]); }
    say(end, "buff_end", { to: unit });
    say(end, "over", { fight: n + 1, result: f.left ? "wiped" : "won", left: f.left });
    if (!f.left) say(end, "loot", { fight: n + 1, boss: unit, drop: `d${n + 1}`, item: 900001 + n, name: ["Comet Boots", "Orbit Ring", "Starfall Gloves"][n % 3], count: 1, to: p(n % m.group.length) });
    for (const [, s] of f.dead) { say(end + 9, "alive", { id: p(s) }); always(s, end + 11); }
  });
  for (const [t, s] of m.falls ?? []) { say(t, "hit", { to: p(s), n: Math.round(8000 + r() * 4000), fall: true }); say(t, "death", { id: p(s), fall: true }); say(t, "buff_end", { to: p(s) }); deadAt.push([t, s]); say(t + 20, "alive", { id: p(s) }); always(s, t + 22); }
  let v = 97;
  for (let t = 0; t <= m.length; t += 2) {
    const f = m.fights.find((x) => t >= x.at && t < x.at + x.for), down = (s: number) => deadAt.some(([d, q]) => { const g = m.fights.find((x) => d >= x.at && d <= x.at + x.for); return q === s && d <= t && t < (g ? g.at + g.for + 9 : d + 20); });
    const soon = deadAt.some(([d]) => d > t && d - t < 14);
    v += ((f ? (soon ? 48 : 80) - (r() < 0.12 ? 14 : 0) + r() * 8 : 88 + r() * 11) - v) * (f ? 0.24 : 0.2);
    const of: Record<string, number> = Object.fromEntries(all.map((s) => [p(s), down(s) ? 0 : Math.max(1, Math.min(100, Math.round(v + (r() - 0.5) * 6)))]));
    if (f) of[`u${bosses.indexOf(f.boss) + 1}`] = Math.round(100 - (100 - f.left) * Math.pow((t - f.at) / f.for, 0.95));
    say(t, "health", { of });
  }
  say(m.length, "end", { finished: m.finished !== false });
  return [...first, ...later.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || +(a.e.e === "end") - +(b.e.e === "end") || a.i - b.i).map((x) => x.e)];
}

const FIVE: Member[] = [["warrior", "tank", 0.15, 0.06, "Huck Ironside"], ["medic", "healer", 0.06, 0.79, "Marla Finch"], ["spellslinger", "damage", 0.3, 0.02, "Dex Calloway"], ["stalker", "damage", 0.27, 0.02, "Vesna Quill"], ["esper", "damage", 0.22, 0.11, "Otto Brandt"]];
/** A server may leave names out. Then only the class shows. */
const SHY = FIVE.map((m, i): Member => (i === 1 || i === 4 ? [m[0], m[1], m[2], m[3]] : m));
const BW = "Blade-Wind the Invoker", AE = "Aethros", ST = "Stormtalon", TC = "Thunder Cross", EP = "Electrostatic Pulse", SW = "Static Wave", LS = "Lightning Strike";
const HP: Record<string, number> = { [BW]: 310_000, [AE]: 392_000, [ST]: 468_000 };
const fight = (boss: string, at: number, length: number, left: number, dead: Fight["dead"], hp = HP[boss] ?? 300_000): Fight => ({ boss, hp, at, for: length, left, dead });
const LAIR = { place: "Stormtalon's Lair", world: 382, group: FIVE, guild: true, public: true };

/** The first three can also be streamed live or played as a sample. */
export const MADE: Made[] = [
  { ...LAIR, seed: 7, daysAgo: 1.9, length: 1662, falls: [[718, 3]], fights: [
    fight(BW, 245, 131, 41, [[52, 4, TC], [88, 3, EP], [109, 2, EP], [121, 1, TC], [130, 0, TC]]), fight(BW, 452, 228, 0, [[176, 4, TC]]),
    fight(AE, 790, 276, 0, [[92, 3, "Tornado"], [204, 4, "Gust of Aethros"]]),
    fight(ST, 1120, 121, 58, [[47, 4, LS], [74, 2, SW], [96, 1, SW], [108, 3, LS], [120, 0, SW]]), fight(ST, 1352, 289, 0, [[241, 3, SW]])] },
  { ...LAIR, seed: 21, daysAgo: 5.9, length: 2050, falls: [[600, 3]], fights: [
    fight(BW, 260, 96, 63, [[31, 4, TC], [60, 2, EP], [77, 3, TC], [88, 1, EP], [95, 0, TC]]), fight(BW, 440, 142, 22, [[70, 4, TC], [99, 3, TC], [121, 1, EP], [133, 2, TC], [141, 0, EP]]), fight(BW, 660, 251, 0, [[140, 4, TC], [212, 3, EP]]),
    fight(AE, 1010, 258, 0, [[190, 4, "Tornado"]]),
    fight(ST, 1395, 164, 37, [[62, 4, SW], [101, 1, SW], [130, 2, LS], [149, 3, SW], [163, 0, LS]]), fight(ST, 1680, 332, 0, [[158, 4, SW], [290, 2, LS]])] },
  { ...LAIR, seed: 33, daysAgo: 9.9, length: 1884, fights: [
    fight(BW, 250, 241, 0, [[130, 4, TC], [190, 3, EP]]),
    fight(AE, 600, 122, 55, [[40, 3, "Tornado"], [71, 4, "Tornado"], [98, 1, "Gust of Aethros"], [110, 2, "Gust of Aethros"], [121, 0, "Tornado"]]), fight(AE, 850, 290, 0, [[122, 3, "Tornado"]]),
    fight(ST, 1250, 140, 49, [[58, 4, LS], [91, 2, SW], [117, 1, SW], [130, 3, LS], [139, 0, SW]]), fight(ST, 1530, 318, 0, [[200, 4, SW], [287, 3, SW]])] },
  { ...LAIR, group: SHY, guild: false, seed: 45, daysAgo: 2.6, length: 1995, finished: false, fights: [
    fight(BW, 220, 260, 0, [[120, 2, TC]]), fight(AE, 640, 300, 0, []),
    fight(ST, 1090, 90, 81, [[40, 4, SW], [55, 2, SW], [70, 3, SW], [82, 1, LS], [89, 0, SW]]), fight(ST, 1300, 128, 66, [[50, 4, SW], [83, 3, LS], [99, 2, SW], [120, 1, SW], [127, 0, SW]]), fight(ST, 1520, 171, 34, [[80, 3, SW], [110, 4, LS], [140, 2, SW], [161, 1, SW], [170, 0, LS]]), fight(ST, 1800, 150, 45, [[60, 2, SW], [96, 4, SW], [121, 3, LS], [140, 1, SW], [149, 0, SW]])] },
  { seed: 41, public: true, place: "Outpost M-13", world: 1319, daysAgo: 1.2, length: 1124, group: [["warrior", "damage", 1, 0.3, "Huck Ironside"]], fights: [fight("The Night Watchman", 300, 74, 35, [[74, 0, "Lights Out"]], 80_000), fight("The Night Watchman", 480, 95, 0, [], 80_000), fight("Station Cook", 760, 88, 12, [[88, 0, "Hot Soup"]], 110_000), fight("Station Cook", 940, 140, 0, [], 110_000)] },
  { seed: 44, public: true, place: "Infestation", world: 1232, daysAgo: 0.4, length: 948, group: [["medic", "damage", 1, 0.5, "Marla Finch"]], fights: [fight("Mother of All Bugs", 700, 150, 0, [], 120_000)] },
];

/** Other made-up groups, so the rankings have someone to rank. */
export const GROUPS: Member[][] = [
  FIVE,
  [["engineer", "tank", 0.17, 0.04, "Ada Brisk"], ["esper", "healer", 0.08, 0.84, "Milo Tarn"], ["warrior", "damage", 0.28, 0.01, "Greta Holt"], ["spellslinger", "damage", 0.25, 0.06, "Felix Ward"], ["medic", "damage", 0.22, 0.05, "Nadia Crane"]],
  [["stalker", "tank", 0.18, 0.05, "Silas Reed"], ["spellslinger", "healer", 0.05, 0.88, "Ivy Lark"], ["engineer", "damage", 0.29, 0.01, "Boris Kettle"], ["esper", "damage", 0.24, 0.05, "June Abbot"], ["stalker", "damage", 0.24, 0.01, "Rex Dunmore"]],
  [["warrior", "tank", 0.14, 0.05, "Pearl Stone"], ["medic", "healer", 0.07, 0.86, "Oscar Finley"], ["spellslinger", "damage", 0.33, 0.01, "Wren Castle"], ["medic", "damage", 0.21, 0.07, "Hugo Vance"], ["warrior", "damage", 0.25, 0.01, "Lena Marsh"]],
];
/** The same made-up run with another group. Only the first group has a guild. */
export const by = (m: Made, group: number): Made => (m.group.length === 5 ? { ...m, group: GROUPS[group % GROUPS.length], guild: group % GROUPS.length === 0 } : m);
/** The same run a little slower or faster, with the first death in a won fight left out. */
const paced = (m: Made, by: number): Made => ({ ...m, length: Math.round(m.length * by), falls: m.falls?.map(([at, s]) => [at * by, s]), fights: m.fights.map((f) => ({ ...f, at: f.at * by, for: f.for * by, dead: (f.left ? f.dead : f.dead.slice(1)).map(([after, s, what]) => [after * by, s, what]) })) });
MADE.push(...([[1, 1, 4.1, 0.97], [2, 2, 3.2, 1.04], [0, 3, 6.6, 1.08], [1, 2, 8.3, 0.93], [2, 1, 7.4, 0.9]] as const).map(([i, g, daysAgo, pace]) => ({ ...paced(by(MADE[i], g), pace), seed: 60 + g * 10 + i, daysAgo })));
