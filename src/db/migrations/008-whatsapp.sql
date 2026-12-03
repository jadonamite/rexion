BEGIN;
-- Numbers that agreed to get the evening message on WhatsApp. Opting out keeps the row so a later send cannot reach it.
CREATE TABLE IF NOT EXISTS whatsapp_recipients (
  id bigserial PRIMARY KEY,
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('farmer','worker')),
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  opted_in_at timestamptz NOT NULL DEFAULT now(),
  opted_out_at timestamptz,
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
COMMIT;
