-- FCON reads runs from a game server's feed (protocol/README.md). `feed` is its address, and `place` the number of the last line that's kept here.
-- The same key opens the feed and lets that server ask FCON for addresses. We have to show it, so unlike `hash` it's kept as it is.
ALTER TABLE servers ADD COLUMN feed text, ADD COLUMN key text, ADD COLUMN place bigint NOT NULL DEFAULT 0;
