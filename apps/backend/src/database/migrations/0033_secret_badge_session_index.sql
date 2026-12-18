-- #244: index for the secret badges' session lookups. IF NOT EXISTS: a database that ran this
-- migration under its first number (0032) already has the index.
CREATE INDEX IF NOT EXISTS "reading_sessions_reader_end_idx" ON "reading_sessions" USING btree ("user_id","ended_at" DESC NULLS LAST) WHERE "reading_sessions"."ended_at" IS NOT NULL;
