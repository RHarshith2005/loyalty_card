-- Run as the schema owner on a private v7 installation before starting v8.
BEGIN;
SET LOCAL search_path = phirse, pg_catalog, pg_temp;
SELECT pg_advisory_xact_lock(34711527);
DO $$ BEGIN
  IF (SELECT max(version) FROM phirse.noor_migrations) IS DISTINCT FROM 7 THEN
    RAISE EXCEPTION 'Expected Phirse schema 7';
  END IF;
END $$;
ALTER TABLE shops DROP CONSTRAINT shops_goal_check;
ALTER TABLE shops ADD CONSTRAINT shops_goal_check CHECK(goal BETWEEN 3 AND 12);
ALTER TABLE shops ADD COLUMN profile text, ADD COLUMN design text, ADD COLUMN rules text,
  ADD COLUMN artwork text, ADD COLUMN cycle text DEFAULT 'monthly';
ALTER TABLE cards ADD COLUMN valid_until bigint;
CREATE INDEX card_expiry ON cards(valid_until) WHERE valid_until IS NOT NULL;
ALTER TABLE stamp_log ADD COLUMN previous_until bigint;
ALTER TABLE cashiers ADD COLUMN branch text;
CREATE TABLE studio(id text PRIMARY KEY, kind text NOT NULL, name text NOT NULL,
  shop_id text REFERENCES shops(id), payload text NOT NULL, at bigint NOT NULL);
CREATE INDEX studio_kind ON studio(kind,shop_id,at);
REVOKE ALL ON studio FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE studio ENABLE ROW LEVEL SECURITY;
CREATE POLICY phirse_backend ON studio FOR ALL TO phirse_app USING (current_user = 'phirse_app') WITH CHECK (current_user = 'phirse_app');
GRANT SELECT, INSERT, UPDATE, DELETE ON studio TO phirse_app;
INSERT INTO noor_migrations(version) VALUES (8);
COMMIT;
