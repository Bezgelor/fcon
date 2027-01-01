-- Results that can be put in order (src/lib/marks.ts), worked out once when a run is over. `slot` is -1 for the whole group.
-- Rankings join these with `runs`, so a run that's no longer public leaves them at once.
CREATE TABLE marks (
  run_id bigint NOT NULL REFERENCES runs ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('run', 'deaths', 'kill', 'damage', 'healing')),
  attempt int NOT NULL DEFAULT -1,
  slot int NOT NULL DEFAULT -1,
  boss text NOT NULL DEFAULT '',
  cls text,
  value double precision NOT NULL,
  -- Decides between two with the same value. Less is better.
  tie double precision NOT NULL DEFAULT 0,
  PRIMARY KEY (run_id, kind, attempt, slot)
);
CREATE INDEX marks_board ON marks (boss, kind);
-- `marked`: by which version of the rules, 0 for not yet. `team`: the same for two runs of the same people, empty when somebody has no id.
-- `words`: the names behind the ids in the recording, so a part of it can be read without the rest.
ALTER TABLE runs ADD COLUMN marked int NOT NULL DEFAULT 0, ADD COLUMN team text, ADD COLUMN words jsonb;
CREATE INDEX runs_unmarked ON runs (id) WHERE marked = 0 AND state <> 'live';
-- The time a batch covers, in milliseconds from the start of the run. Empty for batches from before this.
ALTER TABLE batches ADD COLUMN t0 bigint, ADD COLUMN t1 bigint;
