CREATE TABLE "reading_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"metric" varchar(10) NOT NULL,
	"target" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "reading_goals_user_year_metric_key" UNIQUE("user_id","year","metric"),
	CONSTRAINT "reading_goals_year_check" CHECK ("reading_goals"."year" BETWEEN 2000 AND 2100),
	CONSTRAINT "reading_goals_metric_check" CHECK ("reading_goals"."metric" IN ('books', 'minutes')),
	CONSTRAINT "reading_goals_target_check" CHECK ("reading_goals"."target" > 0)
);
--> statement-breakpoint
ALTER TABLE "reading_goals" ADD CONSTRAINT "reading_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;