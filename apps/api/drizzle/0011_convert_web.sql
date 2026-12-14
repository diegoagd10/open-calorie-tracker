CREATE TABLE oct_cutover (
  id integer PRIMARY KEY CHECK (id = 1),
  cutoff integer NOT NULL DEFAULT (unixepoch())
);
--> statement-breakpoint
CREATE TEMP TABLE cutover_check (ok integer NOT NULL CHECK (ok = 1));
--> statement-breakpoint
INSERT INTO cutover_check SELECT NOT EXISTS (SELECT 1 FROM ba_account)
  AND NOT EXISTS (SELECT 1 FROM ba_session)
  AND NOT EXISTS (SELECT 1 FROM ba_verification)
  AND NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check);
--> statement-breakpoint
UPDATE users SET
  display_username = username, name = username, email = 'oct-' || id || '@oct.invalid',
  email_verified = 0, created_at = unixepoch() * 1000, updated_at = unixepoch() * 1000;
--> statement-breakpoint
INSERT INTO ba_account (user_id, account_id, provider_id, password, created_at, updated_at)
  SELECT id, CAST(id AS text), 'credential', password_hash, created_at, updated_at FROM users;
--> statement-breakpoint
INSERT INTO cutover_check
  SELECT (SELECT count(*) FROM users) = (SELECT count(*) FROM ba_account)
    AND NOT EXISTS (
      SELECT 1 FROM users u LEFT JOIN ba_account a ON a.user_id = u.id
      WHERE a.password IS NOT u.password_hash OR a.account_id IS NOT CAST(u.id AS text)
        OR a.provider_id IS NOT 'credential'
    );
--> statement-breakpoint
ALTER TABLE users DROP COLUMN password_hash;
--> statement-breakpoint
CREATE TRIGGER first_signup BEFORE INSERT ON users
  WHEN NEW.email = 'owner@oct.invalid' AND EXISTS (SELECT 1 FROM users)
  BEGIN SELECT RAISE(ABORT, 'owner_exists'); END;
--> statement-breakpoint
INSERT INTO oct_cutover (id) VALUES (1);
--> statement-breakpoint
INSERT INTO cutover_check
  SELECT NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check)
    AND (SELECT integrity_check FROM pragma_integrity_check) = 'ok';
--> statement-breakpoint
DROP TABLE cutover_check;
