-- Each fight over time, as gzipped JSON (src/lib/curves.ts). They stay when the recording goes.
CREATE TABLE graphs (
  run_id bigint NOT NULL REFERENCES runs ON DELETE CASCADE,
  attempt int NOT NULL,
  body bytea NOT NULL,
  PRIMARY KEY (run_id, attempt)
);
