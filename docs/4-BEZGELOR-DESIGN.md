# FCON in Bezgelor: exact design

**Status: December 30, 2026. Nothing is built. The performance work reads this first.**
Read against Bezgelor `main` at `3211739aee`. The protocol is in [`fcon/protocol`](../../fcon/protocol/README.md), the reasons are in [`2-SPEC.md`](2-SPEC.md).

## In short

- **The zone only takes notes.** Where health really changes, it adds one small tuple to a list in its own process. Once a tick it
  sends the list to another process and forgets it. It never waits, never asks, and never learns whether FCON is there.
- **Everything else happens outside the zone:** names, opt-outs, JSON, packing, the database, and the network.
- **Dungeons, expeditions, and world bosses** (Jason, December 30: "They're in, please. We can always tune and adjust.").
- **Off means off.** Without a key in the settings no process starts. In the open world a zone takes notes only about a fight with a
  world boss. World bosses have a switch of their own, so they can be turned off without touching the rest.

```
zone process ──one bundle a tick──▶ Writer ──one packed batch a second──▶ outbox database ──▶ Sender ──HTTPS──▶ FCON
 (notes only)   bounded, may drop   (one process)   for each run            (its own)        (one per run)
```

## 1. What the zone does

New module `BezgelorWorld.Runs.Notes`. It uses the process dictionary, as `Zone.SlowMessages` does, so no function has to pass a new
state around.

**Start.** `load_spawns` asks once whether FCON is on, and sets a flag:

- `:all` for an instance of the kind `:dungeon` or `:expedition`,
- `{:bosses, creature ids}` for an open world with world bosses (`Instances.world_bosses/0`),
- nothing anywhere else.

Every hook below begins by reading that flag and returns at once when it's missing.

**World bosses.** For each boss in a fight, the zone keeps the set of players in it. A player joins with the first hit on or from the boss or
a creature it brought (`summon`, `add_of`), or by healing somebody who's already in it, so a healer who never hits anything counts too.
Whoever does none of that for a minute is out. A note is taken when one side is the boss or its creature, or when both are players in the same
fight. So whatever else happens in the same world doesn't count, and two bosses in one world at the same time make two runs. While nobody fights the boss, a hit costs one
flag and one look at the creature's id.

**Notes.** Each one is a flat tuple of numbers and atoms: the time, the kind, unit ids, and amounts. No maps, names, or binaries.

| Note | Where it's taken | Why there |
|---|---|---|
| Hit on a creature | `hurt_other_creature`, next to `EventHooks.creature_damaged` | Only here is it known whether the hit counted. An evading creature refuses it later than the roll |
| Hit on a player, and falls | `apply_player_damage`, next to `EventHooks.player_damaged` | After duels, god mode, vehicles, and held deaths |
| Heal | where the zone handles `:dealt_heal`; lifesteal, Transference, and heals of the shield alone where they're applied, because they have no `:dealt_heal` | The target still has to be alive |
| Miss | the `:avoided` action | It exists already |
| Interrupt | `interrupt_creature_cast` and `interrupt_player_cast`, when `by` is known and a cast stopped | |
| Death, alive again | next to `EventHooks.died` and `EventHooks.resurrected` | |
| Player in, player out | where the zone adds and removes `player_info` | Guid, character id, class, level |
| Unit | first time a guid appears in a note | Creature id, once for each guid |
| Health | once a second, players and bosses in a fight, only those that changed | 1 note for all of them |

**The hit's detail.** The roll knows the spell, shield, absorb, overkill, and critical. The zone knows what was really lost. The
`source` map already goes from one to the other (`hit_actions` puts `damage_type` and `periodic` in it). While the flag is set, that
same merge adds one key with a small tuple. `damage_creature_in_zone`, `hurt_creature`, and `hurt_other_creature` get `source` as an
optional last argument. Before `source` is kept anywhere (`pending_source`, procs), the key is taken out.
`:dealt_heal` carries its detail the same way.

**No new action kinds and no new messages inside the zone.** The action loops stay as they are.

**Once a tick**, at the end of `run_creature_tick`: if there are notes, one bounded send, then an empty list. Also when the last
player leaves, and in `terminate`.

```elixir
# Same rule as Bezgelor.Events.Buffer: count, send, or drop. Never call.
if :counters.get(ref, @waiting) < max_waiting,
  do: (:counters.add(ref, @waiting, n); send(writer, {:notes, key, seq, notes})),
  else: :counters.add(ref, @dropped, n)
```

`seq` goes up also for a dropped bundle. That's how the writer knows a gap is there, and where.

**Two brakes in the zone:**

- At most 2,000 notes in one tick. After that it only counts, so a broken script can't make the list grow without end.
- **A zone that's late stops taking notes first.** When a tick starts later than a limit (the zone already measures this), it takes none until it's on time
  again, and the run gets a `gap`. A crowded fight then loses detail on the page instead of time in the game. The limit
  stays open until it's measured.

### What it costs in the zone

Measured alone on a development laptop, with a stand-in for the real code. It isn't a crowd test:

| | Time |
|---|---|
| Off, for each hit | 14 ns |
| A tick with 20 notes | 2.3 µs |
| A tick with 100 notes | 9 µs |
| A tick with 400 notes | 37 to 39 µs, of a 250 ms tick |

Not in there: the once-a-second look at health, and more garbage from the short-lived list.

## 2. What the writer does

New app `bezgelor_runs`, built like `bezgelor_events`: one `Writer` process, counters, statistics, and a clean stop.

1. **Opens a run at the first hit between a player and a creature**, not at the door. Walking in and out makes no run.
2. **Looks people up** once for each player: name, guild, role, opt-out. It uses the main database with a normal, short read. If that
   read fails, the player is sent without a name.
3. **Works out boss fights** from notes: a fight starts when a boss first trades hits with a player. The
   instance's own data says who its bosses are (`Place.bosses/1`, which loot uses too). It's `won` when all its bosses are dead,
   `wiped` when no player is left standing, and `reset` when the bosses are out of combat. It doesn't use `encounter_engaged`:
   not every boss has it, and some creatures can go in and out of combat many times a minute. A fight shorter
   than 3 seconds without a death is thrown away.
4. **Packs one batch a second for each run**, in the protocol's own form, with gzip. It writes them with one insert for all runs.
5. **Ends a run** when nobody has been inside for 5 minutes, when the instance goes, or after 12 hours. A world boss's run ends one minute after the boss
   dies, or 5 minutes after the last hit on it. Several tries in that time are one run. It watches the zone's
   process: if that crashes, the run gets a `gap` and an `end`.

After a restart of Bezgelor, runs that were still open in the outbox get their `end`.

**Never more than:** the waiting notes (`max_waiting`), and 1 MB for each batch. When the database is slow, the writer falls behind,
the counter fills up, and the zones start dropping. Memory stays bounded, and no zone notices.

## 3. The outbox: a database of its own

`BezgelorRuns.Repo`, database `bezgelor_runs`, pool of 2. It holds nothing worth a backup: letters on their way, no more.

| Table | Fields |
|---|---|
| `runs` | `id` (the run's UUID), `state`, `next` (first batch FCON hasn't confirmed), `written`, `bytes`, `started_at`, `ended_at` |
| `letters` | `run_id`, `number`, `events`, `body` (the packed batch), `tried`. Key: `run_id`, `number` |

**This differs from the suggestion of one row a tick in time slices.** One row here is one second of one run, already packed. Ten runs at once
are ten rows a second. That's so few that confirmed rows can simply be deleted, one statement for each run every minute. Slices are
worth it only if a measurement says so.

It also makes the numbers simple: the row's number **is** the batch number in the protocol, and the stored bytes are exactly the ones sent
again after a failure. Nothing can be counted twice.

**Limits:** one for each run and one for the whole outbox, in bytes. A run over its limit is given up, the oldest run first. Both numbers stay
open until they're measured.

## 4. The sender

One small process for each run that has letters, at most 8 at once. It sends the lowest number, waits for the answer, and
goes on. Retries, giving up, and `Retry-After` follow the protocol's table. It uses `Req`, with a pool of its own.

With a `401` it stops everything and logs one clear line. After a day without an answer it gives up on the waiting runs.

## 5. Players: names, addresses, and saying no

In the **main** database, because these have to survive and belong in its backup:

| Table | Fields |
|---|---|
| `fcon_people` | `account_id`, `who` (random UUID), `opted_out_at`, `page`, `api` |
| `fcon_guilds` | `guild_id`, `who`, `page`, `api` |
| `fcon_runs` | `id`, `world_id`, `difficulty`, `started_at`, `leader_account_id`, `account_ids`, `page`, `public` |

- **Saying no** (portal, Settings): from that moment the writer sends the player with class and role only. Batches of theirs that wait and
  were never tried are repacked without `who`, `name`, and `guild`. Then `DELETE players/{who}` clears the older runs. It's retried until FCON says yes.
- **Account closed or a player asks for deletion:** the same steps.
- **Portal, "My runs":** the player's page, their guild's page, and their last runs with links. The leader of the group can make a run public. Anyone
  in the group can take that back.
- **Before the first run is sent:** a section in the privacy policy, a news item, and one line in game at the first dungeon
  after the change. A setting `FCON_START` holds back sending until a date we've announced.

### World bosses are different here

- **The place** is the boss's name, with the world's id. The protocol's `run` event gets an optional `kind` (`world_boss`), so the page can say "with 23 players"
  instead of "group of 23".
- **More than 40 players** can take part. The protocol's limit goes from 40 to 200, and FCON's pages get a look at 60 and 200 players before that.
- **Who can open it:** everyone who took part finds the run in the portal, as with a dungeon.
- **There's no group leader,** so for now nobody can make such a run public. `leader_account_id` stays empty.
- **A guild's page** shows it by the same rule: more than half of the players are from that guild.

## 6. Settings

| Variable | Meaning |
|---|---|
| `FCON_URL`, `FCON_KEY` | Both unset: nothing starts. One without the other stops the server at start, as with Discord |
| `FCON_START` | Don't take notes before this time |
| `FCON_WORLD_BOSSES` | `false` leaves world bosses out. On when it isn't set |
| `FCON_DATABASE_URL` | The outbox |

An administrator can switch note-taking off while the server runs, for everything or for world bosses alone. Running zones stop at their next tick.

**Shown on `/admin/metrics` and in alerts:** waiting, dropped, letters in the outbox, oldest letter, and answers other than `200`.

## 7. Tests, in this order

1. **Notes:** each kind once, with real spells against real creatures. An evading boss gives no hit. A fully absorbed hit gives `n` 0 with `absorbed`.
   A pet's hit belongs to its owner.
2. **Numbers agree:** the sum of the hits in a run equals the health the units really lost.
3. **Off is off:** the same fight with and without FCON sends the same packets to the players.
4. **Writer:** gaps, crashes, restarts, a slow database, and a run nobody finishes. Every batch passes `schema.json`.
5. **Sender:** against a real FCON on the same machine, with FCON stopped and started mid-run.
6. **World boss:** the simulator's raid group against a world boss, with other players fighting something else close by. Their hits don't show up in the run. A healer
   who never hits the boss does. Two bosses at once make two runs.
7. **Cost:** the encounter simulator, then a crowd on a test machine, in instances and at a world boss, once off, once on, once with FCON unreachable, and once with the
   outbox stopped. Compared: tick time, message queues, memory, and character saves.

**It doesn't ship if** the zone's tick gets measurably slower with it on, or anything at all changes with it off.

## 8. Not in this version

Raids, adventures, player against player, the open world apart from its bosses, positions, buffs and debuffs, and casts that hit nothing.

## Questions for the performance work

1. Is the end of `run_creature_tick` the right place for the one send, or is there a better one?
2. Is one `Writer` for the whole server enough, or do you want one for each run?
3. One packed row a second for each run instead of time slices: any objection?
4. Is the once-a-second look at health all right on the idle tick, or should it go on another one?
5. World bosses are in. Is a tick's lateness the right sign for the zone to stop taking notes, and from how many milliseconds?
