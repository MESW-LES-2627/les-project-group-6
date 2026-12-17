CREATE TABLE "badge_awards" (
	"user_id" uuid NOT NULL,
	"badge_id" text NOT NULL,
	"earned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badge_awards_pkey" PRIMARY KEY("user_id","badge_id")
);
--> statement-breakpoint
ALTER TABLE "badge_awards" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "badge_awards" ADD CONSTRAINT "badge_awards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
