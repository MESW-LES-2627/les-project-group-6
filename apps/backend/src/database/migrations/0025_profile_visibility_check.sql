-- #252: a profile is either private (default, friends only) or public (F-PROF-02).
UPDATE "users" SET "profile_visibility" = 'private' WHERE "profile_visibility" NOT IN ('private', 'public');--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_profile_visibility_check" CHECK ("users"."profile_visibility" IN ('private', 'public'));
