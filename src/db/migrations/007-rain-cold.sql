BEGIN;
-- Night low and rain from each forecast, and which rain or cold warnings a house wants.
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS temp_min_c double precision;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS rain boolean;
ALTER TABLE houses ADD COLUMN IF NOT EXISTS rain_on boolean NOT NULL DEFAULT false;
ALTER TABLE houses ADD COLUMN IF NOT EXISTS cold_below_c double precision CHECK (cold_below_c IS NULL OR cold_below_c BETWEEN 0 AND 40);
-- Rain and cold conditions that fired on a run: {"rain":"both"|"one","cold":"both"|"one"}.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS conditions jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMIT;
