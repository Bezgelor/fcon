# FCON in Bezgelor: exact design

**This is how it was planned. What was built differs in names and in one point** (Jason, December 31): Bezgelor's part knows nothing about FCON.
It's a feed anyone can read, its settings are called `RUN_FEED_…`, its tables `run_feed_…`, and its own document is `docs/design/run-feed.md`
there. It doesn't ask FCON for addresses: a page's address is the id in the feed, and the portal links to it with `RUN_FEED_VIEWER`, for us
`https://fcon.bezgelor.com/{kind}/{id}`.

**Status: December 30, 2026. Being built. The performance work read sections 1 and 2 and agrees with them; its corrections are in here.
Sections 3 and 4 are new since then: clients now read, and Bezgelor sends nothing.**
Read against Bezgelor `main` at `3211739aee`. The protocol is in [`protocol`](../protocol/README.md), the reasons are in [`2-SPEC.md`](2-SPEC.md).

## In short

- **The zone only takes notes.** Where health really changes, it adds one small tuple to a list in its own process. Once a tick it
  sends the list to another process and forgets it. It never waits, never asks, and never learns whether FCON is there.
- **Everything else happens outside the zone:** names, JSON, the database, and whoever reads.
- **Dungeons, expeditions, and world bosses** (Jason, December 30: "They're in, please. We can always tune and adjust.").
- **Off means off.** Without a key in the settings no process starts. In the open world a zone takes notes only about a fight with a
  world boss. World bosses have a switch of their own, so they can be turned off without touching the rest.

```
zone process ──one bundle a tick──▶ Run ──one batch a second──▶ Outbox ──▶ its own database ──▶ feed ◀──HTTPS── FCON and other clients
 (notes only)   bounded, may drop   (one per run)                (one insert     (the last days)   (a few readers
                                                                  for all runs)                     at a time)
```

## 1. What the zone does

New module `Bezgelor.Runs.Notes`. It uses the process dictionary, as `Zone.SlowMessages` does, so no function has to pass a new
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
| A player's death, alive again | next to `EventHooks.died` and `EventHooks.resurrected` | |
| A creature's death, or a boss that gives up | `hurt_other_creature`, after the hit's note, when the result is `:killed` or `yielded: true` | `EventHooks.killed` runs before the hit's note, and not for every creature |
| Player in, player out | where the zone adds and removes `player_info` | Guid, character id, class, level |
| Unit | first time a guid appears in a note | Creature id, once for each guid |
| Health | once a second when `rem(n, 4) == 2`, away from the tick in which all idle creatures act. Only players and bosses already noted, and only those that changed | 1 note for all of them |

**The hit's detail.** The roll knows the spell, shield, absorb, overkill, and critical. The zone knows what was really lost. The
`source` map already goes from one to the other (`hit_actions` puts `damage_type` and `periodic` in it). While the flag is set, that
same merge adds one key with a small tuple. `damage_creature_in_zone`, `hurt_creature`, and `hurt_other_creature` get `source` as an
optional last argument. The key is taken out in the first line of `apply_player_damage` and of the creature path, so nothing after it sees it.
`source` can also be `nil` or `:vital_drain`. Then there's no detail.
`:dealt_heal` carries its detail the same way.

**No new action kinds and no new messages inside the zone.** The action loops stay as they are.

**Once a tick**, at the end of `run_creature_tick` and before `TickPhases.finish`, so its cost shows up in the slow-tick line: if there are notes, one bounded send,
then an empty list. An empty zone still has one tick a second, so the last notes leave without a special case. When a zone is stopped, its last tick's notes are
lost. It has no `terminate`, and trapping exits for this would change how it reacts to linked processes.

```elixir
# Same rule as Bezgelor.Events.Buffer: count, send, or drop. Never call. Process and counter are looked up together, once per send.
with {pid, ref} <- run_of(key),
  do:
    if(:counters.get(ref, @waiting) < max_waiting,
      do: (:counters.add(ref, @waiting, n); send(pid, {:notes, seq, notes})),
      else: :counters.add(ref, @dropped, n))
```

`seq` goes up also for a dropped bundle. That's how the run's process knows a gap is there, and where. The counter is made anew with its process. Otherwise the
notes in the mailbox of a process that was killed would count forever, and after a while everything would be dropped.

**Two brakes in the zone:**

- At most 2,000 notes in one tick. After that it only counts, so a broken script can't make the list grow without end.
- **An emergency brake.** When a tick starts 1,000 ms late or more, twice in a row, the zone stops noting hits, heals, and misses, and the run gets a `gap`. It
  starts again after 20 ticks in a row under 250 ms. Deaths, players in and out, units, and health go on, or a braked fight would have no result. It isn't there to save time: the
  notes don't make a crowded fight slow, and those are the fights people most want to see. `run_creature_tick` gets the lateness handed over from
  `handle_info({:creature_tick, n, due_us})`. It's `nil` in a zone's first 12 ticks.

### What it costs in the zone

Measured alone on a development laptop, with a stand-in for the real code. It isn't a crowd test:

| | Time |
|---|---|
| Off, for each hit | 14 ns |
| A tick with 20 notes | 2.3 µs |
| A tick with 100 notes | 9 µs |
| A tick with 400 notes | 37 to 39 µs, of a 250 ms tick |

Not in there: the once-a-second look at health, and more garbage from the short-lived list.

## 2. What the run's process does

New app `bezgelor_runs`, built like `bezgelor_events`: one `Run` process for each run, one `Outbox` process on each machine that does the inserts, statistics, and a clean stop.
One slow name lookup or one big batch then holds up only its own run, and a broken fight can't use up the others' room.

1. **Opens a run at the first hit between a player and a creature**, not at the door. Walking in and out makes no run.
2. **Looks people up** once for each player: name and guild. It uses the main database with a normal, short read. If that
   read fails, the player is sent without a name.
3. **Works out boss fights** from notes: a fight starts when a boss first trades hits with a player. The
   instance's own data says who its bosses are (`Place.bosses/1`, which loot uses too). It's `won` when all its bosses are dead,
   `wiped` when no player is left standing, and `reset` when the bosses are out of combat. It doesn't use `encounter_engaged`:
   not every boss has it, and some creatures can go in and out of combat many times a minute. A fight shorter
   than 3 seconds without a death is left out by FCON, so nothing has to be held back here.
4. **Hands over one batch a second,** in the protocol's own form. The outbox process writes them with one insert for all runs.
5. **Ends a run** when nobody has been inside for 5 minutes, when the instance goes, or after 12 hours. A world boss's run ends one minute after the boss
   dies, or 5 minutes after the last hit on it. Several tries in that time are one run. It watches the zone's
   process: if that crashes, the run gets a `gap` and an `end`.

If the run's process itself crashes, or Bezgelor restarts, that run just stops. Clients close it after 5 quiet minutes and show it as cut off. An `end`
made up later would claim to know more than it does.

**Never more than:** the waiting notes (`max_waiting`), and 1 MB for each batch. When the database is slow, the outbox falls behind,
each run's counter fills up, and its zone starts dropping. Memory stays bounded, and no zone notices.

## 3. The outbox: a database of its own

`Bezgelor.Runs.Repo`, a database of its own with a small pool of its own and `synchronous_commit = off`, because it may share its disk
and write-ahead log with the main database. It holds nothing worth a backup.

One table, `lines`: `seq` (bigint, the protocol's number), `run_id`, `n`, `body` (the line's text; PostgreSQL compresses it), `forever`, and `written_at`.
One row is one second of one run. Ten runs at once are ten rows a second.

- **One writer.** Only the outbox process inserts, one statement after the other, so a reader can never see a higher number before a lower one.
- **The numbers start with the clock,** in milliseconds. If the database is lost or made anew, they still go up.
- **Batches stay for 3 days, up to a size limit,** and the oldest go first. A client that's away for longer misses runs, and it can tell from the batch numbers.
  The latest line about each player's name stays for good.
- **A new name** is stored in the main database first, so it can't be lost. The outbox then adds the `player` line, takes older ones about the same player out, and
  puts the latest name into every line on its way out, because a run may not know it yet.
- **Copies:** four times a day, one run from a day or two ago goes in once more as a public run, with other names, ids that are used once, and no time of day.

When the database doesn't answer, the outbox keeps a small backlog, then tells the runs to wait. They keep at most 30 batches each and then drop events and say `gap`.

## 4. The feed

An HTTP listener of its own in `bezgelor_api`, like the private handoff listener. It isn't started without the key. It listens on 127.0.0.1 unless told otherwise,
and the live web server needs one more route to it. That route is a step of the release.

- `GET /hello` and `GET /feed`, as in the protocol. Anything else is a 404.
- **Reading touches only the outbox's database,** never a zone and never the main database. A waiting reader costs one sleeping process. It wakes when the outbox has
  written something, and doesn't poll the database.
- **Limits from the first version on:** one key, compared in constant time. 4 readers at once. About 1 MB for each answer. 25 seconds of waiting. 10 requests a second from one
  address, and 32 connections in all.
- Keys for each client, and rules for them, come before anybody but FCON gets a key ([ticket 1](https://github.com/Bezgelor/fcon/issues/1)).

## 5. Characters: names, addresses, and being anonymous

In the **main** database, because these have to survive and belong in its backup:

| Table | Fields |
|---|---|
| `fcon_characters` | `character_id`, `account_id`, `who` (random UUID, never changes), `name` as it's shown, `told_name` (what the feed last said), `anonymous`, `anonymous_name` (made once), `page`, `api` |
| `fcon_guilds` | `guild_id`, `who`, `page`, `api` |
| `fcon_runs` | `id`, `world_id`, `place`, `difficulty`, `started_at`, `leader_account_id`, `account_ids`, `page`, `api`, `public` |

None of them has a foreign key, so creating them takes no lock on accounts, characters, or guilds.

- **Anonymous** (portal, "My runs"): a switch for each character. From that moment it goes by "Anonymous 482137", always the same number, and has no guild. The
  feed says so in one line, the same as for a renamed character, and every client puts the name into its older runs. The switch works both ways.
- **Characters that were deleted, and those of closed accounts,** become anonymous. A look every few minutes finds them, and also renamed ones. That way no
  other part of Bezgelor has to remember to say so.
- **Portal, "My runs":** each character's page, their guilds' pages, and their last runs with links. The leader of the group can make a run public. Anyone
  in the group can take that back.
- **Before the first run is recorded:** a section in the privacy policy, a news item, and one line in game at the first dungeon
  after the change. A setting `FCON_START` holds back recording until a date we've announced.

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
| `FCON_KEY`, `FCON_DATABASE_URL` | The feed's key and its database. Both unset: nothing starts. One without the other stops the server at start, as with Discord |
| `FCON_LISTEN` | Where the feed listens. 127.0.0.1 and a port of its own when it isn't set |
| `FCON_URL` | FCON's address, for the links in the portal. Without it there are none |
| `FCON_START` | Don't take notes before this time |
| `FCON_WORLD_BOSSES` | `false` leaves world bosses out. On when it isn't set |

An administrator can switch note-taking off while the server runs, for everything or for world bosses alone. Running zones stop at their next tick.

**Shown on `/admin/metrics` and in alerts:** runs going on, notes waiting and dropped, the outbox's size, and when a client last read.

## 7. Tests, in this order

1. **Notes:** each kind once, with real spells against real creatures. An evading boss gives no hit. A fully absorbed hit gives `n` 0 with `absorbed`.
   A pet's hit belongs to its owner.
2. **Numbers agree:** the sum of the hits in a run equals the health the units really lost.
3. **Off is off:** the same fight with and without FCON sends the same packets to the players.
4. **The run's process:** gaps, crashes, killed in the middle of a fight, restarts, a slow database, and a run nobody finishes. Every batch passes `schema.json`.
5. **Feed:** read by a real FCON on the same machine, with FCON stopped and started mid-run. Two readers get the same lines. No answer skips a number while the outbox writes.
6. **World boss:** the simulator's raid group against a world boss, Kraggar for one: his script brings
   clouds that hit many people, and those hits have to be in the run. Other players fight something else close by. Their hits don't show up in the run. A healer
   who never hits the boss does. Two bosses at once make two runs.
7. **Cost:** the encounter simulator, then a crowd on a test machine, in instances and at a world boss, once off, once on, once with nobody reading, and once with the
   outbox's database stopped. Compared: tick time, message queues, memory, and character saves.

**It doesn't ship if it's measurably slower.** The same build runs twice with FCON off, and that gives the spread. With FCON on, the zone's tick and delay (p95) must stay within that
spread, or within 2% if the spread is smaller. The same goes for "off" against a build without this change.

## 8. Not in this version

Raids, adventures, player against player, the open world apart from its bosses, positions, buffs and debuffs, and casts that hit nothing.

## Still open

1. The limits: waiting notes for each run, and bytes in the outbox.
2. The day of the crowd test.
