-- #191 (F-GRP-04): the page a session started on, so stopping it records pages_read.
-- Sessions saved before this stay NULL and count 0 pages.
ALTER TABLE "reading_sessions" ADD COLUMN "start_page" integer;--> statement-breakpoint
-- The streak win metric is removed: existing streak challenges rank by minutes.
UPDATE "challenges" SET "win_metric" = 'minutes' WHERE "win_metric" = 'streak';
