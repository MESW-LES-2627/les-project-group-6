-- #251 (F-PROF-01): Supabase Storage bucket for profile pictures, the same way as the
-- covers in 0022. Public: friends and group members read the picture by its URL. The
-- database keeps only the URL in users.photo_url, which already exists.
--
-- Skipped where the storage schema does not exist (local Docker and CI Postgres).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
      ('avatars', 'avatars', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
