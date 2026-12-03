-- #178 (F-BOOK-02): a member asks the group admin to share a reader-added (private) book
-- with the group. The request belongs to the requester's membership, so it is deleted
-- when they leave the group, and with the group, the book or the user.
CREATE TABLE "group_books" (
	"group_id" uuid NOT NULL,
	"book_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"status" varchar(20) DEFAULT 'requested' NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "group_books_pkey" PRIMARY KEY("group_id","book_id"),
	CONSTRAINT "group_books_status_check" CHECK ("group_books"."status" IN ('requested', 'approved', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "group_books" ADD CONSTRAINT "group_books_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_books" ADD CONSTRAINT "group_books_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_books" ADD CONSTRAINT "group_books_requested_by_fkey" FOREIGN KEY ("group_id","requested_by") REFERENCES "public"."member"("group_id","user_id") ON DELETE cascade ON UPDATE no action;