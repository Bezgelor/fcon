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
| `src/server/guide.ts` | What the data means. The guide, the downloads, and the OpenAPI description come from it |
| `src/server` | Pages, the API, and the database |
| `src/server/pretend.ts` | The pretend game server. Its feed is the smallest complete example of the protocol |
| `src/client` | Draws what depends on the width of the page, and follows a live run |
| `migrations` | Database changes, applied in order when the server starts |
| `deploy` | [Running it on a server](deploy/README.md) |

Pages are written on the server. Without JavaScript you still get the words and the exact numbers, but no map.

## Addresses and the API

There are no accounts. A run, a player, and a guild each have a secret address, made from the random id in the game server's feed, and every page has the same content as JSON.
No key is needed to read, and other websites may read it from a browser. Put `/api/v1` in front of a page's path and use the plural: `/run/{id}` is `/api/v1/runs/{id}`.

Every address, parameter, list, and field is described in `src/server/guide.ts`, and FCON shows that as a page (`/data`), as text (`/llms.txt`), as JSON (`/api/v1`), and as an OpenAPI description (`/openapi.json`).
A test checks that no page and no field is missing there.

Two kinds of addresses belong to FCON's own pages and can change at any time: `/page/…`, and `/api/v1/runs/{id}/live`, the stream that live pages draw from.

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
