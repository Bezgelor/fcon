-- A page's address is the id the game server has for it (src/server/db.ts, `pageAddress`). Until now it was a random one of ours.
-- `address` stays a column of its own: two servers may send the same id, and later a page can get another address.
UPDATE people p SET address = who WHERE NOT EXISTS (SELECT 1 FROM people o WHERE o.who = p.who AND o.id < p.id);
UPDATE guilds g SET address = who WHERE NOT EXISTS (SELECT 1 FROM guilds o WHERE o.who = g.who AND o.id < g.id);
UPDATE runs r SET address = key::text WHERE NOT EXISTS (SELECT 1 FROM runs o WHERE o.key = r.key AND o.id < r.id);
