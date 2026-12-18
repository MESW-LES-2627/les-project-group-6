-- #287: readers whose profile is public today keep showing their books, stats, reviews and
-- friends to everyone; activity and "reading now" stop at friends. Private profiles keep the
-- column default (every part for friends). Only readers still on that default change, so a
-- second run, or a database where readers already chose, keeps their choices.
UPDATE "users"
SET "visibility" = '{"books":"everyone","stats":"everyone","reviews":"everyone","activity":"friends","readingNow":"friends","friendsList":"everyone"}'::jsonb
WHERE "profile_visibility" = 'public'
  AND "visibility" = '{"books":"friends","stats":"friends","reviews":"friends","activity":"friends","readingNow":"friends","friendsList":"friends"}'::jsonb;
