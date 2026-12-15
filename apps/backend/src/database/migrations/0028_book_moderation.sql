ALTER TABLE "books" ADD COLUMN "moderation_status" varchar(20);--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "moderation_reason" text;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_platform_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_moderation_status_check" CHECK ("books"."moderation_status" IN ('pending-review', 'flagged', 'checks-passed', 'approved', 'rejected'));--> statement-breakpoint
-- #180: reader-added books that exist today wait for a platform admin. Their creator is the
-- reader who shelved them first (the book was added straight to their library).
UPDATE "books" SET "moderation_status" = 'pending-review', "created_by" = (
  SELECT "user_id" FROM "reading_status"
  WHERE "reading_status"."book_id" = "books"."id"
  ORDER BY "created_at" ASC
  LIMIT 1
) WHERE "is_community_added" = true;
