-- Game servers that send their own runs. `issuer` is the sign-in server whose ids they use for players.
CREATE TABLE servers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  realm text NOT NULL UNIQUE,
  project text NOT NULL,
  issuer text NOT NULL,
  hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
ALTER TABLE runs ADD COLUMN server_id bigint REFERENCES servers;
ALTER TABLE runs ADD COLUMN difficulty text;
ALTER TABLE runs DROP CONSTRAINT runs_check;
ALTER TABLE runs ADD CONSTRAINT runs_from CHECK (sample OR user_id IS NOT NULL OR server_id IS NOT NULL);
-- Who was in a run a server sent. This is what puts it under "My runs". A player can take themselves out.
CREATE TABLE run_people (
  run_id text NOT NULL REFERENCES runs ON DELETE CASCADE,
  slot int NOT NULL,
  issuer text NOT NULL,
  subject text NOT NULL,
  PRIMARY KEY (run_id, slot)
);
CREATE INDEX run_people_who ON run_people (issuer, subject);
