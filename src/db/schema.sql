CREATE TABLE operators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text,
  email text,
  cap_run_usdc bigint NOT NULL CHECK (cap_run_usdc > 0),
  cap_day_usdc bigint NOT NULL CHECK (cap_day_usdc >= cap_run_usdc),
  age_ok boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE houses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES operators(id),
  edit_token_hash text NOT NULL UNIQUE CHECK (length(edit_token_hash) = 64),
  town text NOT NULL,
  house_type text NOT NULL,
  threshold_c double precision NOT NULL CHECK (threshold_c BETWEEN 0 AND 60),
  margin_c double precision NOT NULL DEFAULT 3 CHECK (margin_c >= 0 AND margin_c <= 20),
  lead_hours double precision NOT NULL CHECK (lead_hours >= 0 AND lead_hours <= 48),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), house_id uuid NOT NULL REFERENCES houses(id),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 200),
  deadline_local time NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  metadata jsonb NOT NULL DEFAULT '{"origin":"custom","templateId":null,"sourceIds":[],"sources":[],"condition":null,"guidance":null,"sourceNote":"Farmer-written task."}'::jsonb,
  UNIQUE(house_id, position)
);
CREATE TABLE runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), house_id uuid NOT NULL REFERENCES houses(id),
  forecast_date date NOT NULL, started_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'incomplete' CHECK (status IN ('incomplete','complete')),
  result text CHECK (result IN ('quiet','heat_job','check_disagree','check_no_forecast','check_cap')),
  show_tasks boolean NOT NULL DEFAULT false,
  cost_usdc bigint NOT NULL DEFAULT 0 CHECK (cost_usdc >= 0),
  failure_reason text,
  house_snapshot jsonb NOT NULL,
  completed_at timestamptz
);
CREATE INDEX runs_house_date ON runs(house_id, forecast_date);
CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), operator_id uuid REFERENCES operators(id),
  run_id uuid REFERENCES runs(id), amount_usdc bigint NOT NULL CHECK (amount_usdc > 0),
  actual_usdc bigint CHECK (actual_usdc >= 0 AND actual_usdc <= amount_usdc),
  budget_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Africa/Lagos')::date),
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','settled','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'settled') = (actual_usdc IS NOT NULL)),
  CONSTRAINT reservations_owner_pair CHECK ((operator_id IS NULL) = (run_id IS NULL))
);
CREATE INDEX reservations_budget ON reservations(operator_id, budget_date, state);
CREATE TABLE purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid REFERENCES runs(id),
  reservation_id uuid UNIQUE REFERENCES reservations(id), kind text NOT NULL CHECK (kind IN ('forecast','observation')),
  town text NOT NULL, target_date date NOT NULL, miner_id text NOT NULL, miner_slug text NOT NULL,
  family text NOT NULL, model text, model_issued_at timestamptz,
  request_json jsonb NOT NULL, http_status integer, result_json jsonb, receipt_json jsonb,
  usable boolean NOT NULL, reason text NOT NULL, temp_max_c double precision,
  approximate boolean NOT NULL DEFAULT false,
  cost_usdc bigint NOT NULL CHECK (cost_usdc >= 0), signal_hash text, paid_at timestamptz NOT NULL DEFAULT now(),
  obs_kind text CHECK (obs_kind IN ('station','reanalysis'))
);
CREATE INDEX purchases_observation ON purchases(kind, town, target_date) WHERE kind = 'observation';
CREATE TABLE cards (
  token text PRIMARY KEY CHECK (length(token) >= 32), run_id uuid NOT NULL UNIQUE REFERENCES runs(id), created_at timestamptz NOT NULL DEFAULT now()
);
-- Jobs a worker has ticked on a card, one row per done job.
CREATE TABLE card_task_done (
  card_token text NOT NULL REFERENCES cards(token) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position BETWEEN 0 AND 19),
  done_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_token, position)
);
CREATE TABLE grades (
  run_id uuid PRIMARY KEY REFERENCES runs(id), observation_purchase_id uuid NOT NULL REFERENCES purchases(id),
  observed_max_c double precision NOT NULL, obs_kind text NOT NULL CHECK (obs_kind IN ('station','reanalysis')),
  verdict text NOT NULL CONSTRAINT grades_verdict_check CHECK (verdict IN ('hit','miss','false_alarm','correct_quiet','manual_check')), provider_errors jsonb NOT NULL,
  graded_at timestamptz NOT NULL DEFAULT now()
);

-- One row: the shared agent wallet's daily budget, across every operator.
CREATE TABLE wallet_budget (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  cap_day_usdc bigint NOT NULL CHECK (cap_day_usdc > 0)
);
INSERT INTO wallet_budget(id,cap_day_usdc) VALUES(true,2000000);

-- Anonymous house creation log; client_hash is a keyed daily hash of the network address.
CREATE TABLE house_creations (
  id bigserial PRIMARY KEY,
  client_hash text NOT NULL CHECK (length(client_hash) = 64),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX house_creations_client ON house_creations(client_hash, created_at);

CREATE FUNCTION reserve_spend(p_run uuid, p_amount bigint) RETURNS uuid LANGUAGE plpgsql AS $$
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

CREATE FUNCTION settle_spend(p_id uuid, p_actual bigint) RETURNS void LANGUAGE plpgsql AS $$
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

CREATE FUNCTION release_spend(p_id uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_operator uuid;
BEGIN
  SELECT operator_id INTO STRICT v_operator FROM reservations WHERE id = p_id;
  PERFORM id FROM wallet_budget WHERE id FOR UPDATE;
  PERFORM id FROM operators WHERE id = v_operator FOR UPDATE;
  UPDATE reservations SET state = 'released' WHERE id = p_id AND state = 'reserved';
END $$;

-- Raises 'house_creation_throttled' so the caller's transaction rolls back.
CREATE FUNCTION record_house_creation(p_client text, p_per_client integer, p_global integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_client integer; v_global integer; v_since timestamptz := now() - interval '24 hours';
BEGIN
  PERFORM id FROM wallet_budget WHERE id FOR UPDATE;
  DELETE FROM house_creations WHERE created_at < now() - interval '48 hours';
  SELECT COUNT(*) INTO v_global FROM house_creations WHERE created_at >= v_since;
  SELECT COUNT(*) INTO v_client FROM house_creations WHERE client_hash = p_client AND created_at >= v_since;
  IF v_client >= p_per_client OR v_global >= p_global THEN RAISE EXCEPTION 'house_creation_throttled'; END IF;
  INSERT INTO house_creations(client_hash) VALUES(p_client);
END $$;

CREATE FUNCTION reserve_observation(p_amount bigint) RETURNS uuid LANGUAGE plpgsql AS $$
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

-- Phones that asked to be told about a house: the farmer's (house key) or a worker's (card link).
CREATE TABLE push_subscriptions (
  id bigserial PRIMARY KEY,
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('farmer','worker')),
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (house_id, role, endpoint)
);
CREATE INDEX push_subscriptions_house ON push_subscriptions(house_id);

-- Numbers that signed up for the evening message on WhatsApp. A number is sent to only after it confirmed with its code and until it opts out.
CREATE TABLE whatsapp_recipients (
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
CREATE INDEX whatsapp_recipients_phone ON whatsapp_recipients(phone);
-- One row per card per recipient: the claim that keeps a message from going out twice.
CREATE TABLE whatsapp_sends (
  card_token text NOT NULL REFERENCES cards(token) ON DELETE CASCADE,
  recipient_id bigint NOT NULL REFERENCES whatsapp_recipients(id) ON DELETE CASCADE,
  message_id text,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_token, recipient_id)
);
-- Codes issued per house, to limit how many can be asked for in an hour.
CREATE TABLE whatsapp_code_requests (
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_code_requests_house ON whatsapp_code_requests(house_id, at);
-- One row per web push attempt: which push service answered and with what. No endpoint or keys.
CREATE TABLE push_send_log (
  id bigserial PRIMARY KEY,
  house_id uuid NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  role text NOT NULL,
  host text NOT NULL,
  status integer,
  error text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_send_log_house ON push_send_log(house_id, at);

-- Night low and rain from each forecast, and which rain or cold warnings a house wants.
ALTER TABLE purchases ADD COLUMN temp_min_c double precision;
ALTER TABLE purchases ADD COLUMN rain boolean;
ALTER TABLE houses ADD COLUMN rain_on boolean NOT NULL DEFAULT false;
ALTER TABLE houses ADD COLUMN cold_below_c double precision CHECK (cold_below_c IS NULL OR cold_below_c BETWEEN 0 AND 40);
-- Rain and cold conditions that fired on a run: {"rain":"both"|"one","cold":"both"|"one"}.
ALTER TABLE runs ADD COLUMN conditions jsonb NOT NULL DEFAULT '{}'::jsonb;
