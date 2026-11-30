BEGIN;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{"origin":"custom","templateId":null,"sourceIds":[],"sources":[],"condition":null,"guidance":null,"sourceNote":"Farmer-written task."}'::jsonb;
COMMIT;
