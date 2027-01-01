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
const id = (s: string) => "sample-" + s.toLowerCase().replaceAll(" ", "-");

export function stream(m: Made, started: number): Event[] {
  const r = rng(m.seed), first: Event[] = [], later: Event[] = [], bosses = [...new Set(m.fights.map((f) => f.boss))], abilities = new Map<string, number>(), all = m.group.map((_, i) => i);
  const say = (t: number, e: string, rest: object = {}) => later.push({ t: Math.round(t * 1000), e, ...rest }), p = (s: number) => `p${s + 1}`;
  const ab = (name: string) => { if (!abilities.has(name)) { abilities.set(name, 1000 + abilities.size); first.push({ t: 0, e: "ability", id: 1000 + abilities.size - 1, name }); } return abilities.get(name)!; };
  const pick = (l: [string, number][]) => { let n = r() * l.reduce((a, x) => a + x[1], 0); return (l.find((x) => (n -= x[1]) < 0) ?? l[0])[0]; };
  first.push({ t: 0, e: "run", ...(m.crowd ? { kind: "world_boss" } : {}), place: { world: m.world, name: m.place }, started: new Date(started).toISOString(), version: m.version ?? "1.0", difficulty: "normal", sends: ["hit", "heal", "miss", "health", "loot"] });
  if (m.guild) first.push({ t: 0, e: "guild", id: "g1", who: "sample-paper-tigers", name: "Paper Tigers" });
  m.group.forEach(([cls, role,,, name], i) => first.push({ t: 0, e: "player", id: p(i), class: cls, role, ...(i ? {} : { leader: true }), ...(name ? { who: id(name), name, ...(m.guild ? { guild: "g1" } : {}) } : {}) }));
  if (m.public) first.push({ t: 0, e: "public", on: true });
  bosses.forEach((name, i) => first.push({ t: 0, e: "unit", id: `u${i + 1}`, name, boss: true }));
  const deadAt: [t: number, slot: number][] = [];
  m.fights.forEach((f, n) => {
    const unit = `u${bosses.indexOf(f.boss) + 1}`, end = f.at + f.for, alive = (s: number, t: number) => !f.dead.some((d) => d[1] === s && f.at + d[0] <= t), mine = f.hp * (1 - f.left / 100), own = [...new Set(f.dead.map((d) => d[2]))];
    say(f.at, "pull", { fight: n + 1, name: f.boss, units: [unit] });
    for (const s of all) {
      const [cls,, dmg, heal] = m.group[s], times: number[] = [];
      for (let t = f.at + 0.8 + s * 0.13; t < end; t += 1.5) if (alive(s, t)) times.push(t);
      for (const t of times) {
        const crit = r() < 0.22, d = Math.round(((mine * dmg) / times.length) * (0.6 + r() * 0.5) * (crit ? 1.9 : 1)), h = Math.round(((mine * 0.58 * heal) / times.length) * (0.7 + r() * 0.6));
        say(t, "hit", { from: p(s), to: unit, ability: ab(pick(DOES[cls])), n: d, ...(crit ? { crit } : {}) });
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
    for (const [after, s, name] of f.dead) { const t = f.at + after; say(t - 0.01, "hit", { from: unit, to: p(s), ability: ab(name), n: Math.round(3000 + r() * 6000), over: Math.round(r() * 900) }); say(t, "death", { id: p(s), by: unit, ability: ab(name) }); deadAt.push([t, s]); }
    say(end, "over", { fight: n + 1, result: f.left ? "wiped" : "won", left: f.left });
    if (!f.left) say(end, "loot", { fight: n + 1, boss: unit, drop: `d${n + 1}`, item: 900001 + n, name: ["Comet Boots", "Orbit Ring", "Starfall Gloves"][n % 3], count: 1, to: p(n % m.group.length) });
    for (const [, s] of f.dead) say(end + 9, "alive", { id: p(s) });
  });
  for (const [t, s] of m.falls ?? []) { say(t, "hit", { to: p(s), n: Math.round(8000 + r() * 4000), fall: true }); say(t, "death", { id: p(s), fall: true }); deadAt.push([t, s]); say(t + 20, "alive", { id: p(s) }); }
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
