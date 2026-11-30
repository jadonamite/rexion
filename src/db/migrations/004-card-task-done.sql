BEGIN;
-- Jobs a worker has ticked on a card, one row per done job.
CREATE TABLE IF NOT EXISTS card_task_done (
  card_token text NOT NULL REFERENCES cards(token) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position BETWEEN 0 AND 19),
  done_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_token, position)
);
COMMIT;
