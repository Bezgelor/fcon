-- The guild a player was in, in that run (the guild's `who`). When a player no longer has one, the run can leave that guild's page.
ALTER TABLE run_people ADD COLUMN guild text;
