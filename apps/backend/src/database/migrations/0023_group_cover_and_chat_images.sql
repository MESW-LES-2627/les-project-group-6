-- #217: group covers (public URL) and chat pictures (path in the private bucket).
ALTER TABLE "group_messages" ADD COLUMN "image_path" text;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "cover_url" text;