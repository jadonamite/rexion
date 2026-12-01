BEGIN;
-- A house can be opened by its name and a 4-digit PIN; each device that opens it gets its own key.
ALTER TABLE houses ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE houses ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE houses ADD COLUMN IF NOT EXISTS pin_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS houses_slug ON houses(slug) WHERE slug IS NOT NULL;
CREATE TABLE IF NOT EXISTS house_sessions (
  token_hash text PRIMARY KEY,
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS house_sessions_house ON house_sessions(house_id);
CREATE TABLE IF NOT EXISTS house_open_attempts (
  id bigserial PRIMARY KEY,
  house_id uuid REFERENCES houses(id) ON DELETE CASCADE,
  client_hash text NOT NULL,
  ok boolean NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS house_open_attempts_house ON house_open_attempts(house_id, at);
CREATE INDEX IF NOT EXISTS house_open_attempts_client ON house_open_attempts(client_hash, at);
COMMIT;
