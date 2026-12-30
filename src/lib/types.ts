/** One run, worked out from a recording. The site and DRED both draw from this. Times are seconds from the start. */
export interface Run {
  realm: string;
  place: string;
  /** When the run started, in milliseconds since 1970. */
  startedAt: number;
  length: number;
  finished: boolean;
  players: Player[];
  attempts: Attempt[];
  deaths: Death[];
  health: { t: number; h: number }[];
}

export interface Player {
  cls: string;
  role: Role;
  /** The player who made the recording. */
  self: boolean;
  /** Only ever set for `self`, and only if they chose to show it. */
  name?: string;
}

export type Role = "Tank" | "Healer" | "Damage";

export interface Attempt {
  boss: string;
  /** Which attempt at this boss, from 1. */
  no: number;
  start: number;
  length: number;
  won: boolean;
  /** Percent of health the boss had left. 0 when it was defeated. */
  left: number;
  /** One number for each player, in the order of `players`. */
  damage: number[];
  healing: number[];
  taken: number[];
  /** Every ability, added up. Only servers send enough for this. */
  detail?: { did: Use[]; took: Blow[] };
}

/** What one player did with one ability in one attempt. `over` is overkill or overhealing. */
export interface Use { player: number; ability: string; heal: boolean; n: number; crits: number; total: number; most: number; over: number }
/** What one ability did to one player in one attempt. `stopped` is what shields and absorbs took, `missed` how often it was deflected. */
export interface Blow { player: number; by: string; ability: string; n: number; crits: number; total: number; most: number; stopped: number; missed: number }

export interface Death {
  t: number;
  player: number;
  /** The ability that landed last, or "Fell 61 meters". */
  cause: string;
  /** Who it came from. "The ground" for a fall, "Not known" when nothing was recorded just before. */
  by: string;
  /** Index into `attempts`, or -1 between fights. */
  attempt: number;
}

export const GROUND = "The ground";
export const UNKNOWN = "Not known";
