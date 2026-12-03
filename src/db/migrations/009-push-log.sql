BEGIN;
-- One row per web push attempt: which push service answered and with what. No endpoint or keys.
CREATE TABLE IF NOT EXISTS push_send_log (
  id bigserial PRIMARY KEY,
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  role text NOT NULL,
  host text NOT NULL,
  status integer,
  error text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_send_log_house ON push_send_log(house_id, at);
COMMIT;
