-- Drops the tables and columns the app never reads or writes. They came from the
-- first UML (iteration 0) and no feature uses them. A feature that needs one later
-- adds a table designed for it.
--
-- Foreign keys on the kept tables go first, so the table drops below do not
-- remove them through CASCADE and break the later DROP CONSTRAINT.
ALTER TABLE "challenges" DROP CONSTRAINT "challenges_target_genre_id_fkey";--> statement-breakpoint
ALTER TABLE "challenges" DROP CONSTRAINT "challenges_target_category_id_fkey";--> statement-breakpoint
ALTER TABLE "challenges" DROP CONSTRAINT "challenges_target_author_id_fkey";--> statement-breakpoint
ALTER TABLE "book_clubs" DROP CONSTRAINT "book_clubs_current_book_id_fkey";--> statement-breakpoint
ALTER TABLE "lists" DROP CONSTRAINT "lists_group_id_fkey";--> statement-breakpoint
ALTER TABLE "lists" DROP CONSTRAINT "chk_list_owner";--> statement-breakpoint
DROP TABLE "leaderboard_entries";--> statement-breakpoint
DROP TABLE "leaderboards";--> statement-breakpoint
DROP TABLE "challenge_status";--> statement-breakpoint
DROP TABLE "member_sessions";--> statement-breakpoint
DROP TABLE "group_sessions";--> statement-breakpoint
DROP TABLE "posts";--> statement-breakpoint
DROP TABLE "conversations";--> statement-breakpoint
DROP TABLE "reading_goals";--> statement-breakpoint
DROP TABLE "notifications";--> statement-breakpoint
DROP TABLE "book_genres";--> statement-breakpoint
DROP TABLE "genres";--> statement-breakpoint
DROP TABLE "categories";--> statement-breakpoint
ALTER TABLE "challenges" DROP COLUMN "target_genre_id";--> statement-breakpoint
ALTER TABLE "challenges" DROP COLUMN "target_category_id";--> statement-breakpoint
ALTER TABLE "challenges" DROP COLUMN "target_author_id";--> statement-breakpoint
ALTER TABLE "book_clubs" DROP COLUMN "current_book_id";--> statement-breakpoint
ALTER TABLE "list_books" DROP COLUMN "added_at";--> statement-breakpoint
ALTER TABLE "book_tags" DROP COLUMN "added_at";--> statement-breakpoint
-- Lists are only reader folders now (F-LIB-03). Nothing ever created a group list,
-- so this delete finds no rows; it only guards the NOT NULL below.
DELETE FROM "lists" WHERE "user_id" IS NULL;--> statement-breakpoint
ALTER TABLE "lists" DROP COLUMN "group_id";--> statement-breakpoint
ALTER TABLE "lists" DROP COLUMN "visibility";--> statement-breakpoint
ALTER TABLE "lists" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
DROP INDEX "lists_user_name_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "lists_user_name_unique" ON "lists" USING btree ("user_id",lower("name"));
