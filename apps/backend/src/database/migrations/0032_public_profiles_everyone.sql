-- #287: readers whose profile is public today keep showing everything, now part by part.
-- Private profiles already got the column default (every part for friends) in 0031.
UPDATE "users"
SET "visibility" = '{"books":"everyone","stats":"everyone","reviews":"everyone","activity":"everyone","readingNow":"everyone","friendsList":"everyone"}'::jsonb
WHERE "profile_visibility" = 'public';
