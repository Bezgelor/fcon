# FCON stream protocol, version 1

**Draft, December 30, 2026. FCON receives this, but no game server sends it yet, so details can still change.**

A WildStar server uses this to send its dungeons, expeditions, and world boss fights to FCON while they're being played. It's JSON over
HTTPS, so a sender can be written in any language. You don't need code from FCON or from any other server project.

- [`schema.json`](schema.json) defines every event (JSON Schema 2020-12). Use it to check your sender's output.
- [`example.ndjson`](example.ndjson) is a short, complete, made-up run.

"Must" is a rule. "Should" is strong advice.

## In short

1. Your server gets a key from FCON. The key says which realm you are.
2. When a group enters an instance, your sender makes up a new run id (a random UUID).
3. About once a second, it sends what happened since the last time as one numbered batch.
4. When the run ends, it sends the `end` event. That's all.

## Sending a batch

```
POST https://fcon.example/stream/v1/runs/{run id}/batches/{number}
Authorization: Bearer <your key>
Content-Type: application/x-ndjson
Content-Encoding: gzip
```

- The body is one JSON object on each line, in UTF-8. Gzip is optional, but please use it.
- Batches are numbered from 0, without gaps. Send one batch of a run at a time, and wait for its answer.
- Batch 0 starts with the `run` event and has at least one `player`.
- While a run is quiet, send a batch with a `beat` event every 15 seconds.

| Answer | Meaning | What the sender does |
|---|---|---|
| `200` `{"next": 5, "page": "...", "api": "..."}` | Stored, or already had it | Sends batch 5 next. `page` and `api` are the run's addresses. You can show them to the group, so they can watch |
| `400`, `413`, `422` `{"error": "...", "line": 3}` | The batch isn't valid | Logs it and gives up on this run. Sending it again won't help |
| `401` | The key isn't known | Stops sending and tells the server's owner |
| `409` `{"next": 3}` | Out of order | Goes on from batch 3, or gives up on the run if it no longer has it |
| `410` | This run is over | Forgets the run |
| `429`, `5xx`, or no answer | Busy or down | Sends the **same batch with the same number** again after 1, 2, 4, and then up to 60 seconds. With `Retry-After`, it waits that long |

Sending a batch twice is harmless, because its number is the same.

`GET /stream/v1/hello` with your key answers with your realm's name and the limits. Use it to test your setup.

### Limits

| What | Limit |
|---|---|
| One batch | 1 MB unpacked |
| Batches | 2 a second for each run, more while catching up |
| Players | 200 in a run |
| Length | 12 hours |
| Silence | After 5 minutes without a batch, the run is closed and shown as cut off |

## Never slow the game down

- Collect and send outside the code that runs the fight. A fight must never wait for FCON.
- Keep a limited backlog. When it's full, throw events away and send a `gap` event, so the page can say that something is missing.
- If FCON is down for long, give up on the run. The game matters more.

## Events

Every event has `t`, the milliseconds since the run began, and `e`, its kind. `t` never goes down from one line to the next.
Whole numbers stay below 2^53.

Players, guilds, and units have ids that you make up, such as `"p1"`, `"g1"`, and `"u9"`. An id means the same thing for the whole run.
Introduce a player, guild, unit, or ability before you use it.

### Every sender needs these

| Kind | Fields | When |
|---|---|---|
| `run` | `place` {`world`, `name`}, `started`, `version`, `difficulty`, `sends`, and optionally `kind` | First event |
| `guild` | `id`, `who`, `name` | Before the first player who belongs to it. Optional |
| `player` | `id`, `class`, and optionally `role`, `level`, `leader`, `who`, `name`, `guild` | A player joins. Send it again if something changes |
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
| `health` | `of`: percent for each id, like `{"p1": 82, "u9": 41}`. At most once a second |
| `phase` | `fight`, `name` |
| `alive` | `id`: a dead player is back |
| `leave` | `id`: a player left the run |
| `public` | `on`: `true` makes the run public from now on, `false` makes it private again. Runs start private |
| `gap` | `lost`: how many events you had to throw away, if you know |
| `beat` | nothing. "Still here" |

- `n` is the health really lost or restored. What a shield took goes in `shield`, what was absorbed in `absorbed`, and
  overkill or overhealing in `over`.
- Damage taken needs no event of its own. It's a `hit` whose `to` is a player.
- Leave out `from` when you don't know it. Leave out numbers that are zero and flags that are false.
- `type` is `physical`, `tech`, or `magic`.
- A fall is a `hit` without `from` and with `"fall": true`, and a deadly one is a `death` with `"fall": true`.

**`sends` says what your server can record**, like `["hit", "heal", "health"]`. If a kind isn't listed, the page says
"not recorded" instead of showing a zero. That way a sender can start small and grow.

## Players and their data

- **Never send** chat, account names, email addresses, IP addresses, or positions.
- `who` is optional: an id for the player's account that means nothing outside your project, and that stays the same from run to run.
  It collects a player's runs on one page. Never use an account number.
- `name` and `guild` are optional. Send them only if your players know about it and can say no. Everyone who can open a run sees them.
- If a player has said no to FCON, still send the player, with class and role but without `who`, `name`, and `guild`.
- A guild has a `who` as well, by the same rules: it means nothing outside your project, and it stays the same when the guild's name changes.
- When a player says no later, send `DELETE /stream/v1/players/{who}` with your key. FCON then takes their `who`, `name`, and
  `guild` out of every run your server sent, and answers `204`, also when it knew nothing about them. Without a `who`, FCON
  can't find a player again, so don't send `name` or `guild` without it.
- Tell your players what you send. They should find it before their first run is sent.

## Addresses, and making runs public

FCON has no accounts. Every player, guild, and run has a page with a secret address, and the same data as JSON at a second
address. Whoever has an address can read what's there. Your project hands addresses out where people are signed in: a player's to
that player, a guild's to its members, and a run's to its group.

| Request, with your key | Answer |
|---|---|
| `PUT /stream/v1/players/{who}` | `200` `{"page": "https://fcon.example/p/…", "api": "https://fcon.example/api/v1/players/…"}`. Always the same address for the same player. It works before their first run too |
| `PUT /stream/v1/guilds/{who}` | The same, for a guild |
| `PUT /stream/v1/runs/{run id}/public` with `{"on": true}` or `{"on": false}` | `204`, or `404` when there's no such run. While a run is going on, you can also send a `public` event |
| `DELETE /stream/v1/players/{who}` | `204`. The player said no, see above. Their page is gone too |

Your project decides who may make a run public. We suggest the group's leader, and that anyone in the group can undo it.

## Keeping it compatible

- FCON ignores fields and kinds it doesn't know. A sender should ignore fields it doesn't know in answers.
- New optional fields and kinds can be added to version 1. A change that would break a sender gets a new version in the
  address, and both work side by side for a while.
- To try something of your own, start its name with `x_`.

## Try it by hand

```sh
gzip -c example.ndjson | curl --data-binary @- \
  -H "Authorization: Bearer $FCON_KEY" \
  -H "Content-Type: application/x-ndjson" -H "Content-Encoding: gzip" \
  "https://fcon.example/stream/v1/runs/$(uuidgen)/batches/0"
```
