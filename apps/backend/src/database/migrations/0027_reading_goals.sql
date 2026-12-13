CREATE TABLE "reading_goals" (
	"user_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"target_books" integer,
	"target_minutes" integer,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "reading_goals_pkey" PRIMARY KEY("user_id","year"),
	CONSTRAINT "reading_goals_year_check" CHECK ("reading_goals"."year" BETWEEN 2000 AND 2100),
	CONSTRAINT "reading_goals_target_check" CHECK (("reading_goals"."target_books" IS NOT NULL OR "reading_goals"."target_minutes" IS NOT NULL)
        AND ("reading_goals"."target_books" IS NULL OR "reading_goals"."target_books" > 0)
        AND ("reading_goals"."target_minutes" IS NULL OR "reading_goals"."target_minutes" > 0))
);
--> statement-breakpoint
ALTER TABLE "reading_goals" ADD CONSTRAINT "reading_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;