-- #178 (F-BOOK-02): a reader-added book belongs to the readers who have it in their library
-- and is deleted when its last reader removes it. Books added before that rule, which no
-- reader has, can be seen by nobody: delete them, with their sessions, reviews and tags.
-- A book a book club round still uses is kept (the round's foreign key forbids deleting it).
DELETE FROM "books" AS b
WHERE b."is_community_added" = true
  AND NOT EXISTS (SELECT 1 FROM "reading_status" rs WHERE rs."book_id" = b."id")
  AND NOT EXISTS (SELECT 1 FROM "book_club_rounds" r WHERE r."book_id" = b."id");
