-- #287: who sees each part of a reader's profile. Safe to run more than once: staging
-- already has the column from the first version of this migration (then numbered 0031),
-- possibly with the first rule, which still allowed "everyone" for activity and reading now.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "visibility" jsonb DEFAULT '{"books":"friends","stats":"friends","reviews":"friends","activity":"friends","readingNow":"friends","friendsList":"friends"}'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "users"
SET "visibility" = "visibility" || '{"activity":"friends"}'::jsonb
WHERE "visibility"->>'activity' = 'everyone';--> statement-breakpoint
UPDATE "users"
SET "visibility" = "visibility" || '{"readingNow":"friends"}'::jsonb
WHERE "visibility"->>'readingNow' = 'everyone';--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_visibility_check";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_visibility_check" CHECK (jsonb_typeof("users"."visibility") = 'object' AND NOT jsonb_path_exists("users"."visibility", '$.* ? (@.type() != "string" || (@ != "only_me" && @ != "friends" && @ != "everyone"))') AND coalesce("users"."visibility"->>'activity', '') <> 'everyone' AND coalesce("users"."visibility"->>'readingNow', '') <> 'everyone');
