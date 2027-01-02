import { SOURCE, version } from "./notes.ts";

/** Everything FCON says about its data, in one place: the guide page, /llms.txt, /openapi.json, /api/v1, and the download links come from here. */
type Type = "number" | "text" | "yes or no" | "list" | "time";
/** A field means the same wherever it appears. */
export const FIELDS: Record<string, [Type, string]> = {
  page: ["text", "Address of the page"], api: ["text", "Address of the same as data"], run: ["text", "Address of the run's page"], events: ["text", "Address of everything that happened there, as data"], graphs: ["text", "Address of this attempt over time, as data"],
  sample: ["yes or no", "Made up, to show what FCON does"], public: ["yes or no", "On the front page and in the rankings. Otherwise only people with the address can open it"], live: ["yes or no", "Still going on, so the numbers grow"], finished: ["yes or no", "The group finished the place"],
  missing: ["yes or no", "The server had to leave something out, or the connection broke off"], recorded: ["text", "What this server records. Anything else is unknown, not zero"], recording_kept: ["yes or no", "Whether single events are still there. They're deleted after a while, and the results stay"],
  realm: ["text", "The game server"], project: ["text", "The project that runs it"], version: ["text", "The version of the game server, or of FCON in the release notes"], place: ["text", "The dungeon, expedition, or world boss"], difficulty: ["text", "For example normal or veteran"], started: ["time", "When the run started, in UTC"], when: ["text", "How long ago the run was, in words"], kind: ["text", "What sort of thing this row is"],
  length_seconds: ["number", "How long it took, in seconds"], at_seconds: ["number", "Seconds from the start of the run"], start_seconds: ["number", "When the attempt began, in seconds from the start of the run"], attempt_seconds: ["number", "Seconds from the pull"], step_seconds: ["number", "How many seconds each row stands for"], runs_finished: ["number", "How many of them were finished"], next: ["text", "Address of the next part"], hours: ["number", "Time in runs, in hours"],
  player: ["number", "Place in this run's list of players, from 1"], name: ["text", "Character name, or the class when the player is anonymous"], anonymous: ["yes or no", "The player doesn't show a name"], class: ["text", "Class"], role: ["text", "Tank, Healer, or Damage"], role_guessed: ["yes or no", "The server didn't say; the role is from what the player did"], guild: ["text", "Guild name"], members: ["text", "The players"],
  attempt: ["number", "Place in this run's list of attempts, from 1. Empty between fights"], boss: ["text", "The boss of the attempt"], try: ["number", "Which attempt at this boss, from 1"], result: ["text", "defeated, failed, reset (the boss went home), or fighting"], boss_left_percent: ["number", "Health the boss had left, in percent"], boss_health_percent: ["number", "The boss's health at that moment, in percent"],
  damage: ["number", "Damage done to enemies"], damage_per_second: ["number", "Damage for each second of the time in this row"], healing: ["number", "Healing done to players, without what was too much"], healing_per_second: ["number", "Healing for each second of the time in this row"], damage_taken: ["number", "Damage received"], active_seconds: ["number", "Seconds in which the player did something: at most three from one hit, heal, miss, or interrupt to the next"], active_percent: ["number", "The same as a share of the fight, in percent"], up_to_death: ["number", "Each failed attempt is only counted up to this death"], deaths: ["number", "How often somebody died"],
  ability: ["text", "The ability"], does: ["text", "damage, healing, or damage_taken"], total: ["number", "All of it together"], uses: ["number", "How often it landed"], hits: ["number", "How often it landed"], critical: ["number", "How many of these were critical"], multi_hits: ["number", "How many of these were multi-hits"], biggest: ["number", "The biggest single one"], too_much: ["number", "Overkill, or healing beyond full health. Not part of the total"], shielded: ["number", "What shields and absorbs took. Not part of the total"], missed: ["number", "How often it didn't land"],
  from: ["text", "Who it came from"], to: ["text", "Who it reached"], on_boss: ["yes or no", "The target was a boss"], times: ["number", "How often"],
  harmful: ["yes or no", "A debuff"], seconds_on: ["number", "How long it was on, in seconds. Copies from several players count once"], percent_on: ["number", "The same as a share of the fight, in percent"], most_stacks: ["number", "The most stacks it had"], stacks: ["number", "How many stacks it has, if it's more than one"], lasts_seconds: ["number", "How long it lasts if nobody renews it or takes it off"],
  moment_damage: ["number", "Damage to the boss while a Moment of Opportunity was on"], moment_damage_per_second: ["number", "The same for each second of those moments"], other_damage: ["number", "All other damage. Both together are the player's damage"], other_damage_per_second: ["number", "The same for each second outside the moments"], moment_percent: ["number", "Share of the player's damage that was in the moments, in percent"], armor: ["number", "Points of interrupt armor the boss had from then on. -1 means it couldn't be interrupted"],
  cause: ["text", "The ability that landed last, or a fall"], death: ["number", "Place in this run's list of deaths, from 1"],
  item: ["number", "The item's number in the game"], item_name: ["text", "The item's name, if the server sent it"], count: ["number", "How many"], received: ["number", "How many of them this player got. Empty when nobody is known to have received it"],
  health_percent: ["number", "Average health of the group, in percent"], amount: ["number", "How much"], why: ["text", "Why it didn't land. For a buff: on, renewed, taken off, ran out, or what the server says. For interrupt armor: what was left"], over_time: ["yes or no", "One tick of an effect over time"], health_before_percent: ["number", "What the receiver had left just before, in percent. It's recorded about once a second"],
  which: ["text", "Which attempts are added up: all, won, or failed"], attempts: ["number", "How many attempts"], players: ["number", "How many players"], bosses_defeated: ["number", "How many bosses were defeated"], runs: ["number", "How many runs"],
  what: ["text", "What was measured"], unit: ["text", "seconds, count, per second, or percent"], first: ["number", "The first one's value"], second: ["number", "The second one's value"], difference: ["number", "First minus second"], better: ["text", "Which one did better: first, second, or same. Empty where that can't be said"], first_uses: ["number", "How often it landed on the first side"], second_uses: ["number", "How often it landed on the second side"], first_side: ["text", "What stands first"], second_side: ["text", "What stands second"], where: ["text", "Where it happened"], value: ["text", "The value"],
  rank: ["number", "Place in this ranking. Two with the same value share one"], of: ["number", "How many are ranked there"], seconds: ["number", "Time in seconds"], per_second: ["number", "Damage or healing for each second of a won fight"], others: ["number", "How many others are compared"], ahead_of_percent: ["number", "How many of them are behind, in percent. Empty while there are fewer than five"],
  middle_per_second: ["number", "The middle player's damage or healing for each second of a won fight"], lower_quarter_per_second: ["number", "A quarter of the players are below this"], upper_quarter_per_second: ["number", "A quarter of the players are above this"], best_per_second: ["number", "The best player's"],
  tries: ["number", "How many attempts"], won: ["number", "How many of them were won"], fastest_seconds: ["number", "Fastest won attempt, in seconds"], best_damage_per_second: ["number", "Best won attempt"], usual_damage_per_second: ["number", "The middle one of all won attempts"], best_healing_per_second: ["number", "Best won attempt"], usual_healing_per_second: ["number", "The middle one of all won attempts"],
  date: ["text", "The day it came out"], heading: ["text", "The version in one line"], changes: ["text", "What changed"],
};
/** The lists an answer can have. Each is a table: every row has the same fields, and a field without a value is left out. */
const PERSON = ["player", "name"], FIGHT = ["attempt", "boss"];
export const LISTS = {
  runs: ["Runs", ["page", "api", "sample", "public", "live", "realm", "project", "version", "place", "difficulty", "started", "length_seconds", "finished", "players", "attempts", "bosses_defeated", "deaths", "player"]],
  players: ["Players, with everything they did in the fights", [...PERSON, "anonymous", "class", "role", "role_guessed", "guild", "damage", "damage_per_second", "healing", "healing_per_second", "damage_taken", "active_seconds", "active_percent", "deaths"]],
  attempts: ["Attempts at a boss", ["attempt", "boss", "try", "result", "boss_left_percent", "start_seconds", "length_seconds", "deaths", "graphs", "events"]],
  attempt_players: ["Each player in each attempt", [...FIGHT, ...PERSON, "damage", "damage_per_second", "healing", "healing_per_second", "damage_taken", "active_seconds", "active_percent", "deaths"]],
  abilities: ["What everyone did, by ability", [...FIGHT, ...PERSON, "ability", "does", "total", "uses", "critical", "multi_hits", "biggest", "too_much", "missed"]],
  hits_taken: ["What hit whom, by ability", [...FIGHT, ...PERSON, "ability", "from", "total", "hits", "critical", "multi_hits", "biggest", "shielded", "missed"]],
  targets: ["Who was damaged or healed by whom", [...FIGHT, ...PERSON, "does", "to", "on_boss", "total", "hits", "too_much", "shielded"]],
  interrupts: ["Interrupted casts", [...FIGHT, ...PERSON, "ability", "from", "times"]],
  buffs: ["Who had which buff or debuff, and how long. Without a player, the boss had it", [...FIGHT, ...PERSON, "on_boss", "ability", "harmful", "seconds_on", "percent_on", "times", "most_stacks"]],
  buffs_given: ["Buffs and debuffs that players put on somebody else", [...FIGHT, ...PERSON, "ability", "harmful", "to", "on_boss", "seconds_on", "percent_on", "times", "most_stacks"]],
  dispels: ["Buffs and debuffs that players took off somebody", [...FIGHT, ...PERSON, "ability", "harmful", "to", "times"]],
  moments: ["Moments of Opportunity. The player is who stopped the cast, and `ability` is that cast", [...FIGHT, "attempt_seconds", "length_seconds", "to", ...PERSON, "ability", "damage", "damage_per_second"]],
  moment_players: ["Each player's damage inside and outside the Moments of Opportunity", [...FIGHT, ...PERSON, "moment_damage", "moment_damage_per_second", "other_damage", "other_damage_per_second", "moment_percent"]],
  armor_broken: ["Points of interrupt armor each player broke", [...FIGHT, ...PERSON, "count"]],
  deaths: ["Deaths", ["death", "at_seconds", ...FIGHT, ...PERSON, "cause", "from", "events"]],
  loot: ["Boss loot", [...FIGHT, "at_seconds", "item", "item_name", "count", ...PERSON, "received"]],
  health: ["The group's health over the run", ["at_seconds", "health_percent"]],
  boss_health: ["The boss's health in each attempt", [...FIGHT, "at_seconds", "boss_health_percent"]],
  steps: ["Each player over time", ["attempt_seconds", ...PERSON, "damage", "healing", "damage_taken"]],
  ability_steps: ["Each ability over time. Steps without anything are left out", ["attempt_seconds", ...PERSON, "ability", "does", "from", "amount"]],
  buff_steps: ["Each buff and debuff over time. Steps without it are left out. `to` is who had it", ["attempt_seconds", "ability", "harmful", "to", "on_boss", "seconds_on"]],
  armor_steps: ["The boss's interrupt armor, each time it changed", ["attempt_seconds", "to", "armor"]],
  events: ["Single events", ["at_seconds", "kind", "from", "ability", "to", "amount", "critical", "multi_hit", "over_time", "shielded", "too_much", "why", "harmful", "stacks", "lasts_seconds", "health_before_percent"]],
  both_abilities: ["Each ability on both sides", ["ability", "does", "from", "first", "first_uses", "second", "second_uses", "difference"]],
  numbers: ["The numbers side by side", ["boss", "what", "unit", "first", "second", "difference", "better"]],
  rankings: ["Places that have rankings", ["page", "api", "sample", "realm", "version", "place", "difficulty", "players", "runs", "started"]],
  groups: ["The best groups", ["kind", "boss", "rank", "of", "seconds", "deaths", "guild", "members", "started", "run"]],
  class_numbers: ["Each class at this boss, everyone once with their best", ["class", "does", "boss", "players", "middle_per_second", "lower_quarter_per_second", "upper_quarter_per_second", "best_per_second"]],
  best_players: ["The best players", ["does", "boss", "rank", "of", "per_second", "name", "class", "role", "guild", "started", "run"]],
  bosses: ["Each boss, from these runs", ["boss", "place", "difficulty", "players", "tries", "won", "fastest_seconds", "best_damage_per_second", "usual_damage_per_second", "best_healing_per_second", "usual_healing_per_second"]],
  standings: ["Beside others of the same class, in public runs of the same kind", ["boss", "place", "difficulty", "players", "version", "class", "does", "per_second", "others", "ahead_of_percent"]],
  records: ["Records", ["what", "value", "where"]],
  killers: ["What the deaths came from", ["from", "times"]],
  attendance: ["Who came to which run", ["started", "place", "run", "name", "class"]],
  roster: ["Members of the guild in these runs", ["name", "class", "runs"]],
  notes: ["Release notes", ["version", "date", "heading", "changes"]],
} satisfies Record<string, [string, string[]]>;
FIELDS.bosses = ["text", "Bosses that can be asked for, or a list of them"]; FIELDS.classes = ["text", "Classes that can be asked for"];
FIELDS.multi_hit = ["yes or no", "It was a multi-hit"];
export type List = keyof typeof LISTS;
export type Param = [name: string, about: string, example?: string];
export interface Address { path: string; page?: string; about: string; lists: List[]; params?: Param[] }
const WHO: Param[] = [["attempt", "Only this attempt, from 1", "2"], ["from", "With an attempt: from this many seconds after the pull", "20"], ["to", "With an attempt: up to this many seconds after the pull", "40"], ["death", "The ten seconds before this death, from 1. Instead of everything else", "1"], ["player", "What this player did and received, from 1", "1"], ["kind", "damage, taken, healing, miss, interrupt, buff, dispel, armor, or death", "damage"], ["ability", "Only this ability, by its name", "Shred"]];
export const ADDRESSES: Address[] = [
  { path: "/api/v1/runs", page: "/", about: "Public runs, the newest first", lists: ["runs"] },
  { path: "/api/v1/now", page: "/", about: "The run that the front page is playing, as far as it is known", lists: ["players", "attempts", "attempt_players", "deaths", "health", "boss_health"] },
  { path: "/api/v1/runs/{run}", page: "/run/{run}", about: "One run with everything that's counted. While it's live, ask again every few seconds", lists: ["players", "attempts", "attempt_players", "abilities", "hits_taken", "targets", "interrupts", "moments", "moment_players", "armor_broken", "buffs", "buffs_given", "dispels", "deaths", "loot", "health", "boss_health"] },
  { path: "/api/v1/runs/{run}/totals", page: "/run/{run}?sum=won", about: "Several attempts of a run added up", lists: ["players", "abilities", "hits_taken", "targets", "interrupts", "moments", "moment_players", "armor_broken", "buffs", "buffs_given", "dispels"], params: [["sum", "all, won, or failed", "won"], ["boss", "Only this boss, by its place in the run, from 1", "1"], ["deaths", "End each failed attempt at this death, from 1. What comes later is mostly a group that gave up"]] },
  { path: "/api/v1/runs/{run}/graphs/{attempt}", page: "/run/{run}?attempt=1", about: "One attempt over time, in steps of one second or a few", lists: ["steps", "ability_steps", "buff_steps", "moments", "armor_steps", "boss_health", "deaths"] },
  { path: "/api/v1/runs/{run}/events", page: "/run/{run}/events", about: "Everything that happened, 200 events at a time. `next` is the address of the next part", lists: ["events"], params: WHO },
  { path: "/api/v1/runs/{run}/events/all", page: "/run/{run}/events", about: "Every event of a run in one file: CSV, or one JSON object in each line with format=json. At most five a minute", lists: ["events"] },
  { path: "/api/v1/runs/{run}/beside", page: "/run/{run}/beside", about: "Two attempts of a run side by side, or two players. Without parameters, FCON picks two", lists: ["numbers", "both_abilities"], params: [["attempt", "The first side: this attempt, from 1", "1"], ["player", "The first side: only this player, from 1", "1"], ["with_attempt", "The second side's attempt"], ["with_player", "The second side's player"]] },
  { path: "/api/v1/runs/{run}/compare", page: "/run/{run}/compare", about: "Two runs of the same kind side by side", lists: ["runs", "numbers"], params: [["with", "The other run. Without it, the newest public one that fits"]] },
  { path: "/api/v1/players/{player}", page: "/player/{player}", about: "One player's runs, bests, and records", lists: ["runs", "bosses", "standings", "records", "killers"] },
  { path: "/api/v1/guilds/{guild}", page: "/guild/{guild}", about: "A guild's runs: those where more than half the group was from there", lists: ["runs", "bosses", "roster", "attendance", "records", "killers"] },
  { path: "/api/v1/rankings", page: "/rankings", about: "Every place that has rankings", lists: ["rankings"] },
  { path: "/api/v1/rankings/board", page: "/rankings/board", about: "The best groups and players of one place. Follow the addresses in the list above", lists: ["groups", "best_players", "class_numbers"], params: [["realm", "Game server"], ["place", "Place"], ["difficulty", "Difficulty"], ["players", "Group size"], ["version", "Version of the game server"], ["boss", "Players: for this boss"], ["class", "Players: only this class", "Medic"]] },
  { path: "/api/v1/release-notes", page: "/release-notes", about: "What's new in FCON", lists: ["notes"] },
];
export const FORMATS: Param[] = [["format", "json (without it), csv for one list as a table, or text for all of it to read or paste", "csv"], ["list", "With format=csv: which list. Without it, the first one", "players"]];
export const RULES_OF_DATA = [
  "No key is needed, and it can only be read. Other websites may read it from a browser.",
  "An address is the only lock. Whoever has the address of a run, a player, or a guild can open it, so don't publish one that isn't yours.",
  "Each answer starts with a summary in words and a few facts. Everything after that is a list, and each list is a table: one row, one thing.",
  "Players, attempts, and deaths are counted from 1, in the links as well as in the data, and names stand beside the numbers.",
  "Times are in seconds, shares in percent. A field that's left out is unknown or doesn't apply. It isn't zero.",
  "400 requests a minute are fine, 60 for events and graphs. An answer with status 429 means: wait a minute.",
];
/** The lists of an address that a page shows, for its download links. */
export const addressOf = (api: string): Address | undefined => { const p = api.split("?")[0]; return ADDRESSES.find((a) => new RegExp("^" + a.path.replace(/\{\w+\}/g, "[^/]+") + "$").test(p)); };

const link = (base: URL, p: string) => new URL(p, base).href.replace(/%7B/g, "{").replace(/%7D/g, "}");
const sample = (a: Address): string => { const q = (a.params ?? []).filter((p) => p[2]).slice(0, 2).map((p) => `${p[0]}=${p[2]}`).join("&"); return a.path + (q && "?" + q); };
export function guideData(base: URL) {
  return { summary: "How to read FCON's data.", fcon: version, rules: RULES_OF_DATA, formats: Object.fromEntries(FORMATS.map((p) => [p[0], p[1]])), addresses: ADDRESSES.map((a) => ({ address: link(base, a.path), ...(a.page ? { page: link(base, a.page) } : {}), about: a.about, ...(a.params ? { parameters: Object.fromEntries(a.params.map((p) => [p[0], p[1]])) } : {}), example: link(base, sample(a)), lists: a.lists })),
    lists: Object.fromEntries(Object.entries(LISTS).map(([k, [about, fields]]) => [k, { about, fields }])), fields: Object.fromEntries(Object.entries(FIELDS).map(([k, [type, about]]) => [k, `${about} (${type})`])), openapi: link(base, "/openapi.json"), text: link(base, "/llms.txt"), source: SOURCE };
}
export function guideText(base: URL): string {
  return `# FCON: combat analysis for WildStar

> Dungeon, expedition, and world boss fights from WildStar servers: each attempt, each death, and who did what. Every page has the same as data.

Start from the address of a page: put \`/api/v1\` in front of its path and write \`runs\`, \`players\`, or \`guilds\` for \`run\`, \`player\`, or \`guild\`. ${link(base, "/run/{run}")} is ${link(base, "/api/v1/runs/{run}")} as data.

## Good to know

${RULES_OF_DATA.map((r) => `- ${r}`).join("\n")}
- Who did the most? Take \`${link(base, "/api/v1/runs/{run}")}\` and read \`players\`: damage, healing, and damage taken for each, with the amount per second of fighting. \`attempt_players\` has the same for each attempt.

## Every address

${ADDRESSES.map((a) => `- [${a.path}](${link(base, sample(a))}): ${a.about}. Lists: ${a.lists.join(", ")}.${a.params ? ` Parameters: ${a.params.map((p) => `\`${p[0]}\` (${p[1]})`).join("; ")}.` : ""}`).join("\n")}

Each of them also takes ${FORMATS.map((p) => `\`${p[0]}\` (${p[1]})`).join(" and ")}.

## The lists

${Object.entries(LISTS).map(([k, [about, fields]]) => `- \`${k}\`: ${about}. Fields: ${fields.join(", ")}.`).join("\n")}

## The fields

${Object.entries(FIELDS).map(([k, [type, about]]) => `- \`${k}\` (${type}): ${about}.`).join("\n")}

## More

- [OpenAPI description](${link(base, "/openapi.json")})
- [How a game server sends its runs](${link(base, "/protocol/README.md")})
- [Source](${SOURCE})
`;
}
const SCHEMA: Record<Type, object> = { number: { type: "number" }, text: { type: "string" }, "yes or no": { type: "boolean" }, list: { type: "array" }, time: { type: "string", format: "date-time" } };
export function openApi(base: URL) {
  const param = ([name, description, example]: Param, where = "query") => ({ name, in: where, required: where === "path", description, schema: { type: "string" }, ...(example ? { example } : {}) });
  return { openapi: "3.1.0", info: { title: "FCON", version, summary: "Combat analysis for WildStar servers", description: RULES_OF_DATA.join("\n\n"), license: { name: "BSD-3-Clause", identifier: "BSD-3-Clause" } }, servers: [{ url: base.origin }],
    paths: Object.fromEntries(ADDRESSES.map((a) => [a.path, { get: { summary: a.about, operationId: a.path.slice(8).replace(/\{\w+\}/g, "one").replace(/\W+/g, "_"), parameters: [...[...a.path.matchAll(/\{(\w+)\}/g)].map((m) => param([m[1], m[1] === "attempt" ? "Which attempt, from 1" : `The id in the address of the ${m[1]}'s page`], "path")), ...(a.params ?? []).map((p) => param(p)), ...FORMATS.map((p) => param(p))],
      responses: { 200: { description: a.about, content: { "application/json": { schema: { type: "object", properties: { guide: { type: "string" }, summary: { type: "string" }, ...Object.fromEntries(a.lists.map((l) => [l, { type: "array", description: LISTS[l][0], items: { $ref: `#/components/schemas/${l}` } }])) } } }, "text/csv": {}, "text/plain": {} } }, 404: { description: "There's nothing at this address." }, 429: { description: "Too many requests. Try again in a minute." } } } }])),
    components: { schemas: Object.fromEntries(Object.entries(LISTS).map(([k, [description, fields]]) => [k, { type: "object", description, properties: Object.fromEntries(fields.map((f) => [f, { ...SCHEMA[FIELDS[f][0]], description: FIELDS[f][1] }])) }])) } };
}
