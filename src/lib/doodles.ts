import { BLUE, PAPER, PEN, RED, cross, esc, f1, hand, hatchBelow, stroke } from "./pencil.ts";
import type { Player, Role } from "./types.ts";

/** Our own drawings, about 120 wide around 0,0. No game art. `shape` is the outline that gets shaded, `lines` go on top. */
interface Doodle { shape: string; lines: string; eyes?: boolean }

const whirl = (() => {
  const p: string[] = [];
  for (let i = 0; i <= 150; i++) {
    const u = i / 150, a = u * 6.5 * Math.PI * 2 + 2.6, r = 50 * Math.pow(1 - u, 0.85) + 4;
    p.push(`${f1(Math.cos(a) * r + 9 * Math.sin(u * 5))} ${f1(-44 + u * 94 + Math.sin(a) * r * 0.2)}`);
  }
  return "M" + p.join("L");
})();

const BOSSES: Record<string, Doodle> = {
  "Blade-Wind the Invoker": {
    shape: "M-25-12C-40-40-46-52-52-58C-34-56-26-44-20-30C-22-50-20-62-16-72C-6-60-6-48-6-34C-2-54 4-66 8-76C16-62 12-46 8-33C18-48 28-58 38-62C38-46 30-34 22-26C34-34 46-36 56-36C48-24 36-16 25-11C28 16 14 42 0 52C-14 42-28 16-25-12Z",
    lines: "M-25-12C-10-20 10-20 25-11M-44-50L-22-20M-15-62L-10-24M7-66L3-24M33-54L14-22M48-33L22-16M-17-3L-4 3M17-3L4 3M-14 1L-6 5M14 1L6 5M0 5L-4 18L4 18M-14 27L-8 22L-3 29L2 22L7 29L13 23M-19 12L-11 15M19 12L11 15M-60 8C-46-4-36 6-42 14C-46 18-52 14-48 10M-62 26C-50 18-42 24-36 22M60 8C46-4 36 6 42 14C46 18 52 14 48 10M62 26C50 18 42 24 36 22",
  },
  Aethros: { shape: "M-50-48C-54-28-30-12-20 10C-14 26-8 40-4 52L6 52C14 36 20 20 28 4C40-14 60-30 50-50C24-64-28-62-50-48Z", lines: whirl, eyes: true },
  Stormtalon: {
    shape: "M-18-8C-26-34-44-54-72-58C-66-50-64-42-70-32C-60-34-56-26-62-14C-52-18-46-12-48 0C-38-6-30-2-28 8C-24 6-20 8-17 12C-18 26-12 38-6 42L6 42C12 38 18 26 17 12C20 8 24 6 28 8C30-2 38-6 48 0C46-12 52-18 62-14C56-26 60-34 70-32C64-42 66-50 72-58C44-54 26-34 18-8C24-18 24-30 19-38L30-60L12-47C4-51-4-51-12-47L-30-60L-19-38C-24-30-24-18-18-8Z",
    lines: "M-18-8C-24-18-24-30-19-38L-30-60L-12-47C-4-51 4-51 12-47L30-60L19-38C24-30 24-18 18-8M-6-49L0-66L6-49M-19-33L-4-25M19-33L4-25M-14-28C-13-21-7-21-6-25M14-28C13-21 7-21 6-25M-9-17C-4-24 4-24 9-17C8-6 3 0 0 10C-3 0-8-6-9-17ZM-7-13C-3-10 3-10 7-13M-18-8C-14-2-10 2-6 2M18-8C14-2 10 2 6 2M-70-32L-27-15M-62-14L-26-4M-48 0L-24 4M70-32L27-15M62-14L26-4M48 0L24 4M-11 18Q0 23 11 18M-10 27Q0 32 10 27M-10 40L-13 51M-13 51L-22 56M-13 51L-13 59M-13 51L-5 56M10 40L13 51M13 51L22 56M13 51L13 59M13 51L5 56M-50 14L-59 31L-50 30L-60 50M50 14L59 31L50 30L60 50",
  },
  "Kraggar the Earth-Render": {
    shape: "M-66 18C-70 8-66-4-56-8C-54-18-44-24-34-22C-30-27-26-29-20-30L-30-48L-16-44L-20-68L-4-54L4-80L16-56L30-74L31-48L48-54L42-28C54-20 60-8 58 6L62 40L42 41L40 21C28 27 12 28-2 24L0 43L-21 43L-23 22C-30 26-34 26-38 25C-46 30-60 28-66 18Z",
    lines: "M-20-30C-4-36 24-36 42-28M-16-44L-9-33M-20-68L-8-34M4-80L2-35M-4-54L2-35M16-56L12-35M30-74L20-34M31-48L28-33M48-54L34-31M-34-22C-26-12-26 6-38 25M-66 16C-58 20-50 18-44 11M-59-7L-48-3M-52 0L-51 2M-61 7L-60 9M-21 43L-20 37M-14 43L-13 37M-7 43L-7 37M42 41L43 35M49 41L49 35M56 40L55 34M-14-10L-8-7M2-14L8-12M20-10L26-13M34-4L40-7M10 4L15 2M24 10L30 8",
  },
};
/** For anyone we haven't drawn yet. */
const SOMEBODY: Doodle = {
  shape: "M-34 44C-44 20-44-10-32-26C-44-34-50-50-46-64C-34-58-24-50-18-40C-6-46 6-46 18-40C24-50 34-58 46-64C50-50 44-34 32-26C44-10 44 20 34 44C24 36 16 52 8 44C2 38-6 38-10 44C-18 52-26 38-34 44Z",
  lines: "M-22-14L-7-7M22-14L7-7M-15-3L-14-2M15-3L14-2M-18 16L-11 11L-5 17L1 11L7 17L13 11L18 16",
};
const GROUND = "M-60 23C-44-4-26-24 0-24C26-24 44-4 60 23C20 28-20 18-60 23M-24-6L-8 1M24-6L8 1M-16 2L-13 5M16 2L13 5M-13 15C-6 8 6 8 13 15M-46 2L-50-12M-42-3L-41-16M42-3L44-17M47 3L54-9M-6-24L-9-34M0-24L2-36";

export function boss(name: string, left?: number): string {
  if (name === "The ground") return `<path d="M-58 22C-44-4-26-24 0-24C26-24 44-4 58 22" fill="${PAPER}"/>${stroke(GROUND, RED, 3)}`;
  const d = BOSSES[name] ?? SOMEBODY;
  const eyes = `<path d="M-33-40L-3-26C-6-12-29-14-33-40ZM35-41L5-26C8-12 31-15 35-41Z" fill="${PAPER}" stroke="${RED}" stroke-width="3.4" stroke-linejoin="round"/><circle cx="-15" cy="-24" r="3.4" fill="${RED}"/><circle cx="17" cy="-24" r="3.4" fill="${RED}"/>`;
  return `<path d="${d.shape}" fill="${PAPER}" fill-opacity="0.85"/>${left ? hatchBelow(d.shape, levelOf(left), RED) : ""}${d.eyes ? "" : stroke(d.shape, RED, 3)}${stroke(d.lines, RED, 2.6)}${d.eyes ? eyes : ""}`;
}
export const isDrawn = (name: string): boolean => name in BOSSES;
/** Where the shading stops for a share of health left. */
export const levelOf = (left: number) => 54 - (left / 100) * 122;

/** Two strokes through a boss that went down. */
export const struck = stroke("M-60 54Q0-6 64-62M-56-58Q8 0 60 52", BLUE, 6, 'opacity="0.85"');

/** The big one beside an attempt: shaded in by the health it had left, or crossed out. */
export function bossPanel(name: string, won: boolean, known: number | null): string {
  const left = known ?? 100, y = levelOf(left);
  return `<svg class="big" viewBox="-80 -84 160 152" role="img" aria-label="${esc(name)}, ${won ? "defeated" : known === null ? "health not known" : left + "% health left"}">${boss(name, left)}${won ? struck : stroke(`M-74 ${f1(y + 1)}Q0 ${f1(y - 3)} 74 ${f1(y)}`, PEN, 2.6, 'stroke-dasharray="7 6"')}</svg>`;
}
export const bossSmall = (name: string): string =>
  name === "The ground" ? `<svg class="wx" width="88" height="52" viewBox="-64 -42 128 74" aria-hidden="true">${boss(name)}</svg>` : `<svg class="wx" width="88" height="82" viewBox="-72 -78 144 138" aria-hidden="true">${boss(name)}</svg>`;

/* Players wear a steel helmet and carry something from their class. */
const GEAR: Record<string, string> = {
  Warrior: "M10-36L25-39M-15-44C-24-47-32-44-34-41C-35-26-29-17-23-13C-17-18-12-28-13-43M-23-41L-23-19M-31-32L-15-33M20-46L36-60M20-46L17-50M20-46L24-43",
  Medic: "M10-36L24-28M-10-36L-24-28M24-28L24-12L40-12L40-28ZM32-25L32-15M27-20L37-20",
  Spellslinger: "M10-36L27-36M-10-36L-27-36M27-31L27-40L38-40M-27-31L-27-40L-38-40M42-40L47-40M-42-40L-47-40",
  Stalker: "M10-36L23-26M-10-36L-23-26M23-26L36-38M23-26L38-31M23-26L37-23M-23-26L-36-38M-23-26L-38-31M-23-26L-37-23",
  Esper: "M10-36L25-48M-10-36L-22-26M29-54L34-66L39-54L34-42ZM-34-50L-31-58L-28-50L-31-42Z",
  Engineer: "M10-36L28-34M-10-36L8-28M4-38L34-38L34-29L4-29ZM34-36L46-36M34-31L46-31M-24 0L-24-14L-12-14L-12 0ZM-18-14L-18-20",
};
/** A small sign for what somebody does in the group: a shield, a cross, or a blade. */
const SIGNS: Record<Role, [lines: string, color: string]> = {
  Tank: ["M-7-8Q0-5 7-8C8 1 5 7 0 10C-5 7-8 1-7-8ZM0-4L0 5", BLUE], Healer: ["M0-8L0 8M-8 0L8 0", "var(--good)"], Damage: ["M-7 8L7-7M7-7L2-6M7-7L6-2M-8 3L-3 8", RED],
};
export const sign = (role: Role, title: string): string => `<svg class="sign" width="18" height="18" viewBox="-11 -11 22 22" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>${stroke(SIGNS[role][0], SIGNS[role][1], role === "Healer" ? 4.4 : 2.6)}</svg>`;
/** On their back when they died, a question mark where the name isn't known. */
export function figure(p: Player, dead: boolean, seed: number, width = 70): string {
  const body = `<path d="M-15-56C-16-79 16-79 15-56Z" fill="${BLUE}" fill-opacity="0.2"/>${stroke("M-19-55C-8-58 8-58 19-55M-15-56C-16-79 16-79 15-56M-10-54C-10-41 10-41 10-54M0-44L0-20M0-38L-10-36M0-38L10-36M0-20L-10 0L-16 0M0-20L10 0L16 0" + GEAR[p.cls], BLUE, 2.8)}${p.cls === "Medic" ? stroke("M0-73L0-62M-5.5-67.5L5.5-67.5", RED, 3) : ""}`;
  const face = !p.name ? `<text x="0" y="-45" text-anchor="middle" ${hand} font-size="15" fill="${BLUE}">?</text>` : dead ? cross(-4, -50, 2, seed, BLUE, 1.7) + cross(4, -50, 2, seed + 4, BLUE, 1.7) : stroke("M-4-51V-50M4-51V-50M-4-46Q0-44 4-46", BLUE, 2);
  return `<svg class="wx" width="${width}" height="${f1(width * (dead ? 0.62 : 0.94))}" viewBox="${dead ? "-48 -52 96 60" : "-48 -82 96 90"}" role="img" aria-label="${dead ? "Died" : "Survived"}">${dead ? `<g transform="translate(-34 -7) rotate(90) scale(.86)">${body}${face}</g>${cross(34, -36, 7, seed + 1)}` : body + face}</svg>`;
}

export const star = `<svg class="star" viewBox="-100 -100 200 200" aria-hidden="true"><g fill="currentColor">${[0, 1, 2, 3, 4].map((i) => `<path transform="rotate(${i * 72})" d="M-2.5-74L-2.5-6L-19-26ZM2.5-74L2.5-6L19-26Z"/>`).join("")}</g><circle r="88" fill="none" stroke="currentColor" stroke-width="11" stroke-dasharray="104 6.6"/></svg>`;
