# Can it work at all?

**Design note, 30 December 2026. Working title only.**

**Yes, with a small addon.** The original client (1.7.8.16042) writes no structured combat log by itself.
It does have two ways to get an addon's data onto the disk, and DRED can read both.

Each line says how sure we are: **Proven** (read in the client's code or its own files), **Likely** (strong
signs, not yet seen running), or **Unknown**. Nothing here has been tried in a running client yet.

## Where the data comes from

The server sends combat events, the client hands them to addons, and an addon has to write them down.

| | Route A: the chat file | Route B: addon save data |
|---|---|---|
| What it is | The client's own "save chat to a file" setting (`chat.saveLog`), off by default. Any line an addon posts to a chat channel is written too | The table an addon returns from `OnSave` |
| Where | `Documents\NCSOFT\WildStar\ChatLogs\Chat <date> <time>.txt`, a new file each time the setting is turned on (**Proven**) | `%APPDATA%\NCSOFT\WildStar\AddonSaveData\...` (**Proven**, DRED reads it already) |
| When it reaches the disk | About one second after a line is posted (**Proven**) | At logout, exit, or an interface reload (**Likely**) |
| If the game crashes | The last second is lost | Everything since the last save is lost (**Likely**) |
| Can DRED read it during play? | On Windows, not while the file is open: the client opens it for itself alone (**Proven**). The addon can turn the setting off and on after a fight, which closes the file and starts a new one (**Likely**) | Only after the save |
| Limits | 499 characters a line on most channels (**Proven**) | Size limit **Unknown** |
| Catch | **The same file also gets the player's chat, whispers included** (**Likely**) | A reload interrupts play |

**Recommendation: route A, one file per fight, with route B as the fallback.** The addon posts short marked lines.
DRED reads only those lines and never stores, shows, or uploads anything else from the file. The player must be told
that turning this on makes the game save chat to their own computer, and DRED should offer to delete the files it
caused after reading them.

The original site's logger used route B: its addon page says it writes to the addon's save file, which a separate
uploader then read. That site refuses automatic reading, so nothing here comes from its pages directly.

## What it holds

**Proven, from the client's combat addon and function list:**

- Damage: who, whom, ability, amount, type, shield, absorbed, glancing, overkill, critical, over time, killing blow
- Healing: amount, overhealing, absorbed. Life steal and transfers
- Crowd control, interrupt armor removed, interrupts, deflects, immunity, dispels
- Deaths, falling damage, resurrections, pets with their owner
- Around the fight: positions, health, shields, casts, buffs, group members, class, level, zone, and the objectives of
  dungeons and expeditions. These are not in the events. The addon has to ask for them a few times a second

## What is missing

| Gap | State |
|---|---|
| Boss phases | No such event. They must be worked out from casts, health, boss speech, and objectives |
| Fights the player was too far away to see | Not sent to that player. One log is one person's view |
| Positions | Available only by asking repeatedly, so a replay is coarse. Cost in frame rate **Unknown** |
| Kinds of event | It depends on the server, not only on the client. See below |

**What each server sends** (read in each project's code):

- **Bezgelor** sends damage, multi-hits, healing, life steal, transference, absorption, crowd control, deflects,
  immunity, and falling damage. It sends no separate event for a death, an interrupt, a dispel, or a resurrection.
  A death is still visible through the killing-blow mark on the hit.
- **NexusForever**, in the revision DRED tested, sends deflects, crowd control and its breaks, and changes to interrupt
  armor. I found no damage or healing event being built, although both kinds are defined. Whether the client raises them
  from its other messages is **Unknown**. Until that is tested, promise nothing for NexusForever.

## Which server, and which version?

- **Server name: Proven.** The client tells addons the name of the realm. The server's owner chooses that name, so it is a label, not proof.
- **Version: not available today.** The version the client reports to addons is its own (16042). No server version is in it.
- **How to know it reliably**, weakest first:
  1. The player picks it. Easy, and easy to get wrong.
  2. DRED or the site looks up "which version ran at that time" from a list the server publishes. No client work.
  3. The server announces name, version, and a run number to the addon at login and at the start of a run.
  4. The server signs a short summary of the run (who, where, how long, result). This is the only way a run can be
     called confirmed. Bezgelor already records boss pulls, wipes, defeats, and completed runs, so it has the facts.
- Start with 2 for Bezgelor, plan 3 and 4. For any other server show "version not known", and never compare across versions as if equal.

## How far can a log be trusted?

A log is a text file on the player's computer and can be edited. Two players' logs of the same run make a forgery harder.
Only the server can confirm. Unconfirmed runs are fine for learning, not for rankings.

## What DRED's plugins can't do yet

The host has fixed screens and typed operations. It needs new, reviewed abilities to: read one named folder, install and
update the companion addon with the plugin, draw stats and charts, and upload with consent. The addon and the plugin
are separate packages, and plugins can't have dependencies in the present version.

## What still has to be proven

One throwaway addon and one short fight on Windows would answer:

1. Do an addon's lines arrive in the file, and does turning the setting off and on work from an addon?
2. Are whispers written to the same file?
3. How many lines a second can it take in a five-player fight without a stutter?
4. Is there a channel that stays out of the player's chat window?
