# FCON

FCON shows players what happened in their dungeon and expedition runs, while they're being played and afterward. This is its
website: an Express app with a PostgreSQL database. It reads runs from a game server's feed, and it's one client of that feed among several.
The plan is in [the spec](docs/2-SPEC.md).

## Try it

You need Node 24 or newer and Podman.

```sh
npm ci
npm run demo     # http://localhost:4680, with a pretend game server that plays made-up runs
```

It prints the addresses of a run, a player, and a guild. `SPEED=1 npm run demo` plays as slowly as a real run.
`podman rm -f fcon-demo-db` removes the demo's database.

## Test it

```sh
FCON_TEST_DATABASE=postgres://user:password@127.0.0.1:5432/postgres npm test
```

The tests create a database of their own there and drop it at the end. Without the setting, only the library is tested.

## How it's put together

| Where | What |
|---|---|
| `protocol` | How a game server offers its runs, in any language, and how a client reads them. FCON checks every event against `schema.json` |
| `src/server/feed.ts` | Reads the feeds of all servers |
| `src/lib/build.ts` | Turns events into a run, a few events at a time |
| `src/lib/play.ts` | A run at any moment, what a live page gets, and a run without names for the front page |
| `src/lib/curves.ts` | One fight over time, for its graphs |
| `src/lib/fight.ts` | One fight, blow by blow, and who does what in it |
| `src/lib` | The rest: the sentences, the numbers, and the drawings. No server or browser code, so both use the same files |
| `src/server/live.ts` | The runs that are going on, and who's watching |
| `src/server` | Pages, the API, and the database |
| `src/server/pretend.ts` | The pretend game server. Its feed is the smallest complete example of the protocol |
| `src/client` | Draws what depends on the width of the page, and follows a live run |
| `migrations` | Database changes, applied in order when the server starts |
| `deploy` | [Running it on a server](deploy/README.md) |

Pages are written on the server. Without JavaScript you still get the words and the exact numbers, but no map.

## Addresses and the API

There are no accounts. A run, a player, and a guild each have a secret address, made from the random id in the game server's feed, and every page has the same content as JSON.
No key is needed to read, and other websites may read it from a browser.

| Page | API |
|---|---|
| `/` | `/api/v1/runs` for the public runs, `/api/v1/now` for what the front page is playing |
| `/release-notes` | `/api/v1/release-notes`, from `CHANGELOG.md` |
| `/run/{id}` | `/api/v1/runs/{id}` |
| | `/api/v1/runs/{id}/live`: server-sent events while it's going on. `run` once, then `more` and `beats`, then `over` |
| `/run/{id}?sum=won` | `/api/v1/runs/{id}/totals?sum=won`: attempts added up. `sum` is `all`, `won`, or `failed`, and `boss` narrows it to one, counted from 1 |
| | `/api/v1/runs/{id}/fights/{number}`: one finished fight, blow by blow |
| `/run/{id}?attempt=2&show=healing&player=1&from=20&to=40` | `/api/v1/runs/{id}/graphs/{number}`: one fight over time, for each player and ability. Each list has one number for every `step` seconds, from the pull on |
| `/run/{id}/events?attempt=2` | `/api/v1/runs/{id}/events?attempt=2`: everything that happened, 200 at a time. Narrow it with `player`, `kind`, `ability`, `from`, and `to` |
| `/run/{id}/compare?with={id}` | `/api/v1/runs/{id}/compare?with={id}` |
| `/player/{id}` | `/api/v1/players/{id}` |
| `/guild/{id}` | `/api/v1/guilds/{id}` |

A run's page never links to its players or guilds. Only the game server's project hands those addresses out.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `FCON_DATABASE` | none | PostgreSQL address. Required |
| `FCON_HOST`, `FCON_PORT` | `127.0.0.1`, `4680` | Where it listens |
| `FCON_BASE_URL` | `http://localhost:4680` | Its public address |
| `FCON_PROXIES` | `0` | How many proxies stand in front of it |
| `FCON_DEMO` | off | Reads the pretend server, with a key everybody knows. Refuses to start if the site could be reached from outside |

Game servers aren't settings. They're in the database: [adding one](deploy/README.md#a-game-server).

## License

[BSD-3-Clause](LICENSE): use it, change it, and run it for your own server.

The fonts have their own license: Saira Stencil One, Saira Semi Condensed, Covered By Your Grace, and Gochi Hand, from Fontsource, under the [SIL Open Font License](public/fonts/OFL.txt).
