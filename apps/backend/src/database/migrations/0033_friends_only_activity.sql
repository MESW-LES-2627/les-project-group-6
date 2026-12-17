-- #287: activity and "reading now" stop at friends. Readers made public by 0032 had them
-- at "everyone", which strangers never saw anyway: set them to "friends" first.
UPDATE "users"
SET "visibility" = "visibility" || '{"activity":"friends"}'::jsonb
WHERE "visibility"->>'activity' = 'everyone';--> statement-breakpoint
UPDATE "users"
SET "visibility" = "visibility" || '{"readingNow":"friends"}'::jsonb
WHERE "visibility"->>'readingNow' = 'everyone';--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_visibility_check";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_visibility_check" CHECK (jsonb_typeof("users"."visibility") = 'object' AND NOT jsonb_path_exists("users"."visibility", '$.* ? (@.type() != "string" || (@ != "only_me" && @ != "friends" && @ != "everyone"))') AND coalesce("users"."visibility"->>'activity', '') <> 'everyone' AND coalesce("users"."visibility"->>'readingNow', '') <> 'everyone');