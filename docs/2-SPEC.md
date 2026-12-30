# FCON: the short spec

**Draft, December 30, 2026. The look and the place are settled, the rest waits for Jason's go. Built so far: the test addon, the sample pages, and a first site that runs on
one computer with made-up runs ([fcon](../../fcon/README.md)). Nothing is online.**

**Changed on December 30: Bezgelor comes first, and it streams its fights to FCON live. See [Live from Bezgelor](#live-from-bezgelor).
The addon and the DRED plugin are for other servers and come later. Where the pages below still put the addon first, that section wins.**

FCON shows players what happened in their dungeon and expedition runs. A small game addon records the fight, DRED reads
the recording and draws it, and players who want to can share a run on the FCON site.

- **Look:** [the hand-drawn field map](mocks/f-fcon-field.html). A dungeon without a drawing shows the pencil health graph alone.
- **Words:** the ones players already use: players, runs, attempts, deaths. The army is in the look.
- **What we know works:** [the feasibility page](1-FEASIBILITY.md). It was tested solo, on Linux, on NexusForever.

## The first version

**1. The addon** records in dungeons and expeditions only.
- It writes damage, healing, deaths, health, group members, and objectives.
- It turns the game's "save chat to a file" setting on when a run starts and back to where it was when the run ends.
  If the player already saves chat, their file is split at the start and end of the run, and nothing is lost.
- It's an ordinary addon in DRED's catalog. The plugin offers to install it.

**2. The DRED plugin** works without an account and without sharing.
- Your last runs, records, funny moments, what kills you, and the full page for each run.
- It reads only the lines the addon marked. Chat in the same file is never stored, shown, or sent.
- It offers to delete the files the addon caused. It never offers to delete chat the player was saving anyway.

**3. The site** shows shared runs.
- One page per run: map or health graph, attempts, damage, healing, deaths, and what killed whom.
- Compare two runs of the same dungeon, with the same group size, on the same server and version.
- Exact numbers are always one click away, as real tables.

**4. Drawn maps for two places:** Stormtalon's Lair and one solo expedition.

## Live from Bezgelor

Jason's direction, December 30: a listener inside Bezgelor sends events to FCON as they happen, FCON keeps them in its own
database, and pages read only from there. All the fight detail comes along. No rush: design first.
**Nothing here is built in Bezgelor.** What follows comes from reading its code, not from a running server.

**What the server knows already**
- Every hit, heal, death, boss pull, wipe, and defeat is signaled inside the server as it happens, with the player and the
  instance. The database keeps damage and healing only as sums per minute, so reading the database wouldn't be enough.
- For each hit, the server works out: who, whom, ability, damage, shield, absorbed, overkill, critical, and periodic.
  Today's signals leave out the ability, the critical, and who cast a heal.

**What Bezgelor would need**
- One new signal with the full detail, sent where hits and heals are worked out. Listening to the combat log lines isn't
  enough, because many hits reach the game client inside the spell message instead.
- A listener that passes on dungeon and expedition runs only, in small batches, about once a second.
- **The game never waits for FCON.** The listener keeps a limited backlog, numbers its batches, and sends again after a
  break. If the backlog fills up, it drops events, and the page says that something is missing. It never slows a fight down.
- **Cost rules, because hits are calculated in the busiest code in the server:**
  - The signal costs almost nothing when nobody listens.
  - The listener runs outside the zone's process and has a fixed limit. It drops events before it ever holds up a fight.
  - The performance work reads the design before anything is built, and a crowd test measures the cost before it ships.

**One protocol for every server project** (Jason, December 30)
- [The protocol](../../fcon/protocol/README.md) is a document of its own, tied to no language. Bezgelor writes its sender in Elixir, and another project may use Rust or C#.
- It's JSON over HTTPS, with a definition that programs can check against and a full example. JSON is about 40% larger than a
  compact format of our own once zipped (0.64 against 0.46 MB for a made-up half-hour run), and every language already reads it.
- A sender says what it can record, so a project can start with boss fights and deaths and add detail later.

**What FCON would need**
- An address that takes batches from known servers, each with its own key, and skips a batch it already has.
- A run that's still going on: a page that grows, and an end after a set time if the server goes quiet.
- A live connection to the browser. The page draws from the same data, so the map and graph fill in as the fight goes on.

**What that opens up**
- Watching a guild's boss attempt live, and a "happening now" list.
- A second screen for the group: who died to what, seconds after a wipe.
- Replays: a finished run is the same stream, so it can be played again at any speed.

**Who may watch, and what the front page plays** (Jason, December 30)
- **A run is private:** the group sees it, and anyone they give the link to. It can be made public.
- **Names:** everyone who can open a run sees the character and guild names in it, also when it's public. Jason: "we'll adjust
  as we need to." A player who said no to FCON appears by class only. This is for runs a server sends. Recordings that
  players upload keep the stricter rule under [Sharing and names](#sharing-and-names) for now.
- **While a public run is going on,** the front page shows it live.
- **When there's none, it plays an older run,** picked at random. Character and guild names are replaced, and the date is only
  relative: "5 days ago" or "a week ago".
- Proposals to make that safe:
  - The replacing happens on the server. The browser never gets the names, the player ids, the exact time, or the run's address.
  - It's labeled as a replay, so nobody takes it for a live run.
  - Only finished runs at least three days old are picked. A player who opted out of FCON keeps the whole run out of it.
  - Everyone sees the same replay at the same moment, like a channel. A new site with no older runs plays a made-up one that says so.
  - The group's leader makes a run public. Anyone in the group can turn that off again.

**Everyone is in, and anyone can opt out at any time** (Jason, December 30)
- Players hear about it before the first run is sent, and Bezgelor's privacy page says what goes to FCON: fights, class,
  level, character and guild names, and an id for the account. It also says that a run can be made public.
- The setting belongs in the player's Bezgelor account, because it has to work before anything is sent.
- After a no, new runs carry only the player's class and role. FCON also takes their name and id out of older runs.

**Open questions**
| Question | Proposal |
|---|---|
| How much data? | Not measured. A test on a private world has to answer it, along with the cost to the server |

**The draft so far:** the protocol and the tables in `fcon/migrations/002_servers.sql`. Nothing receives a stream yet.

## The map

- **From the data:** each attempt and how it ended, who died and to what, and how far they fell.
- **It's a drawing of the place, not a survey.** Building the site showed that the map doesn't need player positions. That
  takes the biggest risk out of the first version. Positions could add the true route later.
- **Drawn once for each dungeon:** the ground, and one doodle for each boss. We draw them ourselves. No game art goes in.
- **A place nobody has drawn yet** shows the health graph alone. Nobody sees an empty map.
- **The handwriting** is a fixed list of sentences filled in from the data. It teases you, the bosses, and the ground,
  never the other players.

## Sharing and names

| Question | Proposal |
|---|---|
| Is sharing on? | Off until the player turns it on. Everything on their own computer works without it |
| Who sees a shared run? | Anyone with the link. Listing it on the front page is a second choice |
| Other players' names? | DRED replaces them with their class **before** sending, so the site never receives them |
| When does a name appear? | When that player shares the same run and chooses to show their name |
| Can I take it back? | Yes, one run or all of them, at any time. The recording and the page both go |
| How long is the recording kept? | 90 days, so we can fix reading mistakes. After that only the results stay |

## Trust and fairness

- Every run says "Reported by one player, not confirmed by the server" until a server can confirm it.
- **No rankings in the first version.** A recording is a text file, and a text file can be edited.
- Different servers or versions never appear side by side. If the version isn't known, the page says so.
- For Bezgelor, the version comes from a published list of which version ran when. For other servers it's "not known."

## Where it lives

**Settled by Jason on December 30: its own site and database, like DRED, built as an Express app.** The plugin stays in DRED.

- **Why its own site:** if run uploads break or flood, addon updates keep working, and untrusted uploads stay away from
  the signed releases. The cost is a second service to run, update, and back up.
- **Why Express fits:** DRED's own screens are TypeScript too. The reader and the map drawing become one library that runs
  in DRED and on the site, so a run looks the same in both and nothing is written twice.
- **The setup:** Node LTS, Express 5, TypeScript, PostgreSQL, and one container. Pages are made on the server, so a shared
  link opens fast and works on a phone. No page framework, because the drawing code already exists in the sample pages.
- **Sign-in:** the same one DRED uses, so players don't need a new account.
- **Uploads are treated as hostile:** a size limit, a rate limit, only known line types accepted, and every name and number
  checked again on the site. The raw recording is never shown on a page.
- **Deploying:** one command puts out a new version and one takes it back. Database changes run first and never remove
  anything the previous version still needs. Where it runs and what it costs are Jason's decision, later.

## What has to be built

| Part | Size | Note |
|---|---|---|
| Addon | Small | The test addon does the hardest part. Healing, health, and objectives are new |
| Reader and drawing | Medium | One TypeScript library for DRED and the site. The sample pages are the starting point |
| Abilities in DRED | Large | Plugins today are a signed description of screens and buttons. DRED needs reviewed abilities to read this one folder, draw a run, and send it. This needs a DRED release |
| Site | Medium | Express app: sign-in, upload, run page, compare, delete, and report |
| Maps | Small each | One drawing for each dungeon, plus its bosses |

To run it: one small web service, one database, and backups. A shared
dungeon run should be well under a megabyte once compressed. That's an estimate until step 1 measures it.

## Order of work

1. **A group run first**, in two parts. [The test plan](3-GROUP-TEST.md) has the details.
   - **With scripted players:** one real game client and four of Bezgelor's own test players, on a private world. Needs no people.
   - **With real players:** five people, at least one on Windows, once the first part works.
   - **If this fails, we stop or shrink the plan here.**
2. The addon and the reader, with recordings from step 1 as test data.
3. The plugin screen in DRED. This is already useful to players without any site.
4. The site with sharing, for a small group of testers.
5. Open to everyone, once names and deletion have been tested by someone who didn't build them.

## Later

- Runs confirmed by the server: it signs a short summary of who, where, how long, and the result.
- Merging several players' recordings of one run into a fuller picture.
- More drawn maps, picked by what players run most. Adventures, and larger groups if they come.
- **For Bezgelor:** deaths per boss, fight length, and boss abilities that never hit anyone, from shared runs only.
- Rankings, only for confirmed runs, and only within one server and version.

## Risks

| Risk | What we do about it |
|---|---|
| Asking for everyone's health costs frame rate | Measure in step 1, and ask less often |
| One player's game doesn't see the whole fight | Say so on the page. Merge recordings later |
| The chat file worries players | Say it plainly before turning it on, save only during runs, and offer to delete |
| Somebody edits a recording | No rankings, and the "not confirmed" line stays |
| Too few people share | The plugin is worth having alone. The site comes after it |
| Drawing falls behind | The health graph covers every dungeon |
| A server project changes what it sends | The reader reports what's missing instead of guessing |
