// @req F-PROF-02
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CanSeeProfilePart } from '../../src/features/user/profile-visibility.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import {
  audiencesFor,
  PROFILE_PARTS,
  Visibility,
  type Audience,
} from '../../src/features/user/visibility.js';
import { InvalidValueError } from '../../src/utils/errors.js';

const OWNER = UserId.of('d1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
const FRIEND = UserId.of('d1eebc99-9c0b-4ef8-bb6d-6bb9bd380a12');
const STRANGER = UserId.of('d1eebc99-9c0b-4ef8-bb6d-6bb9bd380a13');

describe('Visibility', () => {
  test('a new reader shows every part to friends', () => {
    const visibility = Visibility.default();

    for (const part of PROFILE_PARTS) assert.equal(visibility.audienceOf(part), 'friends');
    assert.equal(visibility.shortcut, 'private');
  });

  test('the public and private shortcuts set every part at once', () => {
    // Activity and "reading now" stop at friends, even on a public profile.
    assert.deepEqual(Visibility.fromShortcut('public').toJSON(), {
      books: 'everyone',
      stats: 'everyone',
      reviews: 'everyone',
      activity: 'friends',
      readingNow: 'friends',
      friendsList: 'everyone',
    });
    assert.ok(Visibility.fromShortcut('private').equals(Visibility.default()));
  });

  test('the shortcut reads public only when every part is as open as it can be', () => {
    const everyone = Visibility.all('everyone');

    assert.equal(everyone.shortcut, 'public');
    assert.equal(everyone.with({ reviews: 'only_me' }).shortcut, 'private');
    assert.equal(Visibility.all('only_me').shortcut, 'private');
  });

  test('with changes only the given parts and keeps the original', () => {
    const before = Visibility.default();
    const after = before.with({ books: 'everyone', reviews: 'only_me' });

    assert.equal(after.audienceOf('books'), 'everyone');
    assert.equal(after.audienceOf('reviews'), 'only_me');
    assert.equal(after.audienceOf('stats'), 'friends');
    assert.equal(before.audienceOf('books'), 'friends');
    assert.equal(after.equals(before), false);
  });

  test('a stored value with missing or unexpected parts falls back to friends', () => {
    const stored = Visibility.fromStored({ books: 'everyone', stats: 'public', extra: 'everyone' });

    assert.equal(stored.audienceOf('books'), 'everyone');
    assert.equal(stored.audienceOf('stats'), 'friends');
    assert.equal(stored.audienceOf('reviews'), 'friends');
    assert.equal('extra' in stored.toJSON(), false);
    assert.ok(Visibility.fromStored(null).equals(Visibility.default()));
    assert.ok(Visibility.fromStored(['everyone']).equals(Visibility.default()));
  });

  test('parseChange accepts known parts with one of the three audiences', () => {
    assert.deepEqual(Visibility.parseChange({ reviews: 'only_me', books: 'everyone' }), {
      reviews: 'only_me',
      books: 'everyone',
    });
    assert.deepEqual(Visibility.parseChange({}), {});
  });

  test('activity and reading now offer only only_me and friends', () => {
    assert.deepEqual(audiencesFor('activity'), ['only_me', 'friends']);
    assert.deepEqual(audiencesFor('readingNow'), ['only_me', 'friends']);
    assert.deepEqual(audiencesFor('books'), ['only_me', 'friends', 'everyone']);
    assert.deepEqual(Visibility.parseChange({ activity: 'only_me', readingNow: 'friends' }), {
      activity: 'only_me',
      readingNow: 'friends',
    });
  });

  test('a stored or merged everyone on a friends-only part counts as friends', () => {
    assert.equal(Visibility.fromStored({ activity: 'everyone' }).audienceOf('activity'), 'friends');
    assert.equal(
      Visibility.default().with({ readingNow: 'everyone' }).audienceOf('readingNow'),
      'friends',
    );
  });

  test('parseChange refuses anything else', () => {
    for (const bad of [
      null,
      'everyone',
      ['books'],
      { avatar: 'friends' },
      { books: 'public' },
      { books: 'everyone ' },
      { books: 1 },
      { books: null },
      // #287: activity and "reading now" never reach strangers.
      { activity: 'everyone' },
      { readingNow: 'everyone' },
    ]) {
      assert.throws(() => Visibility.parseChange(bad), InvalidValueError, JSON.stringify(bad));
    }
  });
});

describe('User visibility', () => {
  const newUser = () =>
    User.register({
      id: OWNER,
      email: Email.of('owner@example.com'),
      username: Username.of('owner'),
      displayName: 'Owner',
    });

  test('changeVisibility merges, and the shortcuts reset every part', () => {
    const user = newUser();
    user.changeVisibility({ stats: 'only_me' });
    assert.equal(user.visibility.audienceOf('stats'), 'only_me');
    assert.equal(user.profileVisibility, 'private');

    user.makeProfilePublic();
    assert.equal(user.visibility.audienceOf('stats'), 'everyone');
    assert.equal(user.profileVisibility, 'public');

    user.makeProfilePrivate();
    assert.ok(user.visibility.equals(Visibility.default()));
  });

  test('a user rebuilt with only the old switch gets the matching parts', () => {
    const user = User.reconstitute({
      id: OWNER,
      email: Email.of('owner@example.com'),
      username: Username.of('owner'),
      displayName: 'Owner',
      photoUrl: null,
      bio: null,
      timezone: 'Europe/Lisbon',
      profileVisibility: 'public',
      createdAt: new Date(),
    });

    assert.ok(user.visibility.equals(Visibility.fromShortcut('public')));
  });
});

describe('CanSeeProfilePart', () => {
  // Every part × the audiences it offers × viewer: the owner always, a friend unless
  // only_me, a stranger only when everyone.
  const expected: Record<Audience, { owner: boolean; friend: boolean; stranger: boolean }> = {
    only_me: { owner: true, friend: false, stranger: false },
    friends: { owner: true, friend: true, stranger: false },
    everyone: { owner: true, friend: true, stranger: true },
  };

  for (const part of PROFILE_PARTS) {
    for (const audience of audiencesFor(part)) {
      test(`${part} set to ${audience}`, () => {
        const rule = new CanSeeProfilePart(OWNER, Visibility.default().with({ [part]: audience }));

        assert.equal(rule.isSatisfiedBy(OWNER, false, part), expected[audience].owner);
        assert.equal(rule.isSatisfiedBy(FRIEND, true, part), expected[audience].friend);
        assert.equal(rule.isSatisfiedBy(STRANGER, false, part), expected[audience].stranger);
      });
    }
  }

  test('one part never decides another', () => {
    const rule = new CanSeeProfilePart(
      OWNER,
      Visibility.all('only_me').with({ reviews: 'everyone' }),
    );

    assert.equal(rule.isSatisfiedBy(STRANGER, false, 'reviews'), true);
    assert.equal(rule.isSatisfiedBy(FRIEND, true, 'books'), false);
  });

  test('only a friends part seen by someone else needs the friend lookup', () => {
    const rule = new CanSeeProfilePart(
      OWNER,
      Visibility.default().with({ books: 'everyone', stats: 'only_me' }),
    );

    assert.equal(rule.needsFriendship(OWNER, 'reviews'), false);
    assert.equal(rule.needsFriendship(STRANGER, 'reviews'), true);
    assert.equal(rule.needsFriendship(STRANGER, 'books'), false);
    assert.equal(rule.needsFriendship(STRANGER, 'stats'), false);
  });
});
