-- #178 (F-BOOK-02): when the admin answered a request; reading in an approved book
-- counts in the challenge only from then on.
ALTER TABLE "group_books" ADD COLUMN "answered_at" timestamp with time zone;--> statement-breakpoint
-- Requests answered before this column existed count from when they were made.
UPDATE "group_books" SET "answered_at" = "created_at" WHERE "status" <> 'requested';
