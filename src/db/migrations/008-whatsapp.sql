BEGIN;
-- Numbers that signed up for the evening message on WhatsApp. A number is sent to only after it confirmed with its code and until it opts out.
CREATE TABLE IF NOT EXISTS whatsapp_recipients (
  id bigserial PRIMARY KEY,
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('farmer','worker')),
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  -- Set only once the number has sent back its code; a row without it is waiting for confirmation.
  opted_in_at timestamptz,
  opted_out_at timestamptz,
  verify_code text,
  verify_expires_at timestamptz,
  UNIQUE (house_id, phone)
);
CREATE INDEX IF NOT EXISTS whatsapp_recipients_phone ON whatsapp_recipients(phone);
-- One row per card per recipient: the claim that keeps a message from going out twice.
CREATE TABLE IF NOT EXISTS whatsapp_sends (
  card_token text NOT NULL REFERENCES cards(token) ON DELETE CASCADE,
  recipient_id bigint NOT NULL REFERENCES whatsapp_recipients(id) ON DELETE CASCADE,
  message_id text,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_token, recipient_id)
);
-- Codes issued per house, to limit how many can be asked for in an hour.
CREATE TABLE IF NOT EXISTS whatsapp_code_requests (
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_code_requests_house ON whatsapp_code_requests(house_id, at);
COMMIT;
