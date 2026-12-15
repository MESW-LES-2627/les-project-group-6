-- #180, #181: make the user robert a platform admin so the moderation queue has a reviewer.
-- Usernames are unique ignoring case. Databases without that user (local, CI) change nothing.
UPDATE "users" SET "is_platform_admin" = true WHERE lower("username") = 'robert';
