-- Game servers that may send runs. Only the hash of a key is kept.
CREATE TABLE servers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  realm text NOT NULL UNIQUE,
  project text NOT NULL,
  hash bytea NOT NULL UNIQUE,
  -- Everything from it is made up, and every page says so.
  sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
-- `who` is the server's own lasting id. `address` is the secret part of the page's URL, so it can be replaced without losing a run.
CREATE TABLE people (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  server_id bigint NOT NULL REFERENCES servers,
  who text NOT NULL,
  address text NOT NULL UNIQUE,
  UNIQUE (server_id, who)
);
CREATE TABLE guilds (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  server_id bigint NOT NULL REFERENCES servers,
  who text NOT NULL,
  name text,
  address text NOT NULL UNIQUE,
  UNIQUE (server_id, who)
);
CREATE TABLE runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  server_id bigint NOT NULL REFERENCES servers,
  -- The id the server made up for this run.
  key uuid NOT NULL,
  address text NOT NULL UNIQUE,
  public boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'live' CHECK (state IN ('live', 'over', 'cut')),
  -- The batch we're waiting for.
  next int NOT NULL DEFAULT 0,
  place text NOT NULL,
  players int NOT NULL,
  version text NOT NULL,
  difficulty text NOT NULL,
  started_at timestamptz NOT NULL,
  last_at timestamptz NOT NULL DEFAULT now(),
  -- The run as src/lib/build.ts worked it out. Empty while it's live: then it's in memory, and can be rebuilt from the batches.
  run jsonb,
  CHECK (state = 'live' OR run IS NOT NULL),
  UNIQUE (server_id, key)
);
CREATE INDEX runs_public ON runs (started_at DESC) WHERE public;
CREATE INDEX runs_live ON runs (last_at) WHERE state = 'live';
CREATE INDEX runs_alike ON runs (server_id, place, players, version, difficulty) WHERE public;
CREATE TABLE run_people (
  run_id bigint NOT NULL REFERENCES runs ON DELETE CASCADE,
  slot int NOT NULL,
  person_id bigint NOT NULL REFERENCES people ON DELETE CASCADE,
  PRIMARY KEY (run_id, slot)
);
CREATE INDEX run_people_person ON run_people (person_id);
-- Runs where more than half the group is from the guild.
CREATE TABLE run_guilds (
  run_id bigint NOT NULL REFERENCES runs ON DELETE CASCADE,
  guild_id bigint NOT NULL REFERENCES guilds ON DELETE CASCADE,
  PRIMARY KEY (run_id, guild_id)
);
CREATE INDEX run_guilds_guild ON run_guilds (guild_id);
-- The stream as it arrived, gzipped. Kept for 90 days, so mistakes in reading it can be fixed.
CREATE TABLE batches (
  run_id bigint NOT NULL REFERENCES runs ON DELETE CASCADE,
  n int NOT NULL,
  body bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, n)
);
CREATE INDEX batches_created ON batches (created_at);
