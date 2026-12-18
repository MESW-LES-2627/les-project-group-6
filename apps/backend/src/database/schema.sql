-- Database Schema for Bookmarked
-- Derived from docs/architecture/table_UML.md (branch: refactor/docs-uml-table)
-- Target RDBMS: PostgreSQL (Supabase / local PostgreSQL)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. Core Entities
-- ============================================================================

-- Stores application-specific user profiles.
-- Authentication and passwords managed externally by Supabase Auth (auth.users).
CREATE TABLE users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(50) NOT NULL UNIQUE,
    display_name VARCHAR(255) NOT NULL,
    photo_url TEXT,
    bio TEXT,
    timezone VARCHAR(100) NOT NULL DEFAULT 'Europe/Lisbon',
    profile_visibility VARCHAR(20) NOT NULL DEFAULT 'private' CHECK (profile_visibility IN ('private', 'public')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    streak_type VARCHAR(20) NOT NULL DEFAULT 'daily',
    current_streak INTEGER NOT NULL DEFAULT 0,
    longest_streak INTEGER NOT NULL DEFAULT 0,
    -- Last day (in the user's timezone) that counted for the streak (F-READ-04).
    last_read_date DATE,
    -- Who can see each part of the profile (#287, F-PROF-02): "only_me", "friends" or
    -- "everyone" per part (books, stats, reviews, activity, readingNow, friendsList).
    -- A missing part counts as friends.
    visibility JSONB NOT NULL DEFAULT '{"books":"friends","stats":"friends","reviews":"friends","activity":"friends","readingNow":"friends","friendsList":"friends"}'
        CHECK (jsonb_typeof(visibility) = 'object'
            AND NOT jsonb_path_exists(visibility, '$.* ? (@.type() != "string" || (@ != "only_me" && @ != "friends" && @ != "everyone"))')
            -- Activity and "reading now" never reach strangers: at most friends.
            AND coalesce(visibility->>'activity', '') <> 'everyone'
            AND coalesce(visibility->>'readingNow', '') <> 'everyone')
);

-- Usernames are unique ignoring case (F-AUTH-01).
CREATE UNIQUE INDEX users_username_lower_key ON users (lower(username));

-- A reader's goal for one calendar year, in books or in minutes (#263, F-READ-05). At most
-- one goal per metric and year. Progress is not stored: it comes from the books finished
-- and the sessions of that year.
CREATE TABLE reading_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    metric VARCHAR(10) NOT NULL CHECK (metric IN ('books', 'minutes')),
    target INTEGER NOT NULL CHECK (target > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT reading_goals_user_year_metric_key UNIQUE (user_id, year, metric)
);

-- Represents mutual social connections and pending friend requests between users.
CREATE TABLE friendships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    responded_at TIMESTAMPTZ
);

-- ============================================================================
-- 2. Book Data
-- ============================================================================

-- Stores catalog information for books.
CREATE TABLE books (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    isbn13 VARCHAR(13) UNIQUE,
    page_count INTEGER,
    cover_url TEXT,
    published_year SMALLINT,
    is_community_added BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Stores information about book authors.
CREATE TABLE authors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL
);

-- Junction table supporting many-to-many relationship between books and authors.
CREATE TABLE book_authors (
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    PRIMARY KEY (book_id, author_id)
);

-- F-EXP-01: fuzzy search on book titles and author names (migration 0009).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() is STABLE; this IMMUTABLE wrapper can be used in an index.
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

CREATE INDEX books_title_trgm_idx ON books USING gin (f_unaccent(lower(title)) gin_trgm_ops);
CREATE INDEX authors_name_trgm_idx ON authors USING gin (f_unaccent(lower(name)) gin_trgm_ops);
-- One row per author name, ignoring case and accents (#143).
CREATE UNIQUE INDEX authors_name_normalized_key ON authors (f_unaccent(lower(name)));

-- ============================================================================
-- 3. Book Actions
-- ============================================================================

-- Tracks a user's current reading state and progress for a specific book.
CREATE TABLE reading_status (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL,
    current_page INTEGER NOT NULL DEFAULT 0,
    started_on DATE,
    finished_on DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, book_id)
);

-- Stores star ratings and optional written reviews left by users for books.
CREATE TABLE reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- F-LIB-02: one review per reader per book.
    CONSTRAINT reviews_user_id_book_id_key UNIQUE (user_id, book_id)
);

CREATE INDEX reviews_book_id_created_at_idx ON reviews (book_id, created_at DESC);

-- ============================================================================
-- 4. Groups
-- ============================================================================

-- Base entity for collaborative reading communities.
CREATE TABLE groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    kind VARCHAR(20) NOT NULL,
    admin_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    -- Public URL in the group-covers bucket (#217); NULL shows the default cover.
    cover_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- A reader's private library folder (F-LIB-03).
CREATE TABLE lists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- A reader's folder names are unique ignoring case.
CREATE UNIQUE INDEX lists_user_name_unique ON lists (user_id, lower(name));

-- Junction table linking books included within a list or shelf.
CREATE TABLE list_books (
    list_id UUID NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    PRIMARY KEY (list_id, book_id)
);

-- A reader's free tags (F-LIB-04). Names are stored in lower case.
CREATE TABLE user_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(40) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT user_tags_user_name_key UNIQUE (user_id, name)
);

-- Junction table linking a reader's tag to the books it is on.
CREATE TABLE book_tags (
    tag_id UUID NOT NULL REFERENCES user_tags(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    PRIMARY KEY (tag_id, book_id)
);
CREATE INDEX book_tags_book_id_idx ON book_tags (book_id);

-- Open Library subjects of catalogue books (F-EXP-06): a genre, a theme (genre NULL) or noise.
CREATE TABLE subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    genre TEXT,
    is_noise BOOLEAN NOT NULL DEFAULT false,
    idf REAL NOT NULL DEFAULT 0
);

CREATE TABLE book_subjects (
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    PRIMARY KEY (book_id, subject_id)
);
CREATE INDEX book_subjects_subject_id_idx ON book_subjects (subject_id);

-- Association table managing user membership and roles within a group.
CREATE TABLE member (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL DEFAULT 'member',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_id, user_id)
);

-- A reader-added (private) book a member asked the group admin to share with the group (#178).
-- Tied to the requester's membership: it is deleted when they leave the group.
CREATE TABLE group_books (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    requested_by UUID NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested', 'approved', 'rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- When the admin answered; reading in an approved book counts from then on.
    answered_at TIMESTAMPTZ,
    PRIMARY KEY (group_id, book_id),
    FOREIGN KEY (group_id, requested_by) REFERENCES member(group_id, user_id) ON DELETE CASCADE
);

-- Specific group subtype focused on structured communal reading of designated books.
CREATE TABLE book_clubs (
    group_id UUID PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE
);

-- Reading cycle or round within a book club targeting a specific book and deadline.
CREATE TABLE book_club_rounds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    book_club_id UUID NOT NULL REFERENCES book_clubs(group_id) ON DELETE CASCADE,
    round_number INTEGER NOT NULL,
    start DATE NOT NULL,
    deadline DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT book_club_rounds_club_number_key UNIQUE (book_club_id, round_number)
);

-- Specific group subtype focused on competitive reading goals over a fixed period.
CREATE TABLE challenges (
    id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    win_metric VARCHAR(20) NOT NULL,
    metric_goal INTEGER NOT NULL
);

-- Group chat message (ADR-0006). seq orders messages and is the catch-up cursor;
-- (author_id, client_id) makes a retried send idempotent. System messages have no author.
CREATE TABLE group_messages (
    id UUID PRIMARY KEY,
    seq BIGSERIAL NOT NULL UNIQUE,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    author_id UUID REFERENCES users(id) ON DELETE CASCADE,
    client_id UUID,
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('text', 'system')),
    body TEXT NOT NULL,
    -- Object path in the private chat-media bucket (#217); the body may then be empty.
    image_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- Set when the author replaces the text (F-GRP-02).
    edited_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    UNIQUE (author_id, client_id),
    CHECK ((kind = 'system') = (author_id IS NULL AND client_id IS NULL))
);
CREATE INDEX group_messages_group_id_seq_idx ON group_messages (group_id, seq);

-- ============================================================================
-- 5. User Statistics
-- ============================================================================

-- Logs an individual solo reading session completed by a user.
CREATE TABLE reading_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    started_at TIMESTAMPTZ NOT NULL,
    ended_at TIMESTAMPTZ,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    counted_minutes INTEGER NOT NULL DEFAULT 0,
    pages_read INTEGER NOT NULL DEFAULT 0,
    -- Page the reader was on when the session started; NULL for sessions from before it was recorded.
    start_page INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 6. Invites and book club polls
-- ============================================================================

-- Invitations to join any group; one pending invite per group and invitee.
CREATE TABLE group_invites (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    invitee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    inviter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    responded_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX group_invites_one_pending_idx ON group_invites (group_id, invitee_id) WHERE status = 'pending';

-- A book club's vote on its next book, with the proposals and one vote per member.
CREATE TABLE book_club_polls (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES book_clubs(group_id) ON DELETE CASCADE,
    closes_at TIMESTAMPTZ NOT NULL,
    anonymous BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMPTZ
);

CREATE TABLE book_club_proposals (
    id UUID PRIMARY KEY,
    poll_id UUID NOT NULL REFERENCES book_club_polls(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    proposed_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT book_club_proposals_poll_book_key UNIQUE (poll_id, book_id)
);

CREATE TABLE book_club_votes (
    poll_id UUID NOT NULL REFERENCES book_club_polls(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    proposal_id UUID NOT NULL REFERENCES book_club_proposals(id) ON DELETE CASCADE,
    cast_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (poll_id, user_id)
);

-- The inbox holds one entry per recipient and source event.
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('friend-request', 'group-invite', 'chat-message')),
    source_id UUID NOT NULL,
    group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
    group_name TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    read_at TIMESTAMPTZ,
    CONSTRAINT notifications_recipient_event_key UNIQUE (recipient_id, kind, source_id)
);

CREATE INDEX notifications_recipient_created_idx ON notifications (recipient_id, created_at DESC NULLS LAST, id DESC NULLS LAST);
CREATE INDEX notifications_recipient_unread_idx ON notifications (recipient_id) WHERE read_at IS NULL;

-- Same as migration 0005: deny the Supabase API roles (anon, authenticated)
-- any access to the app tables; only the Express API reaches them.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
  END IF;
END $$;
