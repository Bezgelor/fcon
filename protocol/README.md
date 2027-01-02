# FCON feed, version 1

**Draft, December 30, 2026. FCON reads this, but no game server offers it yet, so details can still change.**

A WildStar server uses this to offer its dungeons, expeditions, and world boss fights while they're being played. It's JSON over HTTPS that
clients come and read. FCON is one of them. You can write either side in any language, and you don't need code from FCON or from any server project.

- [`schema.json`](schema.json) defines every event (JSON Schema 2020-12). Use it to check your server's output.
- [`example.ndjson`](example.ndjson) is a short, complete, made-up run, one event on each line.
- [`pretend.ts`](../src/server/pretend.ts) has a complete feed in about 50 lines, and [`feed.ts`](../src/server/feed.ts) has a complete reader.

"Must" is a rule. "Should" is strong advice.

## In short

1. The server keeps one list. Every line in it has a number, and the numbers only go up.
2. When a group enters an instance, the server makes up a new run id (a random UUID). About once a second, it adds a line with what happened in that run.
3. A client asks for everything after the last number it has. If there's nothing yet, the server waits a little before it answers.
4. The server doesn't know or care how far each client is. A client that was away asks from where it stopped.

## Reading

```
GET https://game.example/fcon/feed?after={number}&wait=20
Authorization: Bearer <the key>
Accept-Encoding: gzip
```

The answer is `200` with `application/x-ndjson`: one JSON object on each line, in UTF-8, with the lowest number first.

```
{"seq":1798662731001,"run":"0b9f…","n":0,"events":[{"t":0,"e":"run",…},{"t":0,"e":"player",…}]}
{"seq":1798662731002,"run":"0b9f…","n":1,"events":[{"t":900,"e":"hit",…}]}
{"seq":1798662731003,"run":"0b9f…","public":true}
```

- `after` is the number of the last line the client has. `0` means everything the server still has.
- `wait` is how many seconds the server may wait when there's nothing new. It answers as soon as there is. When the time is up, the answer is empty, and
  the client asks again. The server may wait less than it was asked to, and never waits longer than 25 seconds.
- One answer holds about 1 MB before packing, and always at least one line if there is one. When there's more, the client asks again at once.
- The header `Feed-Latest` has the number of the newest line, so a client knows whether it has caught up.
- `GET …/hello` answers `{"protocol": 1, "realm": "…", "project": "…", "latest": 1798662731003}`. Use it to test your setup.

| Answer | What the client does |
|---|---|
| `200` | Keeps the lines, remembers the last number, and asks again |
| `401` | The key isn't known. Tells its owner, and tries again once a minute at most |
| `429`, `5xx`, or no answer | Asks again **from the same number** after 1, 2, 4, and then up to 60 seconds. With `Retry-After`, it waits that long |

### Lines

| Line | Meaning |
|---|---|
| `{"seq", "run", "n", "events"}` | Batch `n` of a run. A run's batches are numbered from 0, without gaps |
| `{"seq", "run", "public"}` | `true`: the group made this run public. `false`: it's private again. Runs start private |

A client leaves out lines it doesn't understand.

### Rules for the server

- **Numbers only go up,** also when the list is lost or begins again. An easy way: start with the current time in milliseconds. They stay below 2^53.
- **A line is in the list before a client sees a higher number.** If several parts of your server write at once, a client could otherwise skip one.
  The easy way is one writer.
- Batch 0 starts with the `run` event and has at least one `player`. A batch is at most 1 MB before packing.
- While a run is quiet, add a batch with a `beat` event every 15 seconds.
- Keep batches for at least a day. A client that's away longer misses runs.
- **Keep each run's latest `public` line for good, too.** Otherwise a client that was away goes on showing everybody a run that its group took back.
- A run's `public` line comes after its batch 0. A client can't do anything with one for a run it doesn't have.
- **A batch stays as written.** Use the name and guild chosen for that run even when a client catches up later.
  Updating a public listing cannot recall the data or disable a link someone already has.
- Limit how many clients read at once, and how much one answer holds.

### Rules for clients

- **Keep the number together with the data,** or after it. Reading a line twice must change nothing: skip a batch whose run and number you have.
- Keep each run’s player details separate. Never use a later run to fill in an earlier name or guild.
- **Show names as they come.** `who` and `name` mean nothing more than they say. A client can't tell why a name changed or whether it's a real one, and
  must not guess.
- If a batch is missing, the run ends for you where it was. The next lines are still good.
- A run that's quiet for 5 minutes is over, but only if you've caught up. While the server can't be reached, its runs may be going on.
- Keep the key secret. It opens every run, also the private ones.

### Limits

FCON reads runs within these limits:

| What | Limit |
|---|---|
| One batch | 1 MB before packing |
| Players | 200 in a run |
| Units and abilities | 10,000 of each in a run |
| Attempts | 500 in a run |
| Length | 12 hours |

## Never slow the game down

- Collect and store outside the code that runs the fight. A fight must never wait for the feed.
- Keep a limited backlog. When it's full, throw events away and add a `gap` event, so the page can say that something is missing.
- Clients read what's stored. No request of theirs should reach the code that runs the fight.

## Events

Every event has `t`, the milliseconds since the run began, and `e`, its kind. `t` never goes down from one line to the next.
Whole numbers stay below 2^53.

Players, guilds, and units have ids that you make up, such as `"p1"`, `"g1"`, and `"u9"`. An id means the same thing for the whole run.
Introduce a player, guild, unit, or ability before you use it.

### Every sender needs these

| Kind | Fields | When |
|---|---|---|
| `run` | `place` {`world`, `name`}, `started`, `version`, `difficulty`, `sends`, and optionally `kind` and `replay` | First event |
| `guild` | `id`, `who`, `name` | Before the first player who belongs to it. Optional |
| `player` | `id`, `class`, and optionally `role`, `level`, `leader`, `who`, `name`, `guild` | A player joins or returns, changes role, or gets their first identification |
| `unit` | `id`, `name`, and optionally `creature`, `boss` | Before its first use |
| `pull` | `fight`, `name`, `units` | A boss fight starts |
| `over` | `fight`, `result` (`won`, `wiped`, or `reset`), `left` | It ends. `left` is the percent of health the bosses had left |
| `death` | `id`, and optionally `by`, `ability`, `fall` | A player dies |
| `end` | `finished` | Last event. Nothing may follow it |

- `world` and `creature` are the ids from the game's own tables. That's how FCON recognizes a place or a boss when names differ.
- `kind` is `instance` (a dungeon or an expedition, also when it's missing) or `world_boss`. A world boss's `place` is its own name, with the id of the world it's in.
  Its players are everyone in the fight, not one group.
- `started` is the time the run began, like `2026-12-30T20:12:11Z`.
- `version` is your server's version, not the game client's. Runs are only compared within one version.
- `fight` is a number you choose, new for each attempt. Several bosses can be in one fight, and two fights can overlap.
- You don't have to hold back a `pull` until you're sure. FCON leaves out a fight that's `reset` within 3 seconds and in which nobody died and no loot dropped.
- A player's `guild` is the id from a `guild` event. `who` is explained under [Players and their data](#players-and-their-data).
- `class` is one of `warrior`, `engineer`, `esper`, `medic`, `stalker`, and `spellslinger`. `role` is `tank`, `healer`, or `damage`.

### Fight detail, as much as you have

| Kind | Fields |
|---|---|
| `ability` | `id` (its Spell4 id), `name` |
| `hit` | `to`, `n`, and optionally `from`, `ability`, `shield`, `absorbed`, `over`, `type`, `crit`, `periodic`, `multi`, `fall` |
| `heal` | `to`, `n`, and optionally `from`, `ability`, `over`, `shield`, `crit`, `periodic`, `multi` |
| `miss` | `to`, `why` (`deflect` or `immune`), and optionally `from`, `ability` |
| `interrupt` | `from`, `to`, and optionally `ability` (the one that was interrupted) |
| `buff` | `to`, `ability`, and optionally `from`, `stacks`, `ms`, `harmful`, `moment` |
| `buff_end` | `to`, and optionally `ability`, `from`, `why`, `by` |
| `armor` | `id`, `n`, and optionally `by` |
| `health` | `of`: percent for each id, like `{"p1": 82, "u9": 41}`. At most once a second |
| `phase` | `fight`, `name` |
| `loot` | `fight`, `boss`, `drop`, `item`, `count`, and optionally `name` and `to` |
| `award` | `drop`, `to`, `count` |
| `alive` | `id`: a dead player is back |
| `leave` | `id`: a player left the run |
| `public` | `on`: the same as the line `public`, for a server that knows it while the run is going on |
| `gap` | `lost`: how many events you had to throw away, if you know |
| `beat` | nothing. "Still here" |

- `n` is the health really lost or restored. What a shield took goes in `shield`, what was absorbed in `absorbed`, and
  overkill or overhealing in `over`.
- Damage taken needs no event of its own. It's a `hit` whose `to` is a player.
- Leave out `from` when you don't know it. Leave out numbers that are zero and flags that are false.
- `type` is `physical`, `tech`, or `magic`.
- A fall is a `hit` without `from` and with `"fall": true`, and a deadly one is a `death` with `"fall": true`.

### Buffs and debuffs (optional)

Include `buff` in `sends` if the server records them. Send them for players and bosses. Leave out what the game keeps for itself, like cooldown
markers and passive effects that no client shows.

- `buff` says how a buff is **now**. Send it when it lands, when it's renewed, and when its stacks change. Everything in it replaces what the last one said.
- `ms` is how long it lasts from now. Leave it out for one that stays until it's taken off. It's only the plan: the buff is on until its `buff_end`.
- `stacks` is left out for one. `harmful` marks a debuff.
- A buff is the same one when `to`, `from`, and `ability` are. Two players' copies of one debuff are two.
- `buff_end` names it the same way. `why` is `expired`, `dispelled`, `consumed`, or `death`, if you know. Clients take other words as well. `by` is who dispelled it.
- **A `buff_end` without an `ability` ends all buffs on `to`,** for example when a boss dies. A `leave` does so too.
- Right after the `run` event and its players, say which buffs they have already.
- If you had to throw some away, say after the `gap` how things are now. A client keeps a buff until it hears of its end.

```json
{"t":8200,"e":"buff","to":"u3","from":"p2","ability":45678,"stacks":2,"ms":8000,"harmful":true}
{"t":16200,"e":"buff_end","to":"u3","from":"p2","ability":45678,"why":"expired"}
```

### Moments of Opportunity and interrupt armor (optional)

Include `moment` in `sends` if the server marks Moments of Opportunity, and `armor` if it records interrupt armor. They work without each other.

- A Moment of Opportunity is a `buff` on the boss with `"moment": true`, usually a debuff the boss puts on itself when its cast is stopped. The boss is open
  until the `buff_end`. Send the `interrupt` that caused it first, or right after it: then a client knows who opened the moment.
- `armor` says how many points of interrupt armor a boss has **now**. Send it when a boss is first seen, and then only when the number changes: when somebody breaks
  some, and when they come back. `-1` is a boss that can't be interrupted.
- `by` is the player who took the points off. Leave it out when they come back.

```json
{"t":7300,"e":"armor","id":"u3","n":0,"by":"p2"}
{"t":7900,"e":"interrupt","from":"p4","to":"u3","ability":45001}
{"t":7900,"e":"buff","to":"u3","from":"u3","ability":30334,"ms":4000,"harmful":true,"moment":true}
{"t":11900,"e":"buff_end","to":"u3","from":"u3","ability":30334,"why":"expired"}
{"t":11900,"e":"armor","id":"u3","n":2}
```

### Boss loot (optional)

Include `loot` in `sends` if the server records boss drops. Use one `loot` per stack, even when several
identical items drop. The `boss` is the unit reference of the defeated boss, and `fight` identifies the
attempt, even if a new pull has started. Send the item table ID, optional display name, positive quantity,
and a unique `drop` reference made for this run. Never send an inventory ID or the recipient's name.

If the recipient is already known, put their player reference in `to`. Otherwise omit it and send an
`award` when delivery succeeds. Each award accounts for part or all of the original count. The total must never exceed
the stack size. A stack with `to` is already fully awarded. Never count an award as a second drop.
For example, a roll can finish after the fight ends.

```json
{"t":45000,"e":"loot","fight":2,"boss":"u3","drop":"d1","item":12345,"name":"Sample Boots","count":1}
{"t":52300,"e":"award","drop":"d1","to":"p2","count":1}
```

Send these events after the pull and before the run ends. A missing recipient means the award is unknown.
Leave out credits, virtual quest progress, and later trades. A run has at most 4,000 drops and 8,000 awards.

**`sends` says what your server can record**, like `["hit", "heal", "health"]`. If a kind isn't listed, the page says
"not recorded" instead of showing a zero. That way a sender can start small and grow.

## Players and their data

- **Never send** chat, account names, email addresses, IP addresses, or positions.
- `who` is an id for the character that you make for the feed alone. It stays the same when the name changes, and it collects a character's runs on one page. Never use
  an account or character number, there or as the `id` of a `player` or `guild` event. If you give two characters of one player different ids, nobody can tell that they belong together.
- `name` and `guild` are what everybody who can open a run sees.
- **Anonymity is the server's job, and only the server's.** If a player doesn't want to be recognized, send another name, like `Anonymous 482137`, and no
  `guild`. Use the same name every time for the same character. To clients it's a player like any other.
- Pick the name and guild when the character first joins the run. Use them for the rest of that run, even on reentry.
  A change in privacy applies to future runs only. A shared `who` can still connect named and anonymous runs.
  There is no global name update. A server cannot change what another service has already received.
- `who`, `name`, and `guild` are optional. Without them, a page shows only the class. Without a `who`, a client can't find a player again, so don't send
  `name` or `guild` without it.
- A guild has a `who` as well, by the same rules.
- **Make every `who` and run id random,** with at least 120 random bits, like a version 4 UUID. A client may use them in the addresses of its pages, and then whoever
  knows the id can open the page. That way your own site can link to a page without asking the client.
- If you replace a `who`, it's somebody new to clients: later runs are collected under the new one, and older runs stay with the old one.
- **To show runs in public without asking anybody,** offer a copy: a run of its own with a new run id, made-up names, a new `who` for each player and guild that you
  use only once, and the day in `started` without the time. Mark the copy with `"replay": true` on the opening `run` event.
  Publish it with a separate `"public": true` line after the last batch. Only a completed, public copy is eligible
  for automatic replay. A public listing alone says nothing about whether names were replaced.
- Tell your players what you send. They should find it before their first run is in the feed.

## FCON's addresses, for your own site

FCON has no accounts. Every player, guild, and run has a page, and the same data as JSON at a second address. Both are made from the
id in your feed, so your site can link to them without asking FCON:

| Page | The same as JSON |
|---|---|
| `https://fcon.example/player/{who}` | `https://fcon.example/api/v1/players/{who}` |
| `https://fcon.example/guild/{who}` | `https://fcon.example/api/v1/guilds/{who}` |
| `https://fcon.example/run/{run id}` | `https://fcon.example/api/v1/runs/{run id}` |

A page is there once FCON has read the first run it belongs to. **Whoever has an address can read what's there,** so only show it to
people who are signed in: a player's to that player, a guild's to its members, and a run's to its group.

If two servers send the same id, the first one has the address. With random ids that doesn't happen.

Your project decides who may make a run public. We suggest the group's leader, and that anyone in the group can undo it.

## Keeping it compatible

- A client ignores fields, kinds, and lines it doesn't know.
- New optional ones can be added to version 1. A change that would break a client gets a new version and a new address, and both work
  side by side for a while.
- To try something of your own, start its name with `x_`.

## Try it by hand

```sh
curl --compressed -H "Authorization: Bearer $KEY" "https://game.example/fcon/feed?after=0"
```
