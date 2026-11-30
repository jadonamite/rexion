BEGIN;
-- Observation buys are Rexion's own cost: no operator or run, bounded by the wallet budget only.
ALTER TABLE reservations ALTER COLUMN operator_id DROP NOT NULL;
ALTER TABLE reservations ALTER COLUMN run_id DROP NOT NULL;
ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservations_owner_pair;
ALTER TABLE reservations ADD CONSTRAINT reservations_owner_pair CHECK ((operator_id IS NULL) = (run_id IS NULL));
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS obs_kind text CHECK (obs_kind IN ('station','reanalysis'));
CREATE INDEX IF NOT EXISTS purchases_observation ON purchases(kind, town, target_date) WHERE kind = 'observation';
ALTER TABLE grades DROP CONSTRAINT IF EXISTS grades_verdict_check;
ALTER TABLE grades ADD CONSTRAINT grades_verdict_check CHECK (verdict IN ('hit','miss','false_alarm','correct_quiet','manual_check'));
ALTER TABLE grades ADD COLUMN IF NOT EXISTS graded_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION reserve_observation(p_amount bigint) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE wallet wallet_budget; v_wallet bigint; v_id uuid;
BEGIN
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Invalid reservation amount'; END IF;
  SELECT * INTO STRICT wallet FROM wallet_budget WHERE id FOR UPDATE;
  SELECT COALESCE(SUM(CASE WHEN state = 'settled' THEN actual_usdc ELSE amount_usdc END),0)
    INTO v_wallet FROM reservations WHERE state = 'reserved' OR (state = 'settled' AND budget_date = (now() AT TIME ZONE 'Africa/Lagos')::date);
  IF v_wallet + p_amount > wallet.cap_day_usdc THEN RETURN NULL; END IF;
  INSERT INTO reservations(amount_usdc) VALUES(p_amount) RETURNING id INTO v_id;
  RETURN v_id;
END $$;
COMMIT;
