CREATE TABLE "badge_awards" (
	"user_id" uuid NOT NULL,
	"badge_id" text NOT NULL,
	"earned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badge_awards_pkey" PRIMARY KEY("user_id","badge_id")
);
--> statement-breakpoint
ALTER TABLE "badge_awards" ADD CONSTRAINT "badge_awards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE public.badge_awards ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The catalogue, live awards and backfill all use the same counters and thresholds.
-- Streak eligibility uses the saved personal best. The API displays the live streak.
CREATE VIEW public.reader_badge_eligibility WITH (security_invoker = true) AS
WITH finished_books AS (
  SELECT s.user_id, count(*)::int AS total,
    bool_or(EXISTS (
      SELECT 1
      FROM public.book_club_rounds AS r
      JOIN public.member AS m ON m.group_id = r.book_club_id AND m.user_id = s.user_id
      WHERE r.book_id = s.book_id
        -- Group reading counts from the later of the round start and join day (UTC).
        AND coalesce(s.finished_on, (s.updated_at AT TIME ZONE 'UTC')::date)
          BETWEEN greatest(r.start, (m.joined_at AT TIME ZONE 'UTC')::date) AND r.deadline
    )) AS in_club
  FROM public.reading_status AS s
  WHERE s.status = 'finished'
  GROUP BY s.user_id
), completed_sessions AS (
  SELECT user_id, sum(counted_minutes)::int AS total_minutes,
    max(counted_minutes) AS longest_session
  FROM public.reading_sessions
  WHERE ended_at IS NOT NULL
  GROUP BY user_id
)
SELECT u.id AS user_id, badge.badge_id, badge.progress, badge.target
FROM public.users AS u
LEFT JOIN finished_books AS b ON b.user_id = u.id
LEFT JOIN completed_sessions AS s ON s.user_id = u.id
CROSS JOIN LATERAL (VALUES
  ('first-book', coalesce(b.total, 0), 1),
  ('ten-books', coalesce(b.total, 0), 10),
  ('week-warrior', u.longest_streak, 7),
  ('month-master', u.longest_streak, 30),
  ('thousand-minutes', coalesce(s.total_minutes, 0), 1000),
  ('marathon', coalesce(s.longest_session, 0), 180),
  ('group-reader', coalesce(b.in_club, false)::int, 1)
) AS badge(badge_id, progress, target);
--> statement-breakpoint
CREATE FUNCTION public.award_reading_badges() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  reader_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'users' THEN
    reader_id := NEW.id;
  ELSE
    reader_id := NEW.user_id;
    -- Serialize milestone checks across different activity rows for the same reader.
    -- The following INSERT then sees the last committed save as well as this one.
    PERFORM 1 FROM public.users WHERE id = reader_id FOR NO KEY UPDATE;
  END IF;

  INSERT INTO public.badge_awards (user_id, badge_id)
  SELECT user_id, badge_id FROM public.reader_badge_eligibility
  WHERE user_id = reader_id AND progress >= target
  ON CONFLICT (user_id, badge_id) DO NOTHING;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.award_reading_badges() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER award_badges_for_finish
AFTER INSERT OR UPDATE OF status, finished_on, updated_at ON public.reading_status
FOR EACH ROW WHEN (NEW.status = 'finished')
EXECUTE FUNCTION public.award_reading_badges();
--> statement-breakpoint
CREATE TRIGGER award_badges_for_session
AFTER INSERT OR UPDATE OF ended_at, counted_minutes ON public.reading_sessions
FOR EACH ROW WHEN (NEW.ended_at IS NOT NULL)
EXECUTE FUNCTION public.award_reading_badges();
--> statement-breakpoint
CREATE TRIGGER award_badges_for_streak
AFTER UPDATE OF longest_streak ON public.users
FOR EACH ROW WHEN (NEW.longest_streak > OLD.longest_streak)
EXECUTE FUNCTION public.award_reading_badges();
--> statement-breakpoint
-- Older data cannot establish when every threshold was first crossed.
-- These awards use the migration timestamp, and retries preserve it.
INSERT INTO public.badge_awards (user_id, badge_id)
SELECT user_id, badge_id FROM public.reader_badge_eligibility
WHERE progress >= target
ON CONFLICT (user_id, badge_id) DO NOTHING;
