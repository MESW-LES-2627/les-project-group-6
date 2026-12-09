-- #217 (F-GRP-01, F-BOOK-02, F-GRP-02): Supabase Storage buckets for uploaded images.
-- The image files live in object storage; the database keeps only their path or URL.
--
-- group-covers and book-covers are public: anyone with the URL can read a cover.
-- chat-media is private: the backend serves its images with short-lived signed URLs.
-- The backend signs each upload with the service role key and the browser sends the file
-- with that one-time token. storage.objects has row level security with no policies, so
-- the browser's publishable key cannot write without a ticket.
--
-- Skipped where the storage schema does not exist (local Docker and CI Postgres).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
      ('group-covers', 'group-covers', true,  5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
      ('book-covers',  'book-covers',  true,  5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
      ('chat-media',   'chat-media',   false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
