# Release notes

## 0.14.0 (January 2, 2027)

Moments of Opportunity and interrupt armor

- The graphs of a fight mark when the boss was open after somebody stopped its cast, and choosing a time jumps to that moment. A new line shows the boss's interrupt armor, which the group has to break first.
- The exact numbers show who opened each moment, how much damage the group did to the boss in it, what every player did inside and outside the moments, and who broke the armor.
- "Everything that happened" has interrupt armor as a choice, and the downloads have all of it.
- So far only the made-up runs have this. A game server has to send it, and the protocol now says how.

## 0.13.0 (January 2, 2027)

Who had which buff, and when

- The graphs of a fight have two new views, Buffs and Debuffs. For the group they show how many players had each one, and for the boss when it was on. Choose a buff to see who had it, or a player to see everything on them and everything they gave to others.
- The exact numbers show for how much of the fight each player had each buff, who kept up which debuff on the boss, and who dispelled what.
- "Everything that happened" lists them too: each time one landed, was renewed, ran out, or was taken off. The same is in the downloads.
- So far only the made-up runs have buffs. A game server has to send them, and the protocol now says how.

## 0.12.0 (January 1, 2027)

Before the group gave up

- After a few deaths, most groups give up, and what they do then says little. Added-up attempts can now end at the first, second, or third death, and the graphs jump to the same moments with one click.
- The exact numbers show how much of each fight a player was active. Runs from the last 90 days get this as well.

## 0.11.0 (January 1, 2027)

How your class does, and who came along

- Each boss in the rankings shows the classes beside each other: where the middle player is, where half of them are, and who did best. Healers and everyone else are counted apart, and a class needs five players to be there.
- A guild's page shows who came to each of its last twelve runs.

## 0.10.0 (January 1, 2027)

Two side by side

- Any two attempts of a run can stand side by side, and so can any two players: who did how much, with which abilities, and what hit them.
- Both are drawn over time on one scale, from the pull on, so you can see where one attempt fell behind the other.
- The link is below each attempt. In the graphs, choose a player's name first, and a link there puts somebody else beside them.

## 0.9.0 (January 1, 2027)

Take the numbers with you

- Every page with numbers has "Download or copy these numbers" at its bottom: all of it as JSON, each table as a CSV file for a spreadsheet, or the whole page as text to paste somewhere else.
- A run has one file with every single event, as long as its recording is kept.
- "Data for other tools" explains every address, table, and field, for people and for programs (`/llms.txt`, `/api/v1`, and `/openapi.json`).
- The data itself changed: names stand beside the numbers, players and attempts count from 1, field names say what they mean and in which unit, and each answer starts with a summary. Whoever read the old format has to adapt.

## 0.8.1 (January 1, 2027)

Graphs for older runs

- Runs from before the last update get their graphs as well. Working them out had stopped early.

## 0.8.0 (January 1, 2027)

See when it happened

- Each attempt has graphs over time: damage, healing, and damage taken, with a line for every player, the boss's health, and a cross for every death.
- Choose a player's name to see the same for each of their abilities, or for everything that hit them.
- Drag across the lines to look at one part of the fight. The numbers beside them are for that part only, one link leads to everything that happened in it, and the page's address brings others to the same spot.
- The graphs grow while a fight is going on. Runs from the last 90 days have them, too.

## 0.7.0 (January 1, 2027)

See where the damage and healing went

- The exact numbers show how much each player did to each enemy, and how much of it was on the boss, once a fight has more than one enemy.
- "Who healed whom" shows where each player's healing went, and how much of it was too much. World bosses don't have this list: too many people are there.
- Attempts can be added up: all of them, only the won ones, or only the failed ones, for every boss or just one.
- Abilities show their average, how often they hit more than once, and how often they missed, when your server sends that.
- Runs from the last 90 days get the new numbers as well.

## 0.6.4 (January 1, 2027)

No more frozen fights

- If a game server stops sending in the middle of a fight, the front page moves on to another fight after 30 seconds. It used to stand still for up to five minutes.

## 0.6.3 (January 1, 2027)

There's always a fight on the front page

- While a live group walks to its next boss, the front page plays an earlier fight and comes back for the next live one. It used to show an empty map for minutes. The live run is still in the list below.

## 0.6.2 (January 1, 2027)

More fits on your screen

- On computers, everything is about 15% smaller, so a whole fight fits on more screens. Phones and narrow windows stay as they were.
- The top of each page is lower, so the fight starts higher up.

## 0.6.1 (January 1, 2027)

Know which version you're looking at

- The bottom of every page shows FCON's version and links to these release notes and to FCON on GitHub. Other sites can read the notes as JSON, too.

## 0.6.0 (January 1, 2027)

Watch the fight, and see who's best

- Watch the fight itself: while a boss fight is on, the front page and the run's page show the boss, everyone fighting it, and every blow, heal, and death as it lands. The boss empties as its health drops. Older fights have a "Watch this fight" button, and you can drag back to any moment.
- Damage and healing stand side by side, for each second over the last ten, with a star on whoever leads. A rope between them shows whether healing keeps up with the damage coming in.
- Everyone has a sign for tank, healer, or damage, and their class under their name. If your server doesn't send roles, FCON goes by what each player does, and the sign says so when you point at it.
- Pick a player to follow only them. In a big crowd, the twelve who do the most are drawn, and the rest stand behind them.
- Rankings are here: the fastest runs, the fewest deaths, and the fastest win over each boss, plus damage and healing per second for each boss and class. Only public runs count, every group and player is listed once with their best, and results are only ranked against others from the same server, version, place, difficulty, and group size. World bosses aren't ranked.
- Your character page shows your own bests for each boss: wins, fastest win, and best and usual damage and healing. Once there are five others of your class to compare with, it also shows how many you're ahead of. Only your page shows that.
- Every run has a list of everything that happened, which you can narrow down by attempt, player, ability, and kind. Each death links to what came in its last ten seconds, with health.
- Interrupts are counted for each attempt when your server sends them.
- Boss attempts can show items, quantities, and recipients when your server sends them. Each stack appears once, even when the roll finishes later.
- The front page follows public runs live and favors boss fights. Between runs it replays a recent copy with replacement names and IDs, starting at the first pull. A sample fills in when no copy is available.
- Privacy changes apply to future runs only. Each run keeps the names and guilds the server sent for it. Your character page can still link runs under different names.

## 0.5.0 (December 31, 2026)

Addresses your server can link to

- The page of a run, a player, or a guild has the ID from your server's feed as its address, so your server's own site can link you straight to it.

## 0.4.0 (December 30, 2026)

The first version online

- Every run gets a hand-drawn map with each attempt, each death, and what caused it, plus how the group held up, who did what, and a comparison with another run. It fills in while the run is being played.
- Players and guilds have pages of their own, and every page with runs is there as JSON.
- FCON shows names as your server sends them. Until a server sends its runs, every run here is a made-up sample.
