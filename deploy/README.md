# Running FCON on a server

FCON needs Debian with PostgreSQL, systemd, and Caddy. It can share a machine: it has a system account of its own without a login, a database only
that account can open, limits on memory and processor, and it listens on `127.0.0.1:4680` only. It can't reach other computers.

| File | What it does |
|---|---|
| `setup` | Account, database, Node, settings, and services. Once, on the server, as root |
| `release` | Puts out the committed version, checks that it answers, and otherwise goes back. `release back` returns to the version before |
| `Caddyfile` | The block to add to the server's own Caddyfile |
| `fcon.service` | The site |
| `fcon-sample.service` | A pretend server that plays made-up runs, labeled as such. Turn it off when a real one sends |

**First time**

1. Copy `deploy/` to the server and run `setup v24.x.y https://your.address`.
2. Here: `FCON_SSH="ssh root@server" deploy/release`. Then on the server: `systemctl enable fcon`.
3. Copy the server's Caddyfile, add the block, run `caddy validate`, and reload Caddy.

**A key for a game server** is shown once, and only its hash is kept:

```sh
cd /opt/fcon/current && runuser -u fcon -- env FCON_DATABASE=postgresql://fcon@%2Fvar%2Frun%2Fpostgresql/fcon /opt/fcon/node/bin/node dist/src/server/add-server.js "Realm" "Project"
```

Do it again for the same realm to replace the key. `--sample` marks a server whose runs are all made up.

**Take it off the internet:** take the block out of the Caddyfile, reload Caddy, and run `systemctl disable --now fcon-sample fcon`.

**Good to know**
- Run one FCON at a time. Runs that are going on live in its memory. After a restart it puts them together again from the database, and senders carry on by themselves.
- Everything worth a backup is in the `fcon` database.
- Addresses are secret, so don't turn on access logs for this site.
