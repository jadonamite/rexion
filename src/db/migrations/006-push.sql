BEGIN;
-- Phones that asked to be told about a house: the farmer's (house key) or a worker's (card link).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id bigserial PRIMARY KEY,
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('farmer','worker')),
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (house_id, role, endpoint)
);
CREATE INDEX IF NOT EXISTS push_subscriptions_house ON push_subscriptions(house_id);
COMMIT;
