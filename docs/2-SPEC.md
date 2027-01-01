# FCON: the short spec

**Draft, December 30, 2026. The design is settled. Built so far: the whole site ([README](../README.md)), which reads
a game server's feed, with live pages, players, guilds, and the API. A pretend server with made-up runs feeds it. No real one does yet.**

FCON shows players what happened in their dungeon and expedition runs. The game server puts each run in a feed
while it's being played, and FCON reads it. Players install nothing.

- **Look:** [the hand-drawn field map](mocks/f-fcon-field.html). A dungeon without a drawing shows the pencil health graph alone.
- **Words:** the ones players already use: players, runs, attempts, deaths. The army is in the look.

## The first version

**No DRED plugin and no addon** (Jason, December 30). The server knows more than one player's game client does, so neither is needed.

1. **Bezgelor offers its runs** in a feed as they happen, with all the fight detail. FCON reads it, and so can other clients.
2. **The site** keeps them in its own database and shows them.
   - One page per run, live or afterward: map or health graph, attempts, damage done and taken, healing, deaths, and what killed whom.
   - Compare two runs of the same dungeon, with the same group size, on the same server and version.
   - A page for each player, with their runs, records, funny moments, and what kills them. The plugin was going to show these.
   - Every page has an API counterpart with the same data.
   - Exact numbers are always one click away, as real tables.
3. **The front page** plays a public run live, or an older run with the names replaced.
4. **Drawn maps for two places:** Stormtalon's Lair and one solo expedition.

Another server project can join by offering the same kind of feed ([the protocol](../protocol/README.md)). A server without one isn't covered in this version.

## No accounts, and an API for every page

**No sign-in in the first version** (Jason, December 30). FCON has no accounts, and visitors can only read.

- **Players, guilds, and runs each have an address of their own** (Jason, December 30), and they all work the same way: it's
  secret, it opens without signing in, it has an API counterpart, and it can be replaced later.
- **Every page has an API counterpart** that needs no key, so players can use their data elsewhere, on a guild's site for example.

| Entry point | Page | API | Who gets the address |
|---|---|---|---|
| Player | `/player/{id}` | `/api/v1/players/{id}` | That player, in Bezgelor's portal |
| Guild | `/guild/{id}` | `/api/v1/guilds/{id}` | The guild's members, in Bezgelor's portal |
| Run | `/run/{id}` | `/api/v1/runs/{id}`, and `/live` after it while it's going on | The group, in the portal and on their player pages |
| Public runs | `/` | `/api/v1/runs`, and `/api/v1/now` for what the front page is playing | Everyone |

Comparing two runs has an API counterpart too. A page for each dungeon could follow. It would show public runs only, so it needs no secret address.

**What follows from that**
- **The address is the only lock.** Whoever has a player's address sees all of that player's runs, with everyone's names. An
  address is random and too long to guess, and search engines are told to stay out.
- **Links only go down:** from a player or a guild to their runs. A run never links to its players or guilds, because one shared
  run would then open everything they've done.
- **A guild's page shows the runs where more than half the group is from that guild** (Jason, December 30). Membership is counted as it was recorded in each run.
- **An address is the id from the feed** (Jason, December 31), which the game server makes for the feed alone and uses nowhere else. So
  the portal links to a page without asking FCON, and the server can replace an id without touching its own data. FCON then sees somebody
  new: carrying older runs over to the new id needs a line in the feed, and that comes with "asking for a new address".
- **Somebody who leaves a guild still knows its address.** That's the first good reason for replacing one.
- **A run that's made public keeps its address.** Made private again, it leaves the front page, but people who have the address can still open it.
- **Changes are made in Bezgelor.** Making a run public and opting out need to know who's asking. Bezgelor knows, and says it
  in its feed. FCON itself has no buttons that change anything.
- Other websites may read the API from a browser. There's a limit on requests per minute.

**Later:** asking for a new address, which turns the old one off, and a user name and password on a page (HTTP basic auth).

## Live from Bezgelor

Jason's direction, December 30: a listener inside Bezgelor takes the events as they happen, FCON keeps them in its own
database, and pages read only from there. All the fight detail comes along.

**Clients come and read** (Jason, December 30: "Can the streaming pull vs. push so multiple clients can receive the data?").
Bezgelor offers one feed and sends nothing by itself. FCON is one client among several.

- The game server doesn't need to know who reads, or how far they are. A slow client can't hold it up.
- A run keeps the first name and guild sent for each character, including when a client reads the run later.
- The first version has one key and a few fixed limits. Keys for each client, more limits, and rules for clients are
  [the first ticket](https://github.com/Bezgelor/fcon/issues/1), as Jason asked. Nobody but FCON gets a key before that.

**What the server knows already**
- Every hit, heal, death, boss pull, wipe, and defeat is signaled inside the server as it happens, with the player and the
  instance. The database keeps damage and healing only as sums per minute, so reading the database wouldn't be enough.
- For each hit, the server works out: who, whom, ability, damage, shield, absorbed, overkill, critical, and periodic.
  Today's signals leave out the ability, the critical, and who cast a heal.

**What Bezgelor would need**
- One new signal with the full detail, sent where hits and heals are worked out. Listening to the combat log lines isn't
  enough, because many hits reach the game client inside the spell message instead.
- A listener that takes note of dungeons, expeditions, and world bosses only, in small batches, about once a second.
- **The game never waits.** The listener keeps a limited backlog. If that fills up, it drops events, and the page says that
  something is missing. It never slows a fight down.
- **Cost rules, because hits are calculated in the busiest code in the server:**
  - The signal costs almost nothing when nobody listens.
  - The listener runs outside the zone's process and has a fixed limit. It drops events before it ever holds up a fight.
  - The performance work reads the design before anything is built, and a crowd test measures the cost before it ships.
- **A letterbox between the game and its readers** (a proposal from the Bezgelor side):
  - The zone drops one bundle per tick into a small box in memory and moves on. It never waits, and it never knows who reads.
  - A separate writer empties that box into PostgreSQL, in a database of its own, apart from the characters. One row is one second of a
    run, never one hit. It has its own few connections.
  - Clients read that database and nothing else. It keeps the last days.
  - Events are lost only when the box is full, and always marked with a `gap`.
  - A change in privacy never rewrites a stored batch.

**One protocol for every server project** (Jason, December 30)
- [The protocol](../protocol/README.md) is a document of its own, tied to no language. Bezgelor writes its feed in Elixir, and another project may use Rust or C#.
- It's JSON over HTTPS, with a definition that programs can check against and a full example. JSON is about 40% larger than a
  compact format of our own once zipped (0.64 against 0.46 MB for a made-up half-hour run), and every language already reads it.
- Boss loot is optional. Show each stack once on its attempt, and fill in recipients as results arrive. Use the same player labels as the rest of that run.
- A server says what it can record, so a project can start with boss fights and deaths and add detail later.

**What FCON would need**
- A reader for each server's feed, with that server's key. It remembers where it stopped, and skips a batch it already has.
- A run that's still going on: a page that grows, and an end after a set time if the server goes quiet.
- A live connection to the browser. The page draws from the same data, so the map and graph fill in as the fight goes on.

**What that opens up**
- Watching a guild's boss attempt live, and a "happening now" list.
- A second screen for the group: who died to what, seconds after a wipe.
- Replays: a finished run is the same stream, so it can be played again at any speed.

**Who may watch, and what the front page plays** (Jason, December 30)
- **A run is private:** the group sees it, and anyone they give the link to. It can be made public.
- **Names:** everyone who can open a run sees the character and guild names in it, also when it's public. Jason: "we'll adjust
  as we need to." The names are the ones the server sends.
- **A live boss fight in a public run comes first.** Keep the same fight through the outcome unless the group takes down the listing. A group that's only
  walking is in the list below, with its link.
- **If no public fight is going on,** play a public copy marked `replay: true` by its server. Pick from the past 14 days, at least a day old.
  Start at the first pull and label the replay with its relative age. Avoid repeating a copy when another is available.
  Switch to live at the end of the current attempt. Everyone follows the same selection. With no eligible copy, show a labeled sample.
- The group's leader makes a run public in the portal. Anyone in the group can turn that off again.

**Being anonymous is the game server's job** (Jason, December 30: "Anonymization/optout is the job of the emitter and not FCON. FCON just reads and
reports.")
- **To FCON, a player is an id and a name, and both are opaque.** It shows what comes and can't tell who is anonymous.
- **It's a choice for each character,** made in the portal, at any time and before the first run. Everyone starts with their own name.
- **Privacy changes apply to future runs only.** The character ID stays the same. Switching back to named play keeps the alias and missing guild in earlier anonymous runs.
- An anonymous character always has the same made-up name and no guild. Its page stays. Someone who learns whose it is will know it in other runs, too.
- **Copies for the front page also come from the game server.** Bezgelor offers some older runs once more as public runs, with other names, ids that
  are used once, and no time of day.
- Players hear about it before the first run is recorded, and Bezgelor's privacy page says what goes to FCON.

**Open questions**
| Question | Proposal |
|---|---|
| How much data? | Not measured. A test on a private world has to answer it, along with the cost to the server |

**What's there:** the receiver, the live page, the replay, and a pretend server that uses the protocol like a real one would.

## The map

- **From the data:** each attempt and how it ended, who died and to what, and who fell.
- **It's a drawing of the place, not a survey.** Building the site showed that the map doesn't need player positions. That
  takes the biggest risk out of the first version. Positions could add the true route later.
- **Drawn once for each dungeon:** the ground, and one doodle for each boss. We draw them ourselves. No game art goes in.
- **A place nobody has drawn yet** shows the health graph alone. Nobody sees an empty map.
- **While a boss fight is on,** the fight takes the map's place: the boss, the players with their roles, each blow as it lands, and damage and
  healing side by side. The outcome stays up for a moment, then the map comes back. (Jason, January 1)
- **The handwriting** is a fixed list of sentences filled in from the data. It teases you, the bosses, and the ground,
  never the other players.

## Trust and fairness

- A run says which server recorded it. FCON reads only from servers that were added by hand.
- **Rankings compare like with like:** the same server, version, place, difficulty, and group size. Public runs only, and everyone once with their best.
  World bosses, copies for the front page, and runs with something missing stay out. Each server project vouches for its own runs only.
- Runs on different servers or versions are never compared.

## Where it lives

**Settled by Jason on December 30: its own site and database, like DRED, built as an Express app.**

- **Why its own site:** if FCON breaks or gets flooded, addon updates keep working, and data from other servers stays away
  from the signed releases. The cost is a second service to run, update, and back up.
- **Why Express fits:** the drawing code is TypeScript and runs on the server and in the browser, so nothing is written twice.
- **The setup:** Node LTS, Express 5, TypeScript, and PostgreSQL. Pages are made on the server, so a shared
  link opens fast and works on a phone. No page framework, because the drawing code already exists in the sample pages.
- **Sign-in:** none in the first version.
- **Feeds are treated with care:** each server has its own key, answers have a size limit, and every name and number is
  checked again on the site. FCON can only reach the servers that were added.
- **Deploying:** one command puts out a new version and one takes it back. Database changes run first and never remove
  anything the previous version still needs.
- **Where:** on the same server as DRED, behind its Caddy (Jason, December 30). FCON gets its own account, database, and limits there, and can't open DRED's files.

## What has to be built

| Part | Where | Size | Note |
|---|---|---|---|
| Reader and live pages | FCON | Built | Reads the feed, keeps the run, and draws it as it grows |
| Watching a fight | FCON | Built | Live on the front page and the run's page, and for any finished fight. Roles are worked out until a server sends them |
| Front page replay | FCON | Built | Plays recent public copies with replacement names and IDs |
| Notes and feed | Bezgelor | Medium | Needs a Bezgelor release. The performance work reads the design first |
| Player and guild pages, and the API | FCON | Built | The same data as the pages |
| Addresses, anonymous characters, and making runs public | Bezgelor portal | Small | The switch and the privacy page come before the first run is recorded |
| Maps | FCON | Small each | One drawing for each dungeon, plus its bosses |

To run it: one small web service, one database, and backups.

## Order of work

1. The reader, the live page, and the replay, fed by a pretend server. **Done.** Bezgelor isn't touched.
2. The notes and the feed in Bezgelor, once the performance work has read the design.
3. A test on a private world, with scripted players: is everything there, how much data is it, and what does it cost the server?
   A crowd test follows. **If the cost is too high, we record less detail or stop here.**
4. The switch for each character, the privacy page, and word to the players.
5. A small group of testers, then everyone.

## Later

- **The addon and the DRED plugin,** for servers that don't send their own runs. The groundwork is done and stays here:
  [the feasibility page](1-FEASIBILITY.md) and [the group test plan](3-GROUP-TEST.md). A plugin would also need new abilities in DRED and a DRED release.
- More drawn maps, picked by what players run most. Adventures, and larger groups if they come.
- **For Bezgelor:** deaths per boss, fight length, and boss abilities that never hit anyone.

## Risks

| Risk | What we do about it |
|---|---|
| The signal slows down fights | Nothing is collected when nobody listens, events are dropped before a fight waits, and a crowd test comes first |
| More data than expected | Measure on a private world. Keep the full detail for a limited time and the results for good |
| Players don't want to be shown | Runs start unlisted. Choosing an alias affects future runs only |
| Somebody passes on a player's address | The page can be read, never changed. A new address comes later, so until then we replace one by hand when asked |
| A public live run shows where players are | The leader decides, and anyone in the group can undo it |
| No other server project offers a feed | FCON works with Bezgelor alone. The addon stays possible |
| Drawing falls behind | The health graph covers every dungeon |
