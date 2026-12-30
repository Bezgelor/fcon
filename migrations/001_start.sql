CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL,
  subject text NOT NULL,
  label text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, subject)
);
CREATE TABLE sessions (
  hash bytea PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE upload_keys (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
-- Which version a server ran, and when. A run whose realm and time aren't in here has no known version.
CREATE TABLE realm_versions (
  realm text NOT NULL,
  project text NOT NULL,
  version text NOT NULL,
  from_at timestamptz NOT NULL,
  to_at timestamptz,
  PRIMARY KEY (realm, from_at)
);
CREATE TABLE runs (
  id text PRIMARY KEY,
  user_id bigint REFERENCES users ON DELETE CASCADE,
  sample boolean NOT NULL DEFAULT false,
  listed boolean NOT NULL DEFAULT false,
  place text NOT NULL,
  players int NOT NULL,
  realm text NOT NULL,
  project text,
  version text,
  started_at timestamptz NOT NULL,
  digest bytea NOT NULL,
  -- The run as the reader worked it out (src/lib/types.ts).
  run jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sample OR user_id IS NOT NULL),
  UNIQUE NULLS NOT DISTINCT (user_id, digest)
);
CREATE INDEX runs_listed ON runs (started_at DESC) WHERE listed;
CREATE INDEX runs_alike ON runs (place, players, project, version, started_at DESC);
-- What was uploaded, gzipped. Kept for 90 days so reading mistakes can be fixed.
CREATE TABLE recordings (
  run_id text PRIMARY KEY REFERENCES runs ON DELETE CASCADE,
  body bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id text NOT NULL REFERENCES runs ON DELETE CASCADE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
