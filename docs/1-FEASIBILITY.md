# Can it work at all?

**Design note, 30 December 2026. Working title only.**

**Yes, with a small addon.** The original client (1.7.8.16042) writes no structured combat log by itself.
It does have two ways to get an addon's data onto the disk, and DRED can read both.

Each line says how sure we are: **Seen** (a test addon did it in the running client), **Proven** (read in the
client's code or its own files), **Likely** (strong signs, not seen running), or **Unknown**.

The test ran on 30 December 2026 on a local NexusForever world, with the original client on Linux through Proton: one
level 1 character, four sessions, and one fight against a yeti, which the yeti won. It has not run on Windows, on a
Bezgelor server, or in a group yet. The addon is in [probe](probe/RunProbe/RunProbe.lua), a few recorded lines are in
[sample.txt](probe/sample.txt).

## Where the data comes from

The server sends combat events, the client hands them to addons, and an addon has to write them down.

| | Route A: the chat file | Route B: addon save data |
|---|---|---|
| What it is | The client's own "save chat to a file" setting (`chat.saveLog`), off by default. Any line an addon posts to a chat channel is written too | The table an addon returns from `OnSave` |
| Where | `Documents\NCSOFT\WildStar\ChatLogs\Chat <date> <time>.txt`, a new file each time the setting is turned on (**Seen**) | `%APPDATA%\NCSOFT\WildStar\AddonSaveData\...` (**Seen**) |
| When it reaches the disk | About one second after a line is posted (**Proven**) | At logout and at an interface reload (**Seen**), at exit (**Likely**) |
| If the game crashes | The last second is lost | Everything since the last save is lost (**Likely**) |
| Can DRED read it during play? | On Windows, not while the file is open: the client opens it for itself alone, and a second Windows program was refused (**Seen**). The addon can turn the setting off and on after a fight, which closes the file and starts a new one that others can read (**Seen**) | Only after the save |
| Limits | 499 characters a line on every channel tried but Command, which took 1,031 (**Seen**) | Size limit **Unknown** |
| Catch | **The same file also gets the player's chat.** Say is **Seen**, whispers are **Likely**. It also gets the text of the game's own combat log (**Seen**) | A reload interrupts play |

**Recommendation: route A, one file per fight, with route B as the fallback.** The addon posts short marked lines.
DRED reads only those lines and never stores, shows, or uploads anything else from the file. The player must be told
that turning this on makes the game save chat to their own computer, and DRED should offer to delete the files it
caused after reading them.

**Speed is no problem so far (Seen).** The addon wrote up to 800 lines a second. All 4,269 lines of the first session
arrived, in order, with none missing or doubled, and the slowest frame took as long at 800 lines a second as at 25
(37 ms). That was one player alone in the world. A full group with other addons still has to be measured.

**The chat window can stay clean (Proven, not yet tried in play).** The game's main chat tab leaves out the Combat
channel, which goes to the separate Combat tab. The test used the Debug channel, and that did fill the main tab. So the
real addon should post on Combat. A player who has changed the chat tabs may see it differently.

**A fallback without any addon (Seen).** With the setting on, the game writes its own combat log into the file as
sentences: who used what on whom, for how much. It's in the player's language and has no unit numbers, so two monsters
with the same name can't be told apart. Good enough for simple totals, not for comparing runs.

The original site's logger used route B: its addon page says it writes to the addon's save file, which a separate
uploader then read. That site refuses automatic reading, so nothing here comes from its pages directly.

## What it holds

**Proven, from the client's combat addon and function list:**

- Damage: who, whom, ability, amount, type, shield, absorbed, glancing, overkill, critical, over time, killing blow
- Healing: amount, overhealing, absorbed. Life steal and transfers
- Crowd control, interrupt armor removed, interrupts, deflects, immunity, dispels
- Deaths (**Seen**: who died, not the killer, so the killer comes from the hits just before), falling damage, resurrections, pets with their owner
- Around the fight: positions, health, shields, casts, buffs, group members, class, level, zone, and the objectives of
  dungeons and expeditions. These are not in the events. The addon has to ask for them a few times a second

## What is missing

| Gap | State |
|---|---|
| Boss phases | No such event. They must be worked out from casts, health, boss speech, and objectives |
| Fights the player was too far away to see | Not sent to that player. One log is one person's view |
| Positions | Available only by asking repeatedly, so a replay is coarse. Cost in frame rate **Unknown** |
| Kinds of event | It depends on the server, not only on the client. See below |

**What each server sends** (read in each project's code, and tried where it says so):

- **Bezgelor** sends damage, multi-hits, healing, life steal, transference, absorption, crowd control, deflects,
  immunity, and falling damage. It sends no separate event for an interrupt, a dispel, or a resurrection. For deaths see
  the next point. Not yet tried with the test addon.
- **NexusForever** works better than its code suggests (**Seen**). It sends only a few combat events itself, but the
  client makes damage events from the ability results: caster, target, ability, amount, raw amount, and shield. One fight
  gave 71 damage events, 2 deflects, and 1 death. The death didn't come from a combat event of the server's either, so
  Bezgelor should give it too (**Likely**). Healing wasn't tested.
- Hits can still arrive after the death. The reader has to allow for that.

## Which server, and which version?

- **Server name: Seen.** The client tells addons the name of the realm. The server's owner chooses that name, so it is a label, not proof.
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

1. The same test on Windows and against a Bezgelor server.
2. A real group fight: lines a second, frame rate, and how much of the group's fighting one player's client is told.
3. Whispers in the file (needs a second player). Until then, treat them as if they are in it.
4. Healing, interrupts, and falling damage as events.
5. How often positions can be asked for without costing frames.
