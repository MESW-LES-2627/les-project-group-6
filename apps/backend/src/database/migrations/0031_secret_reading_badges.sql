CREATE INDEX "reading_sessions_reader_end_idx" ON "reading_sessions" USING btree ("user_id","ended_at" DESC NULLS LAST) WHERE "reading_sessions"."ended_at" IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION public.award_secret_reading_badges() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  reader_timezone text;
  local_end time;
  previous_end timestamptz;
BEGIN
  -- Evaluate the first save of a completed session, including sessions started before release.
  IF NEW.ended_at <= TG_ARGV[0]::timestamptz THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.ended_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT timezone INTO reader_timezone
  FROM public.users WHERE id = NEW.user_id
  FOR NO KEY UPDATE;

  BEGIN
    -- Intl also accepts fixed offsets. PostgreSQL's text timezone syntax uses the opposite sign.
    local_end := CASE WHEN reader_timezone ~ '^[+-]'
      THEN (NEW.ended_at AT TIME ZONE reader_timezone::interval)::time
      ELSE (NEW.ended_at AT TIME ZONE reader_timezone)::time
    END;
  EXCEPTION WHEN invalid_parameter_value THEN
    -- The API and database can have different timezone data. Comeback only needs instants.
    RAISE WARNING 'Cannot evaluate secret time badges for timezone %', reader_timezone;
  END;

  SELECT s.ended_at INTO previous_end
  FROM public.reading_sessions AS s
  WHERE s.user_id = NEW.user_id AND s.id <> NEW.id AND s.ended_at <= NEW.ended_at
  ORDER BY s.ended_at DESC
  LIMIT 1;

  INSERT INTO public.badge_awards (user_id, badge_id, earned_at)
  SELECT NEW.user_id, badge.id, NEW.ended_at FROM (VALUES
    ('night-reader', local_end >= time '00:00' AND local_end < time '04:00'),
    ('early-bird', local_end >= time '04:00' AND local_end < time '06:00'),
    ('comeback', NEW.ended_at - previous_end >= interval '720 hours')
  ) AS badge(id, earned)
  WHERE badge.earned
  ON CONFLICT (user_id, badge_id) DO NOTHING;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.award_secret_reading_badges() FROM PUBLIC;
--> statement-breakpoint
-- Saving the cutoff on the trigger keeps older history available for Comeback without backfilling awards.
DO $$
BEGIN
  EXECUTE format(
    'CREATE TRIGGER award_secret_badges_for_session
     AFTER INSERT OR UPDATE OF ended_at ON public.reading_sessions
     FOR EACH ROW WHEN (NEW.ended_at IS NOT NULL)
     EXECUTE FUNCTION public.award_secret_reading_badges(%L)',
    clock_timestamp()::text
  );
END;
$$;
