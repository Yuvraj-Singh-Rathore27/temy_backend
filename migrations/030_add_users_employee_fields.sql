-- migrate:up
-- Optional work details given at sign-up. Both are NULL for existing users, so nothing they have changes.
ALTER TABLE users
  ADD COLUMN employee_id VARCHAR(50)  NULL DEFAULT NULL AFTER email,
  ADD COLUMN department  VARCHAR(100) NULL DEFAULT NULL AFTER employee_id;

-- migrate:down
ALTER TABLE users
  DROP COLUMN department,
  DROP COLUMN employee_id;
