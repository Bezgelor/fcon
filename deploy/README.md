# Running FCON on a server

FCON needs Debian with PostgreSQL, systemd, and Caddy. It can share a machine: it has a system account of its own without a login, a database only
that account can open, limits on memory and processor, and it listens on `127.0.0.1:4680` only. It can only reach the game servers
you name.

| File | What it does |
|---|---|
| `setup` | Account, database, Node, settings, and services. Once, on the server, as root |
| `release` | Puts out the committed version, checks that it answers, and otherwise goes back. `release back` returns to the version before |
| `Caddyfile` | The block to add to the server's own Caddyfile |
| `fcon.service` | The site |
| `fcon-sample.service` | A pretend server that plays made-up runs, labeled as such. Turn it off when there's a real one |

**First time**

1. Copy `deploy/` to the server and run `setup v24.x.y https://your.address`.
2. Here: `FCON_SSH="ssh root@server" deploy/release`. Then on the server: `systemctl enable fcon`.
3. Copy the server's Caddyfile, add the block, run `caddy validate`, and reload Caddy.

## A game server

FCON reads a server's runs from its feed ([the protocol](../protocol/README.md)). Three steps:

1. Add it. This prints the key, which goes into the game server's settings:

   ```sh
   cd /opt/fcon/current && runuser -u fcon -- env FCON_DATABASE=postgresql://fcon@%2Fvar%2Frun%2Fpostgresql/fcon /opt/fcon/node/bin/node dist/src/server/add-server.js "Realm" "Project" https://game.example/fcon/
   ```

   Do it again for the same realm to change the address. The key stays, unless you add `--new-key`. `--sample` marks a server whose runs are all made up.
2. Let FCON reach it. `fcon.service` blocks everything but this machine. Run `systemctl edit fcon` and add the game server's addresses, and the name server's if it isn't on this machine:

   ```
   [Service]
   IPAddressAllow=192.0.2.7
   ```

   Then `systemctl restart fcon`.
3. Look at `journalctl -u fcon`. FCON says once when it can't read a feed, and once when it's back. If it says nothing, all is well.

Its own site can link to pages here without asking: `https://your.address/{kind}/{id}`, where the kind is `player`, `guild`, or `run`, and the id is the one in its feed.

The key is in the `fcon` database as it is, because FCON has to show it. Whoever has it can read every run of that server, private ones too.

**Take it off the internet:** take the block out of the Caddyfile, reload Caddy, and run `systemctl disable --now fcon-sample fcon`.

**Good to know**
- Run one FCON at a time. Runs that are going on live in its memory. After a restart it puts them together again from the database and reads on from where it stopped.
- Everything worth a backup is in the `fcon` database.
- Addresses are secret, so don't turn on access logs for this site.
