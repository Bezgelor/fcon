import { rng } from "../lib/pencil.ts";

/** Made-up runs, written as real recordings so they pass through the same reader as an upload. */
interface Fight { boss: string; hp: number; at: number; for: number; left: number; dead: [after: number, slot: number, ability: string][] }
export interface Made { seed: number; realm: string; place: string; daysAgo: number; length: number; group: [cls: string, role: string, damage: number, healing: number][]; name?: string; fights: Fight[]; falls?: [at: number, slot: number, meters: number][]; finished?: boolean }

export function record(m: Made, now: number): string {
  const r = rng(m.seed), out: string[] = [], base = 5_000_000, bosses = [...new Set(m.fights.map((f) => f.boss))];
  let n = 0;
  const events: [ms: number, line: string][] = [], say = (t: number, line: string) => events.push([Math.round(t * 1000), line]);
  const deadAt: [t: number, slot: number][] = [];
  for (const f of m.fights) {
    const unit = 9000 + bosses.indexOf(f.boss), beats = Math.floor(f.for / 2), slots = m.group.map((_, i) => i);
    say(f.at, `PULL|${unit}`);
    const alive = (s: number, t: number) => !f.dead.some((d) => d[1] === s && f.at + d[0] < t);
    for (const s of slots) {
      const [, , dmg, heal] = m.group[s], mine = f.hp * (1 - f.left / 100);
      const times = Array.from({ length: beats }, (_, i) => f.at + 1 + i * 2).filter((t) => alive(s, t) && t < f.at + f.for);
      for (const t of times) {
        const d = Math.round((mine * dmg * (0.75 + r() * 0.5)) / times.length), h = Math.round((mine * 0.58 * heal * (0.75 + r() * 0.5)) / times.length);
        if (d) say(t, `DMG|${s}|${unit}|${d}`);
        if (h) say(t + 0.2, `HEAL|${s}|${h}`);
      }
    }
    for (const [after, s, ability] of f.dead) { say(f.at + after - 0.4, `HIT|${s}|${f.boss}|${ability}|${Math.round(2000 + r() * 6000)}`); say(f.at + after, `DEAD|${s}`); deadAt.push([f.at + after, s]); }
    say(f.at + f.for, `OVER|${unit}|${f.left ? 0 : 1}|${f.left}`);
  }
  for (const [t, s, meters] of m.falls ?? []) { say(t, `FALL|${s}|${meters}`); say(t + 0.1, `DEAD|${s}`); deadAt.push([t + 0.1, s]); }
  // Health, once every two seconds. The dead are at zero until the fight is over, or for twenty seconds outside one.
  let v = 97;
  for (let t = 0; t <= m.length; t += 2) {
    const f = m.fights.find((x) => t >= x.at && t <= x.at + x.for), down = (s: number) => deadAt.some(([d, q]) => q === s && d <= t && (f ? d >= f.at : t < d + 20 && !m.fights.some((x) => x.at > d && x.at <= t)));
    const soon = deadAt.some(([d]) => d > t && d - t < 14);
    v += ((f ? (soon ? 48 : 80) - (r() < 0.12 ? 14 : 0) + r() * 8 : 88 + r() * 11) - v) * (f ? 0.24 : 0.2);
    say(t, `HP|${m.group.map((_, s) => (down(s) ? 0 : Math.max(1, Math.min(100, Math.round(v + (r() - 0.5) * 6))))).join(",")}`);
  }
  events.sort((a, b) => a[0] - b[0]);
  const line = (ms: number, s: string) => out.push(`${n++}|${base + ms}|${s}`);
  line(0, `RUN|1|${m.realm}|${m.place}|${Math.round(now - m.daysAgo * 86_400_000)}`);
  m.group.forEach(([cls, role], i) => line(0, `PLAYER|${i}|${cls}|${role}|${i ? 0 : 1}${!i && m.name ? "|" + m.name : ""}`));
  bosses.forEach((b, i) => line(0, `BOSS|${9000 + i}|${b}`));
  for (const [ms, s] of events) line(ms, s);
  line(m.length * 1000, `END|${m.finished === false ? 0 : 1}`);
  return out.join("\n") + "\n";
}

const FIVE: Made["group"] = [["Warrior", "Tank", 0.15, 0.06], ["Medic", "Healer", 0.06, 0.79], ["Spellslinger", "Damage", 0.3, 0.02], ["Stalker", "Damage", 0.27, 0.02], ["Esper", "Damage", 0.22, 0.11]];
const BW = "Blade-Wind the Invoker", AE = "Aethros", ST = "Stormtalon", TC = "Thunder Cross", EP = "Electrostatic Pulse", SW = "Static Wave", LS = "Lightning Strike";
const HP: Record<string, number> = { [BW]: 310_000, [AE]: 392_000, [ST]: 468_000 };
const fight = (boss: string, at: number, length: number, left: number, dead: Fight["dead"], hp = HP[boss] ?? 300_000): Fight => ({ boss, hp, at, for: length, left, dead });
const LAIR = { place: "Stormtalon's Lair", group: FIVE, name: "Huck Ironside" };

export const MADE: Made[] = [
  { ...LAIR, seed: 7, realm: "Bezgelor", daysAgo: 1.9, length: 1662, falls: [[718, 3, 61]], fights: [
    fight(BW, 245, 131, 41, [[52, 4, TC], [88, 3, EP], [109, 2, EP], [121, 1, TC], [130, 0, TC]]), fight(BW, 452, 228, 0, [[176, 4, TC]]),
    fight(AE, 790, 276, 0, [[92, 3, "Tornado"], [204, 4, "Gust of Aethros"]]),
    fight(ST, 1120, 121, 58, [[47, 4, LS], [74, 2, SW], [96, 1, SW], [108, 3, LS], [120, 0, SW]]), fight(ST, 1352, 289, 0, [[241, 3, SW]])] },
  { ...LAIR, seed: 21, realm: "Bezgelor", daysAgo: 5.9, length: 2050, falls: [[600, 3, 48]], fights: [
    fight(BW, 260, 96, 63, [[31, 4, TC], [60, 2, EP], [77, 3, TC], [88, 1, EP], [95, 0, TC]]), fight(BW, 440, 142, 22, [[70, 4, TC], [99, 3, TC], [121, 1, EP], [133, 2, TC], [141, 0, EP]]), fight(BW, 660, 251, 0, [[140, 4, TC], [212, 3, EP]]),
    fight(AE, 1010, 258, 0, [[190, 4, "Tornado"]]),
    fight(ST, 1395, 164, 37, [[62, 4, SW], [101, 1, SW], [130, 2, LS], [149, 3, SW], [163, 0, LS]]), fight(ST, 1680, 332, 0, [[158, 4, SW], [290, 2, LS]])] },
  { ...LAIR, seed: 33, realm: "Bezgelor", daysAgo: 9.9, length: 1884, fights: [
    fight(BW, 250, 241, 0, [[130, 4, TC], [190, 3, EP]]),
    fight(AE, 600, 122, 55, [[40, 3, "Tornado"], [71, 4, "Tornado"], [98, 1, "Gust of Aethros"], [110, 2, "Gust of Aethros"], [121, 0, "Tornado"]]), fight(AE, 850, 290, 0, [[122, 3, "Tornado"]]),
    fight(ST, 1250, 140, 49, [[58, 4, LS], [91, 2, SW], [117, 1, SW], [130, 3, LS], [139, 0, SW]]), fight(ST, 1530, 318, 0, [[200, 4, SW], [287, 3, SW]])] },
  { ...LAIR, name: undefined, seed: 45, realm: "Nexus Test Realm", daysAgo: 2.6, length: 1995, finished: false, fights: [
    fight(BW, 220, 260, 0, [[120, 2, TC]]), fight(AE, 640, 300, 0, []),
    fight(ST, 1090, 90, 81, [[40, 4, SW], [55, 2, SW], [70, 3, SW], [82, 1, LS], [89, 0, SW]]), fight(ST, 1300, 128, 66, [[50, 4, SW], [83, 3, LS], [99, 2, SW], [120, 1, SW], [127, 0, SW]]), fight(ST, 1520, 171, 34, [[80, 3, SW], [110, 4, LS], [140, 2, SW], [161, 1, SW], [170, 0, LS]]), fight(ST, 1800, 150, 45, [[60, 2, SW], [96, 4, SW], [121, 3, LS], [140, 1, SW], [149, 0, SW]])] },
  { seed: 41, realm: "Bezgelor", place: "Outpost M-13", daysAgo: 1.2, length: 1124, group: [["Warrior", "Damage", 1, 0.3]], name: "Huck Ironside", fights: [fight("The Night Watchman", 300, 74, 35, [[74, 0, "Lights Out"]], 80_000), fight("The Night Watchman", 480, 95, 0, [], 80_000), fight("Station Cook", 760, 88, 12, [[88, 0, "Hot Soup"]], 110_000), fight("Station Cook", 940, 140, 0, [], 110_000)] },
  { seed: 44, realm: "Bezgelor", place: "Infestation", daysAgo: 0.4, length: 948, group: [["Medic", "Damage", 1, 0.5]], fights: [fight("Mother of All Bugs", 700, 150, 0, [], 120_000)] },
];
/** Which made-up realm ran which version. "Nexus Test Realm" isn't in here, so its runs have no known version. */
export const MADE_VERSIONS = [["Bezgelor", "Bezgelor", "1.2.11", 60, 7.5], ["Bezgelor", "Bezgelor", "1.2.12", 7.5, null]] as const;
