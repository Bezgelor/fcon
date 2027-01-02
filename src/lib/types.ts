/** One run, worked out from a server's stream. Every page and every drawing starts from this. Times are seconds from the start. */
export interface Run {
  realm: string;
  project: string;
  version: string;
  difficulty: string;
  /** A world boss: whoever was there, not one group. */
  crowd?: true;
  /** The server supplied a separate copy with replacement names and IDs. */
  replay?: true;
  place: string;
  /** When the run started, in milliseconds since 1970. */
  startedAt: number;
  length: number;
  finished: boolean;
  /** Still going on. */
  live?: boolean;
  /** The server had to leave something out, or the stream broke off. */
  missing?: boolean;
  /** The kinds of events this server records. What isn't in here is "not recorded", not zero. */
  sends: string[];
  players: Player[];
  attempts: Attempt[];
  deaths: Death[];
  /** The group's average, in percent. Empty when the server doesn't record health. */
  health: { t: number; h: number }[];
}

export type Role = "Tank" | "Healer" | "Damage";
export interface Player { cls: string; role?: Role; name?: string; guild?: string }

/** One stack, including any portions already delivered. Player indices use this run's roster. */
export interface Drop {
  t: number;
  boss: string;
  item: number;
  name?: string;
  count: number;
  awards: { t: number; player: number; count: number }[];
}

export interface Attempt {
  boss: string;
  /** Which attempt at this boss, from 1. */
  no: number;
  start: number;
  length: number;
  won: boolean;
  /** Still fighting. */
  going?: boolean;
  /** The boss went home without a wipe. */
  reset?: boolean;
  /** Percent of health the boss had left. 0 when it was defeated, null when nobody knows yet. */
  left: number | null;
  /** The boss's health during the attempt, at most every five seconds. */
  boss_health: { t: number; h: number }[];
  /** One number for each player, in the order of `players`. */
  damage: number[];
  healing: number[];
  taken: number[];
  /** Seconds in which each player did something (src/lib/build.ts). Missing in runs whose recording was gone before we counted it. */
  active?: number[];
  loot?: Drop[];
  detail?: Detail;
}

/** Lists that came later are missing from runs whose recording is gone. */
export interface Detail { did: Use[]; took: Blow[]; stops?: Stop[]; to?: Toward[]; held?: Held[]; gave?: Gave[]; dispels?: Dispel[]; moments?: Moment[]; broke?: Broke[] }
/** What one player did with one ability in one attempt. `over` is overkill or overhealing, and `missed` how often a hit didn't land. */
export interface Use { player: number; ability: string; heal: boolean; n: number; crits: number; multis?: number; total: number; most: number; over: number; missed?: number }
/** What one ability did to one player in one attempt. `stopped` is what shields and absorbs took, `missed` how often it didn't land. */
export interface Blow { player: number; by: string; ability: string; n: number; crits: number; multis?: number; total: number; most: number; stopped: number; missed: number }

/** What one player did to one enemy, or healed one player (`ally`). `stopped` is what the enemy's shield and absorbs took. World bosses have no list of who healed whom. */
export interface Toward { player: number; heal: boolean; to?: string; ally?: number; boss?: true; n: number; total: number; over: number; stopped: number }
/** Casts one player interrupted. `of` is who was casting. */
export interface Stop { player: number; ability: string; of: string; n: number }
/** How long one player, or the boss (`to`), had a buff or debuff in one attempt. `n` is how often it landed, `time` the seconds it was on, `most` its most stacks. Copies from several players count once. */
export interface Held { player?: number; to?: string; ability: string; harmful?: true; n: number; time: number; most: number }
/** The same for what one player put on somebody else: on the boss (`to`), or on another player (`ally`, not in a crowd). */
export interface Gave extends Held { player: number; ally?: number }
/** What one player took off somebody: a debuff off a player (`ally`), or a buff off an enemy (`to`). */
export interface Dispel { player: number; ability: string; harmful?: true; to?: string; ally?: number; n: number }
/** One Moment of Opportunity: the boss `to` was open from `t` seconds after the pull. `by` stopped its cast, and `damage` is what each player did to it until it closed. */
export interface Moment { t: number; length: number; to: string; by?: number; cast?: string; damage: number[]; /** When several attempts are added up: which one, from 0. */ attempt?: number }
/** How many points of interrupt armor one player took off the boss. */
export interface Broke { player: number; n: number }
/** The names behind the ids in a recording. `slots` are places in `players`. */
export interface Words { slots: Record<string, number>; units: Record<string, string>; abilities: Record<string, string> }

export interface Death {
  t: number;
  player: number;
  /** The ability that landed last, or "A fall". */
  cause: string;
  /** Who it came from. GROUND for a fall, UNKNOWN when nothing was recorded just before. */
  by: string;
  /** Index into `attempts`, or -1 between fights. */
  attempt: number;
}

export const GROUND = "The ground";
export const UNKNOWN = "Not known";
