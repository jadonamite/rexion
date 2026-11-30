BEGIN;
-- One row: the shared agent wallet's daily budget, across every operator.
CREATE TABLE IF NOT EXISTS wallet_budget (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  cap_day_usdc bigint NOT NULL CHECK (cap_day_usdc > 0)
);
INSERT INTO wallet_budget(id,cap_day_usdc) VALUES(true,2000000) ON CONFLICT (id) DO NOTHING;

-- Anonymous house creation log; client_hash is a keyed daily hash of the network address.
CREATE TABLE IF NOT EXISTS house_creations (
  id bigserial PRIMARY KEY,
  client_hash text NOT NULL CHECK (length(client_hash) = 64),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS house_creations_client ON house_creations(client_hash, created_at);

CREATE OR REPLACE FUNCTION reserve_spend(p_run uuid, p_amount bigint) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE owner operators; wallet wallet_budget; v_operator uuid; v_day bigint; v_wallet bigint; v_run bigint; v_id uuid;
BEGIN
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Invalid reservation amount'; END IF;
  SELECT h.operator_id INTO STRICT v_operator FROM runs r JOIN houses h ON h.id = r.house_id WHERE r.id = p_run AND r.status = 'incomplete';
  -- Lock order: wallet, then operator. settle and release take the same order.
  SELECT * INTO STRICT wallet FROM wallet_budget WHERE id FOR UPDATE;
  SELECT * INTO STRICT owner FROM operators WHERE id = v_operator FOR UPDATE;
  SELECT COALESCE(SUM(CASE WHEN state = 'settled' THEN actual_usdc ELSE amount_usdc END),0)
    INTO v_wallet FROM reservations WHERE state = 'reserved' OR (state = 'settled' AND budget_date = (now() AT TIME ZONE 'Africa/Lagos')::date);
  SELECT COALESCE(SUM(CASE WHEN state = 'settled' THEN actual_usdc ELSE amount_usdc END),0)
    INTO v_day FROM reservations WHERE operator_id = owner.id AND (state = 'reserved' OR (state = 'settled' AND budget_date = (now() AT TIME ZONE 'Africa/Lagos')::date));
  SELECT COALESCE(SUM(CASE WHEN state = 'settled' THEN actual_usdc ELSE amount_usdc END),0)
    INTO v_run FROM reservations WHERE run_id = p_run AND state IN ('reserved','settled');
  IF v_wallet + p_amount > wallet.cap_day_usdc OR v_day + p_amount > owner.cap_day_usdc OR v_run + p_amount > owner.cap_run_usdc THEN RETURN NULL; END IF;
  INSERT INTO reservations(operator_id,run_id,amount_usdc) VALUES(owner.id,p_run,p_amount) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION settle_spend(p_id uuid, p_actual bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_operator uuid; v_res reservations;
BEGIN
  SELECT operator_id INTO STRICT v_operator FROM reservations WHERE id = p_id;
  PERFORM id FROM wallet_budget WHERE id FOR UPDATE;
  PERFORM id FROM operators WHERE id = v_operator FOR UPDATE;
  SELECT * INTO STRICT v_res FROM reservations WHERE id = p_id FOR UPDATE;
  IF p_actual IS NULL OR p_actual < 0 OR p_actual > v_res.amount_usdc THEN RAISE EXCEPTION 'Invalid settlement'; END IF;
  IF v_res.state = 'settled' AND v_res.actual_usdc = p_actual THEN RETURN; END IF;
  IF v_res.state <> 'reserved' THEN RAISE EXCEPTION 'Reservation already finalized'; END IF;
  UPDATE reservations SET state = 'settled', actual_usdc = p_actual, budget_date = (now() AT TIME ZONE 'Africa/Lagos')::date WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION release_spend(p_id uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_operator uuid;
BEGIN
  SELECT operator_id INTO STRICT v_operator FROM reservations WHERE id = p_id;
  PERFORM id FROM wallet_budget WHERE id FOR UPDATE;
  PERFORM id FROM operators WHERE id = v_operator FOR UPDATE;
  UPDATE reservations SET state = 'released' WHERE id = p_id AND state = 'reserved';
END $$;

-- Raises 'house_creation_throttled' so the caller's transaction rolls back.
CREATE OR REPLACE FUNCTION record_house_creation(p_client text, p_per_client integer, p_global integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_client integer; v_global integer; v_since timestamptz := now() - interval '24 hours';
BEGIN
  PERFORM id FROM wallet_budget WHERE id FOR UPDATE;
  DELETE FROM house_creations WHERE created_at < now() - interval '48 hours';
  SELECT COUNT(*) INTO v_global FROM house_creations WHERE created_at >= v_since;
  SELECT COUNT(*) INTO v_client FROM house_creations WHERE client_hash = p_client AND created_at >= v_since;
  IF v_client >= p_per_client OR v_global >= p_global THEN RAISE EXCEPTION 'house_creation_throttled'; END IF;
  INSERT INTO house_creations(client_hash) VALUES(p_client);
END $$;
COMMIT;
