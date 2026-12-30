# FCON

FCON shows players what happened in their dungeon and expedition runs. This is its website: an Express app with a
PostgreSQL database. The plan is in [the spec](../docs/runs/2-SPEC.md). It lives in this branch until it gets a repository of its own.

## Try it

You need Node 24 or newer and Podman.

```sh
npm ci
npm run demo     # http://localhost:4680, with made-up runs and test sign-in
```

`podman rm -f fcon-demo-db` removes the demo's database.

## Test it

```sh
FCON_TEST_DATABASE=postgres://user:password@127.0.0.1:5432/postgres npm test
```

The tests create a database of their own there and drop it at the end. Without the setting, only the library is tested.

## How it's put together

| Where | What |
|---|---|
| `src/lib` | Reads a recording, works out the run, and draws it. No server or browser code, so DRED can use the same files |
| `src/lib/read.ts` | The recording format, and every rule an upload has to pass |
| `src/server` | Pages, sign-in, uploads, and the database |
| `src/client` | Draws what depends on the width of the page |
| `protocol` | How game servers stream runs to FCON, in any language. A draft: nothing receives it yet |
| `migrations` | Database changes, applied in order when the server starts |

Pages are written on the server. Without JavaScript you still get the words and the exact numbers, but no map.

## Upload

DRED sends one gzipped recording with the player's key.

```
POST /api/v1/runs?listed=1&name=1
Authorization: Bearer fcon_...
Content-Type: application/gzip
```

Without `listed=1`, only people with the link can see the run. Without `name=1`, the player's own name is cut out before
anything is stored. A recording with another player's name in it is refused. The answer has the run's `id` and `url`.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `FCON_DATABASE` | none | PostgreSQL address. Required |
| `FCON_HOST`, `FCON_PORT` | `127.0.0.1`, `4680` | Where it listens |
| `FCON_BASE_URL` | `http://localhost:4680` | Its public address. With `https`, cookies are sent over secure connections only |
| `FCON_PROXIES` | `0` | How many proxies stand in front of it |
| `FCON_OIDC_ISSUER`, `_CLIENT_ID`, `_CLIENT_SECRET`, `_LABEL` | none | The sign-in server. Its callback is `/sign-in/back` |
| `FCON_DEMO` | off | Made-up runs and test sign-in. Refuses to start if the site could be reached from outside |

## Fonts

Saira Stencil One, Saira Semi Condensed, Covered By Your Grace, and Gochi Hand, from Fontsource, under the SIL Open Font License.
