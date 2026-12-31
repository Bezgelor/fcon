# FCON

FCON shows players what happened in their dungeon and expedition runs, while they're being played and afterward. This is its
website: an Express app with a PostgreSQL database. The plan is in [the spec](../docs/runs/2-SPEC.md). It lives in this branch
until it gets a repository of its own.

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
| `protocol` | How game servers stream runs to FCON, in any language. The receiver checks every event against `schema.json` |
| `src/lib/build.ts` | Turns a stream into a run, a few events at a time |
| `src/lib/play.ts` | A run at any moment, what a live page gets, and a run without names for the front page |
| `src/lib` | The rest: the sentences, the numbers, and the drawings. No server or browser code, so both use the same files |
| `src/server/live.ts` | The runs that are going on, and who's watching |
| `src/server` | Pages, the API, and the database |
| `src/server/pretend.ts` | The pretend game server. It uses the protocol like a real one |
| `src/client` | Draws what depends on the width of the page, and follows a live run |
| `migrations` | Database changes, applied in order when the server starts |
| `deploy` | [Running it on a server](deploy/README.md) |

Pages are written on the server. Without JavaScript you still get the words and the exact numbers, but no map.

## Addresses and the API

There are no accounts. A run, a player, and a guild each have a secret address, and every page has the same content as JSON.
No key is needed to read, and other websites may read it from a browser.

| Page | API |
|---|---|
| `/` | `/api/v1/runs` for the public runs, `/api/v1/now` for what the front page is playing |
| `/r/{address}` | `/api/v1/runs/{address}` |
| | `/api/v1/runs/{address}/live`: server-sent events while it's going on. `run` once, then `more`, then `over` |
| `/r/{address}/compare?with={address}` | `/api/v1/runs/{address}/compare?with={address}` |
| `/p/{address}` | `/api/v1/players/{address}` |
| `/g/{address}` | `/api/v1/guilds/{address}` |

A run's page never links to its players or guilds. Only the game server's project hands those addresses out.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `FCON_DATABASE` | none | PostgreSQL address. Required |
| `FCON_HOST`, `FCON_PORT` | `127.0.0.1`, `4680` | Where it listens |
| `FCON_BASE_URL` | `http://localhost:4680` | Its public address |
| `FCON_PROXIES` | `0` | How many proxies stand in front of it |
| `FCON_DEMO` | off | Accepts a key everybody knows. Refuses to start if the site could be reached from outside |

## Fonts

Saira Stencil One, Saira Semi Condensed, Covered By Your Grace, and Gochi Hand, from Fontsource, under the SIL Open Font License.
