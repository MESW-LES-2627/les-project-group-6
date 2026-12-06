CREATE TABLE "book_subjects" (
	"book_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	CONSTRAINT "book_subjects_pkey" PRIMARY KEY("book_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"genre" text,
	"is_noise" boolean DEFAULT false NOT NULL,
	"idf" real DEFAULT 0 NOT NULL,
	CONSTRAINT "subjects_name_key" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "book_subjects" ADD CONSTRAINT "book_subjects_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_subjects" ADD CONSTRAINT "book_subjects_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_subjects_subject_id_idx" ON "book_subjects" USING btree ("subject_id");--> statement-breakpoint
-- Keep the deny-by-default posture of 0005 for the new tables.
ALTER TABLE "subjects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "book_subjects" ENABLE ROW LEVEL SECURITY;
