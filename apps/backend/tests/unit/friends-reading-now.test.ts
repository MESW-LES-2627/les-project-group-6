// @req F-SOC-04 F-PROF-02
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Book } from '../../src/features/book/book.js';
import { FriendsReadingNowService } from '../../src/features/social/friend/friends-reading-now.js';
import { ReadingSession } from '../../src/features/reading/session/reading-session.js';
import { UserId } from '../../src/features/user/user.js';
import {
  InMemoryBookRepository,
  InMemoryFriendRepository,
  InMemoryReadingSessionRepository,
} from '../helpers/in-memory-repositories.js';
import { FakeVisibilityLookup } from '../helpers/visibility-lookup.js';

const ME = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
const ANA = UserId.of('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12');
const RUI = UserId.of('c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a13');
const EVA = UserId.of('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a14');

describe('FriendsReadingNowService', () => {
  let friends: InMemoryFriendRepository;
  let sessions: InMemoryReadingSessionRepository;
  let books: InMemoryBookRepository;
  let service: FriendsReadingNowService;
  let privacy: FakeVisibilityLookup;
  let dune: Book;

  beforeEach(async () => {
    friends = new InMemoryFriendRepository();
    sessions = new InMemoryReadingSessionRepository();
    books = new InMemoryBookRepository();
    privacy = new FakeVisibilityLookup();
    service = new FriendsReadingNowService(friends, sessions, books, privacy);
    dune = Book.create({ title: 'Dune', pageCount: 688 });
    await books.save(dune);
  });

  test('a friend with a running session is shown with the book', async () => {
    friends.befriend(ME, ANA);
    await sessions.save(ReadingSession.start(ANA, dune.id, new Date('2026-12-11T10:00:00Z')));

    const reading = await service.readingNowFor(ME.value);

    assert.equal(reading.length, 1);
    assert.equal(reading[0]!.userId, ANA.value);
    assert.equal(reading[0]!.book.title, 'Dune');
  });

  test('a friend who keeps "reading now" to themselves is not shown (#287)', async () => {
    friends.befriend(ME, ANA);
    friends.befriend(ME, RUI);
    privacy.set(ANA, { readingNow: 'only_me' });
    privacy.set(RUI, { readingNow: 'everyone' });
    await sessions.save(ReadingSession.start(ANA, dune.id, new Date('2026-12-11T10:00:00Z')));
    await sessions.save(ReadingSession.start(RUI, dune.id, new Date('2026-12-11T10:05:00Z')));

    const reading = await service.readingNowFor(ME.value);

    assert.deepEqual(
      reading.map((r) => r.userId),
      [RUI.value],
    );
  });

  test('a stopped session is no longer shown', async () => {
    friends.befriend(ME, ANA);
    const session = ReadingSession.start(ANA, dune.id, new Date('2026-12-11T10:00:00Z'));
    await sessions.save(session);
    session.finish(ANA, new Date('2026-12-11T10:20:00Z'));
    await sessions.save(session);

    assert.deepEqual(await service.readingNowFor(ME.value), []);
  });

  test('a reader who is not a friend is never shown', async () => {
    await sessions.save(ReadingSession.start(RUI, dune.id, new Date('2026-12-11T10:00:00Z')));

    assert.deepEqual(await service.readingNowFor(ME.value), []);
  });

  test('nobody reading gives an empty list', async () => {
    friends.befriend(ME, ANA);
    assert.deepEqual(await service.readingNowFor(ME.value), []);
  });

  test('the most recently started session comes first', async () => {
    friends.befriend(ME, ANA);
    friends.befriend(ME, EVA);
    await sessions.save(ReadingSession.start(ANA, dune.id, new Date('2026-12-11T10:00:00Z')));
    await sessions.save(ReadingSession.start(EVA, dune.id, new Date('2026-12-11T10:30:00Z')));

    const reading = await service.readingNowFor(ME.value);
    assert.deepEqual(
      reading.map((r) => r.userId),
      [EVA.value, ANA.value],
    );
  });
});
