import { aura, Bands, type Aura } from "./bands.ts";
import { Tape, type Curves } from "./curves.ts";
import { cast } from "./fight.ts";
import { ENDLESS, Openings, SOON, type Stopped } from "./openings.ts";
import { GROUND, UNKNOWN, type Attempt, type Blow, type Death, type Detail, type Dispel, type Drop, type Player, type Role, type Run, type Stop, type Toward, type Use, type Words } from "./types.ts";

/** One line of the stream (protocol/README.md). Its own fields were checked against protocol/schema.json before it gets here. */
export interface Event { t: number; e: string; [field: string]: any }
export class BadStream extends Error { line?: number }

const CLASS: Record<string, string> = { warrior: "Warrior", engineer: "Engineer", esper: "Esper", medic: "Medic", stalker: "Stalker", spellslinger: "Spellslinger" };
const ROLE: Record<string, Role> = { tank: "Tank", healer: "Healer", damage: "Damage" };
/** The last hit within ten seconds before a death counts as its cause, when the server doesn't say. */
const CAUSE_BEFORE = 10;
/** A fight shorter than this in which nobody died and nothing was decided is left out, in seconds. */
const BRIEF = 3;
/** A dungeon group is small, but a world boss draws a crowd. */
export const MOST_PLAYERS = 200;
/** Whoever does something is active for this many seconds from then on. About one global cooldown and a short cast. Ticks of an effect over time don't count. */
const BUSY = 3;
const LIMITS = { events: 3_000_000, players: MOST_PLAYERS, named: 10_000, attempts: 500, deaths: 8000, drops: 4000, awards: 8000, auras: 50_000 };

interface Fight { a: Attempt; units: Set<string>; did: Map<string, Use>; took: Map<string, Blow>; stops: Map<string, Stop>; to: Map<string, Toward>; tape: Tape; bands: Bands; openings: Openings; dispels: Map<string, Dispel>; /** When each player last did something, and the active seconds before that. */ busy: Map<number, { last: number; before: number }> }
interface Person { id: string; who?: string; guild?: string; hp?: number; gone?: boolean; last?: { t: number; by: string; what: string } }

/** Turns a stream into a run, a few events at a time. `run()` can be asked for at any moment. */
export class RunBuilder {
  over = false;
  /** Whether the group made it public. Undefined until the stream says something. */
  isPublic: boolean | undefined;
  private r: Run | undefined;
  private people: Person[] = [];
  private slot = new Map<string, number>();
  private guilds = new Map<string, { who: string; name: string }>();
  private units = new Map<string, { name: string; boss: boolean }>();
  private abilities = new Map<number, string>();
  private fights = new Map<number, Fight>();
  /** What the finished fights looked like over time. */
  private past = new Map<Attempt, Curves>();
  // Rolls can finish after the fight, even during the next pull.
  private attempts = new Map<number, Attempt>();
  private drops = new Map<string, { stack: Drop; left: number }>();
  private awards = 0;
  /** What everybody has on them right now, by who has it, then by who it's from and the ability. It goes on between the fights. */
  private auras = new Map<string, Map<string, Aura>>();
  private up = 0;
  /** Each boss's interrupt armor right now, and who stopped it last. */
  private armor = new Map<string, number>();
  private stopped = new Map<string, Stopped>();
  private last = 0;
  private count = 0;
  private readonly from: { realm: string; project: string };
  /** Takes only these two: what's in a run ends up on its page. */
  constructor({ realm, project }: { realm: string; project: string }) { this.from = { realm, project }; }

  push(e: Event): void {
    const bad = (why: string): never => { throw new BadStream(why); };
    if (this.over) bad("Something follows the end of the run.");
    if (++this.count > LIMITS.events) bad("The run is too long.");
    if (e.t < this.last) bad("The clock runs backward.");
    if (!this.r !== (e.e === "run")) bad(this.r ? "A run starts only once." : "A run starts with a run event.");
    this.last = e.t;
    const t = e.t / 1000;
    if (!this.r) {
      this.r = { ...this.from, ...(e.replay === true ? { replay: true as const } : {}), version: e.version, difficulty: e.difficulty, ...(e.kind === "world_boss" ? { crowd: true } : {}), place: e.place.name, startedAt: Date.parse(e.started), length: 0, finished: false, sends: e.sends, players: [], attempts: [], deaths: [], health: [] };
      if (Number.isNaN(this.r.startedAt)) bad("The start isn't a real time.");
      return;
    }
    const r = this.r;
    r.length = t;
    const player = (id: string): number => this.slot.get(id) ?? bad(`There's no player ${id}.`);
    const known = (id: string | undefined) => { if (id !== undefined && !this.slot.has(id) && !this.units.has(id)) bad(`There's no player or unit ${id}.`); };
    const what = (id: number | undefined) => (id === undefined ? UNKNOWN : this.abilities.get(id) ?? bad(`There's no ability ${id}.`));
    const by = (id: string | undefined) => (id === undefined ? UNKNOWN : this.slot.has(id) ? "Another player" : this.units.get(id)!.name);
    const add = (l: number[], i: number, n: number) => { l[i] = (l[i] ?? 0) + n; };
    if (e.e === "hit" || e.e === "heal" || e.e === "miss" || e.e === "interrupt") {
      const p = this.slot.get(e.from), f = p === undefined || e.periodic || e.fall ? undefined : this.fight(e.from, e.to);
      if (f) { const b = f.busy.get(p!) ?? { last: t, before: 0 }; b.before += Math.min(BUSY, t - b.last); b.last = t; f.busy.set(p!, b); }
    }
    switch (e.e) {
      case "guild": if (this.guilds.size > LIMITS.players) bad("Too many guilds."); this.guilds.set(e.id, { who: e.who, name: e.name }); break;
      case "player": {
        if (e.guild !== undefined && !this.guilds.has(e.guild)) bad(`There's no guild ${e.guild}.`);
        let i = this.slot.get(e.id);
        if (i === undefined) {
          if (this.units.has(e.id)) bad(`${e.id} is already a unit.`);
          if (this.people.length >= LIMITS.players) bad("Too many players.");
          i = this.people.length; this.slot.set(e.id, i); this.people.push({ id: e.id });
        }
        const person = this.people[i], guild = this.guilds.get(e.guild);
        person.gone = false;
        // A first lookup can arrive late. Rejoining or changing roles keeps the original identity.
        const known = person.who !== undefined;
        if (!known) { person.who = e.who; person.guild = guild?.who; }
        const name = known ? r.players[i].name : e.name, company = known ? r.players[i].guild : guild?.name;
        r.players[i] = { cls: CLASS[e.class], ...(e.role ? { role: ROLE[e.role] } : {}), ...(name ? { name } : {}), ...(company ? { guild: company } : {}) };
        break;
      }
      case "leave": this.people[player(e.id)].gone = true; this.clear(e.id, t); break;
      case "unit": if (this.slot.has(e.id)) bad(`${e.id} is already a player.`); if (this.units.size > LIMITS.named) bad("Too many units."); this.units.set(e.id, { name: e.name, boss: !!e.boss }); break;
      case "ability": if (this.abilities.size > LIMITS.named) bad("Too many abilities."); this.abilities.set(e.id, e.name); break;
      case "pull": {
        for (const u of e.units) if (!this.units.has(u)) bad(`There's no unit ${u}.`);
        if (this.attempts.has(e.fight)) bad("This fight number is already in use.");
        if (this.attempts.size >= LIMITS.attempts) bad("Too many attempts.");
        const a: Attempt = { boss: e.name, no: r.attempts.filter((x) => x.boss === e.name).length + 1, start: t, length: 0, won: false, going: true, left: null, boss_health: [], damage: [], healing: [], taken: [] };
        r.attempts.push(a);
        this.attempts.set(e.fight, a);
        this.fights.set(e.fight, { a, units: new Set(e.units), did: new Map(), took: new Map(), stops: new Map(), to: new Map(), tape: new Tape(), bands: new Bands(), openings: new Openings(), dispels: new Map(), busy: new Map() });
        // Whatever somebody has before the pull is there from its first moment.
        for (const [id, mine] of this.auras) if (this.slot.has(id) || e.units.includes(id)) for (const x of mine.values()) { this.fights.get(e.fight)!.bands.on(x, 0); if (x.moment) this.fights.get(e.fight)!.openings.open(id, this.units.get(id)!.name, 0); }
        for (const u of e.units) { const n = this.armor.get(u); if (n !== undefined) this.fights.get(e.fight)!.openings.armor(u, this.units.get(u)!.name, 0, n); }
        break;
      }
      case "over": {
        const f = this.fights.get(e.fight) ?? bad("This fight isn't going on.");
        this.close(f, t, { won: e.result === "won", left: e.result === "won" ? 0 : Math.ceil(e.left), ...(e.result === "reset" ? { reset: true } : {}) });
        this.fights.delete(e.fight);
        // Somebody pulled by accident and it was over at once. That's no attempt.
        if (e.result === "reset" && f.a.length < BRIEF && !f.a.loot) this.drop(f.a);
        break;
      }
      case "loot": {
        const a = this.attempts.get(e.fight) ?? bad("Unknown fight for boss loot.");
        const boss = this.units.get(e.boss) ?? bad("Unknown boss for loot.");
        if (!boss.boss || !r.attempts.includes(a)) bad("Invalid boss or attempt for loot.");
        if (this.drops.has(e.drop)) bad("This drop was already recorded.");
        if (this.drops.size >= LIMITS.drops) bad("Too many drops.");
        const stack: Drop = { t, boss: boss.name, item: e.item, ...(e.name ? { name: e.name } : {}), count: e.count, awards: [] };
        if (e.to !== undefined) stack.awards.push({ t, player: player(e.to), count: e.count });
        (a.loot ??= []).push(stack);
        this.drops.set(e.drop, { stack, left: e.to === undefined ? e.count : 0 });
        break;
      }
      case "award": {
        const d = this.drops.get(e.drop) ?? bad("Unknown drop for award.");
        if (e.count > d.left) bad("Award exceeds the remaining stack.");
        if (++this.awards > LIMITS.awards) bad("Too many awards.");
        d.stack.awards.push({ t, player: player(e.to), count: e.count });
        d.left -= e.count;
        break;
      }
      case "hit": {
        known(e.from); known(e.to);
        const a = this.slot.get(e.from), b = this.slot.get(e.to), f = this.fight(e.from, e.to), name = e.fall ? "A fall" : what(e.ability);
        if (b !== undefined) {
          const source = e.fall ? GROUND : by(e.from);
          if (e.n > 0) this.people[b].last = { t, by: source, what: name };
          if (f) { add(f.a.taken, b, e.n); const w = this.took(f, b, source, name); f.tape.add("taken", b, name, source, t - f.a.start, e.n); tally(w, e); w.stopped += (e.shield ?? 0) + (e.absorbed ?? 0); }
        } else if (a !== undefined && f) { add(f.a.damage, a, e.n); f.tape.add("damage", a, name, undefined, t - f.a.start, e.n); const u = this.did(f, a, name, false); tally(u, e); u.over += e.over ?? 0; this.toward(f, a, e); f.openings.hit(e.to, a, e.n); }
        break;
      }
      case "heal": {
        known(e.from); known(e.to);
        // Healing counts for the player who did it, when it reached a player.
        const a = this.slot.get(e.from), f = this.fight(e.from, e.to), name = what(e.ability);
        if (a !== undefined && this.slot.has(e.to) && f) { add(f.a.healing, a, e.n); f.tape.add("healing", a, name, undefined, t - f.a.start, e.n); const u = this.did(f, a, name, true); tally(u, e); u.over += e.over ?? 0; if (!r.crowd) this.toward(f, a, e); }
        break;
      }
      case "miss": {
        known(e.from); known(e.to);
        const a = this.slot.get(e.from), b = this.slot.get(e.to), f = this.fight(e.from, e.to), name = what(e.ability);
        if (b !== undefined && f) this.took(f, b, by(e.from), name).missed++;
        else if (a !== undefined && f) this.did(f, a, name, false).missed!++;
        break;
      }
      case "interrupt": {
        known(e.from); known(e.to);
        const ability = what(e.ability), player = this.slot.get(e.from), f = this.fight(e.from, e.to);
        if (player === undefined || !f) break;
        const of = by(e.to), k = `${player}|${of}|${ability}`, s = f.stops.get(k);
        if (s) s.n++; else f.stops.set(k, { player, ability, of, n: 1 });
        if (this.units.get(e.to)?.boss) { this.stopped.set(e.to, { t, player, cast: ability }); for (const g of this.seeing(e.to)) g.openings.stopped(e.to, { t: t - g.a.start, player, cast: ability }); }
        break;
      }
      case "buff": {
        known(e.from); known(e.to);
        const ability = what(e.ability), slot = this.slot.get(e.to), unit = this.units.get(e.to), k = `${e.from ?? ""}|${e.ability}`;
        if (slot === undefined && !unit!.boss) break;
        let mine = this.auras.get(e.to);
        if (!mine) this.auras.set(e.to, (mine = new Map()));
        const had = mine.get(k);
        if (had) { had.stacks = e.stacks ?? 1; for (const f of this.seeing(e.to)) f.bands.more(had); break; }
        // Nobody should lose a whole run over this. It only says that something is missing.
        if (this.up >= LIMITS.auras) { r.missing = true; break; }
        this.up++;
        const x = aura(ability, !!e.harmful, e.stacks ?? 1, { player: slot, to: unit?.name, giver: this.slot.get(e.from), crowd: r.crowd });
        mine.set(k, x);
        for (const f of this.seeing(e.to)) f.bands.on(x, t - f.a.start);
        if (e.moment && unit) {
          x.moment = true;
          const last = this.stopped.get(e.to), by = last && t - last.t <= SOON ? last : undefined;
          for (const f of this.seeing(e.to)) if (!f.openings.open(e.to, unit.name, t - f.a.start, by)) r.missing = true;
        }
        break;
      }
      case "buff_end": {
        known(e.from); known(e.to); known(e.by);
        const ability = what(e.ability), k = e.ability === undefined ? undefined : `${e.from ?? ""}|${e.ability}`, had = k === undefined ? undefined : this.auras.get(e.to)?.get(k), by = this.slot.get(e.by);
        if (k !== undefined && e.why === "dispelled" && by !== undefined) {
          const ally = this.slot.get(e.to), of = ally === undefined ? this.units.get(e.to)!.name : undefined, f = this.fight(e.to, e.by), d = `${by}|${ally ?? of}|${ability}`, x = f?.dispels.get(d);
          if (x) x.n++; else f?.dispels.set(d, { player: by, ability, ...(had?.harmful ? { harmful: true as const } : {}), ...(ally === undefined ? { to: of } : { ally }), n: 1 });
        }
        this.clear(e.to, t, k);
        break;
      }
      case "armor": {
        known(e.id); known(e.by);
        const unit = this.units.get(e.id);
        if (!unit?.boss) break;
        this.armor.set(e.id, e.n);
        for (const f of this.seeing(e.id)) if (!f.openings.armor(e.id, unit.name, t - f.a.start, e.n < 0 ? ENDLESS : e.n, this.slot.get(e.by))) r.missing = true;
        break;
      }
      case "health": {
        for (const [id, h] of Object.entries(e.of as Record<string, number>)) {
          known(id);
          const i = this.slot.get(id);
          if (i !== undefined) { this.people[i].hp = h; continue; }
          for (const f of this.fights.values()) if (f.units.has(id)) {
            // Several bosses in one fight: the one with the most left counts.
            const l = f.a.boss_health, now = f.units.size > 1 ? Math.max(h, ...[...f.units].filter((u) => u !== id).map((u) => (e.of[u] as number) ?? 0)) : h;
            f.a.left = Math.ceil(now);
            if (!l.length || t - l[l.length - 1].t >= 5) l.push({ t, h: Math.ceil(now) });
          }
        }
        this.sample(t);
        break;
      }
      case "death": {
        const i = player(e.id), p = this.people[i];
        known(e.by);
        if (r.deaths.length >= LIMITS.deaths) bad("Too many deaths.");
        const recent = p.last && t - p.last.t <= CAUSE_BEFORE ? p.last : undefined, open = [...this.fights.values()].at(-1);
        const said = e.fall ? { by: GROUND, what: "A fall" } : e.by !== undefined || e.ability !== undefined ? { by: by(e.by), what: what(e.ability) } : recent;
        r.deaths.push({ t, player: i, cause: said?.what ?? UNKNOWN, by: said?.by ?? UNKNOWN, attempt: open ? r.attempts.indexOf(open.a) : -1 });
        p.last = undefined;
        if (r.sends.includes("health")) { p.hp = 0; this.sample(t); }
        break;
      }
      case "alive": player(e.id); break;
      case "phase": if (!this.fights.has(e.fight)) bad("This fight isn't going on."); break;
      case "public": this.isPublic = e.on; break;
      case "gap": r.missing = true; break;
      case "end": if (this.fights.size) bad("The run ended inside a fight."); r.finished = e.finished; this.over = true; break;
      // "beat", and kinds that are newer than this code.
    }
  }

  /** The stream broke off. What was going on ends here. */
  cut(): void {
    if (!this.r || this.over) return;
    for (const f of this.fights.values()) this.close(f, this.last / 1000, { won: false, reset: true });
    this.fights.clear();
    this.r.missing = true; this.over = true;
  }

  /** The front page can choose a fight without copying every group's full history. */
  get fighting(): boolean { return this.fights.size > 0; }
  get size(): number { return this.people.length; }
  get replay(): boolean { return !!this.r?.replay; }

  /** The run so far. A copy, so it doesn't change while somebody is drawing it. */
  run(): Run {
    if (!this.r || !this.r.players.length) throw new BadStream("The run has no players yet.");
    const r = this.r, full = (l: number[]) => r.players.map((_, i) => l[i] ?? 0), open = new Map([...this.fights.values()].map((f) => [f.a, f]));
    return { ...r, ...(this.over ? {} : { live: true }), players: r.players.map((p) => ({ ...p })), deaths: [...r.deaths], health: [...r.health], attempts: r.attempts.map((a) => {
      const f = open.get(a);
      return { ...a, ...(a.loot ? { loot: a.loot.map((d) => ({ ...d, awards: [...d.awards] })) } : {}), damage: full(a.damage), healing: full(a.healing), taken: full(a.taken), boss_health: [...a.boss_health], ...(f ? { length: r.length - a.start, active: this.active(f, r.length), detail: this.detail(f, r.length - a.start) } : {}) };
    }) };
  }
  /** Who's who for the server that sent this. Never part of a page. */
  whos(): { slot: number; who?: string; guild?: string }[] { return this.people.map((p, slot) => ({ slot, who: p.who, guild: p.guild })); }
  /** What's needed to read a part of the recording without the rest. */
  words(): Words { return { slots: Object.fromEntries(this.slot), units: Object.fromEntries([...this.units].map(([id, u]) => [id, u.name])), abilities: Object.fromEntries(this.abilities) }; }
  /** One attempt over time, as far as it got. */
  curves(attempt: number): Curves | undefined {
    const a = this.r?.attempts[attempt], f = [...this.fights.values()].find((x) => x.a === a);
    return f ? this.draw(f, this.r!.length - f.a.start) : a && this.past.get(a);
  }
  private draw(f: Fight, length: number): Curves { const full = (l: number[]) => this.r!.players.map((_, i) => l[i] ?? 0); return { ...f.tape.curves(f.a.start, length, cast(this.r!, { damage: full(f.a.damage), healing: full(f.a.healing) }), this.buffs ? f.bands : undefined), ...(this.sends("moment") ? { open: f.openings.opens(length) } : {}), ...(this.sends("armor") ? { armor: f.openings.armors() } : {}) }; }
  private sends(kind: string): boolean { return this.r!.sends.includes(kind); }
  private get buffs(): boolean { return this.sends("buff"); }
  guildNames(): Map<string, string> { return new Map([...this.guilds.values()].map((g) => [g.who, g.name])); }
  private drop(a: Attempt): void {
    const r = this.r!, i = r.attempts.indexOf(a);
    if (r.deaths.some((d) => d.attempt === i)) return;
    r.attempts.splice(i, 1); this.past.delete(a);
    for (const d of r.deaths) if (d.attempt > i) d.attempt--;
    for (const x of r.attempts) if (x.boss === a.boss && x.no > a.no) x.no--;
  }
  private fight(...ids: (string | undefined)[]): Fight | undefined {
    let open: Fight | undefined;
    for (const f of this.fights.values()) { if (ids.some((i) => i !== undefined && f.units.has(i))) return f; open = f; }
    return open;
  }
  /** The open fights this player or boss is in. */
  private seeing(id: string): Fight[] { return [...this.fights.values()].filter((f) => this.slot.has(id) || f.units.has(id)); }
  /** Takes one buff off somebody, or all of them. */
  private clear(id: string, t: number, key?: string): void {
    const mine = this.auras.get(id), fights = mine && this.seeing(id);
    if (!mine) return;
    for (const k of key === undefined ? [...mine.keys()] : [key]) {
      const x = mine.get(k);
      if (!x) continue;
      mine.delete(k); this.up--;
      for (const f of fights!) f.bands.off(x, t - f.a.start);
      if (x.moment && ![...mine.values()].some((y) => y.moment)) for (const f of fights!) f.openings.shut(id, t - f.a.start);
    }
  }
  private sample(t: number): void {
    const here = this.people.filter((p) => !p.gone && p.hp !== undefined);
    if (!here.length) return;
    const h = here.reduce((n, p) => n + p.hp!, 0) / here.length, l = this.r!.health;
    if (l.length && l[l.length - 1].t === t) l[l.length - 1].h = h; else l.push({ t, h });
  }
  private close(f: Fight, t: number, how: Partial<Attempt>): void { delete f.a.going; Object.assign(f.a, how, { length: t - f.a.start, active: this.active(f, t), detail: this.detail(f, t - f.a.start) }); this.past.set(f.a, this.draw(f, t - f.a.start)); }
  private detail(f: Fight, length: number): Detail { return { ...detail(f), ...(this.buffs ? { ...f.bands.sums(length), dispels: [...f.dispels.values()].map((x) => ({ ...x })).sort((a, b) => b.n - a.n) } : {}), ...(this.sends("moment") ? { moments: f.openings.moments(length, this.r!.players.length) } : {}), ...(this.sends("armor") ? { broke: f.openings.broke() } : {}) }; }
  private active(f: Fight, t: number): number[] { return this.r!.players.map((_, i) => { const b = f.busy.get(i); return b ? Math.round((b.before + Math.min(BUSY, t - b.last)) * 10) / 10 : 0; }); }
  private did(f: Fight, player: number, ability: string, heal: boolean): Use {
    const k = `${player}|${heal}|${ability}`; let u = f.did.get(k);
    if (!u) f.did.set(k, (u = { player, ability, heal, n: 0, crits: 0, multis: 0, total: 0, most: 0, over: 0, missed: 0 }));
    return u;
  }
  private took(f: Fight, player: number, source: string, ability: string): Blow {
    const k = `${player}|${source}|${ability}`; let b = f.took.get(k);
    if (!b) f.took.set(k, (b = { player, by: source, ability, n: 0, crits: 0, multis: 0, total: 0, most: 0, stopped: 0, missed: 0 }));
    return b;
  }
  /** Who it reached. Enemies with the same name count as one. */
  private toward(f: Fight, player: number, e: Event): void {
    const heal = e.e === "heal", ally = heal ? this.slot.get(e.to) : undefined, unit = heal ? undefined : this.units.get(e.to)!, k = `${player}|${ally ?? unit!.name}|${heal}`; let x = f.to.get(k);
    if (!x) f.to.set(k, (x = { player, heal, ...(unit ? { to: unit.name } : { ally }), n: 0, total: 0, over: 0, stopped: 0 }));
    if (unit?.boss) x.boss = true;
    x.n++; x.total += e.n; x.over += e.over ?? 0; x.stopped += (e.shield ?? 0) + (e.absorbed ?? 0);
  }
}
const tally = (x: Use | Blow, e: Event) => { x.n++; x.total += e.n; x.most = Math.max(x.most, e.n); if (e.crit) x.crits++; if (e.multi) x.multis!++; };
/** Without the buffs. */
const detail = (f: Fight): Detail => ({ to: [...f.to.values()].map((x) => ({ ...x })).sort((a, b) => b.total - a.total), stops: [...f.stops.values()].map((x) => ({ ...x })).sort((a, b) => b.n - a.n), did: [...f.did.values()].map((x) => ({ ...x })).sort((a, b) => b.total - a.total), took: [...f.took.values()].map((x) => ({ ...x })).sort((a, b) => b.total - a.total) });
/** Without the ability lists, which only the tables need. */
export const bare = (r: Run): Run => ({ ...r, attempts: r.attempts.map(({ detail: _, ...a }) => a) });
