// @req F-AUTH-01 F-PROF-01 F-READ-04 F-PROF-02
import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import type { MeDto } from '../../src/features/user/me-routes.js';
import type { StreakSummaryDto } from '../../src/features/statistics/streak-service.js';
import type { UserProfileView } from '../../src/features/user/user-service.js';
import { DrizzleStreakRepository } from '../../src/features/statistics/streak-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { UserId } from '../../src/features/user/user.js';
import { isoDayInTimezone, previousIsoDay } from '../../src/utils/calendar.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const ANA = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a71';
const BOB = 'b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a72';

describe('/me API', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const userRepository = new DrizzleUserRepository(db);
  const streakRepository = new DrizzleStreakRepository(db);
  const app = createApp({ authProvider: new FakeAuthProvider(), userRepository, streakRepository });

  const send = (url: string, method: string, path: string, userId?: string, body?: object) =>
    fetch(`${url}${path}`, {
      method,
      headers: {
        ...(userId ? authHeader(userId, `${userId}@example.com`) : {}),
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });

  const signUpAna = (url: string) =>
    send(url, 'POST', '/me', ANA, {
      username: 'ana_reads',
      displayName: 'Ana',
      timezone: 'America/Sao_Paulo',
    });

  beforeEach(async () => {
    await truncateTables(pool, ['users']);
  });

  after(async () => {
    await truncateTables(pool, ['users']);
    await pool.end();
  });

  test('POST /me creates the users row with the timezone and returns 201', async () => {
    await withApp(app, async (url) => {
      const res = await signUpAna(url);
      assert.equal(res.status, 201);
      const me = (await res.json()) as MeDto;
      assert.equal(me.id, ANA);
      assert.equal(me.email, `${ANA}@example.com`);
      assert.equal(me.username, 'ana_reads');
      assert.equal(me.displayName, 'Ana');
      assert.equal(me.timezone, 'America/Sao_Paulo');
      assert.equal(me.profileVisibility, 'private');

      const stored = await userRepository.findById(UserId.of(ANA));
      assert.equal(stored?.timezone, 'America/Sao_Paulo');
    });
  });

  test('POST /me needs a token', async () => {
    await withApp(app, async (url) => {
      const res = await send(url, 'POST', '/me', undefined, {
        username: 'ana_reads',
        displayName: 'Ana',
      });
      assert.equal(res.status, 401);
    });
  });

  test('POST /me a second time answers 409', async () => {
    await withApp(app, async (url) => {
      assert.equal((await signUpAna(url)).status, 201);
      const again = await send(url, 'POST', '/me', ANA, {
        username: 'ana_again',
        displayName: 'Ana',
      });
      assert.equal(again.status, 409);
    });
  });

  test('a taken username in any case answers 409 USERNAME_TAKEN and creates no row', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);
      for (const username of ['ana_reads', 'ANA_READS']) {
        const res = await send(url, 'POST', '/me', BOB, { username, displayName: 'Bob' });
        assert.equal(res.status, 409, username);
        assert.deepEqual(await res.json(), {
          error: 'This username is already taken',
          code: 'USERNAME_TAKEN',
        });
      }
      assert.equal(await userRepository.findById(UserId.of(BOB)), null);
    });
  });

  test('POST /me rejects an invalid timezone with 400', async () => {
    await withApp(app, async (url) => {
      const res = await send(url, 'POST', '/me', ANA, {
        username: 'ana_reads',
        displayName: 'Ana',
        timezone: 'Not/AZone',
      });
      assert.equal(res.status, 400);
      assert.equal(await userRepository.findById(UserId.of(ANA)), null);
    });
  });

  test('GET /me answers 403 PROFILE_REQUIRED before sign-up and 200 after', async () => {
    await withApp(app, async (url) => {
      const before = await send(url, 'GET', '/me', ANA);
      assert.equal(before.status, 403);
      assert.equal(((await before.json()) as { code: string }).code, 'PROFILE_REQUIRED');

      await signUpAna(url);

      const afterSignUp = await send(url, 'GET', '/me', ANA);
      assert.equal(afterSignUp.status, 200);
      const me = (await afterSignUp.json()) as MeDto;
      assert.equal(me.username, 'ana_reads');
      assert.equal(me.streakType, 'daily');
      assert.equal(me.currentStreak, 0);
      assert.equal(me.longestStreak, 0);
      assert.equal(me.readToday, false);
    });
  });

  test('GET /me/streak returns 200 with the live streak and calendar', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);
      const res = await send(url, 'GET', '/me/streak', ANA);
      assert.equal(res.status, 200);
      const streak = (await res.json()) as {
        current: number;
        longest: number;
        readToday: boolean;
        lastReadDate: string | null;
        streakType: string;
        freezesLeft: number;
        days: Array<{ date: string; read: boolean }>;
      };
      assert.equal(streak.current, 0);
      assert.equal(streak.longest, 0);
      assert.equal(streak.readToday, false);
      assert.equal(streak.lastReadDate, null);
      assert.equal(streak.streakType, 'daily');
      assert.equal(streak.freezesLeft, 0);
      assert.equal(streak.days.length, 28);
    });
  });

  test('PATCH /me updates the display name and timezone', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);
      const res = await send(url, 'PATCH', '/me', ANA, {
        displayName: 'Ana B.',
        timezone: 'Europe/Berlin',
      });
      assert.equal(res.status, 200);
      const me = (await res.json()) as MeDto;
      assert.equal(me.displayName, 'Ana B.');
      assert.equal(me.timezone, 'Europe/Berlin');

      const stored = await userRepository.findById(UserId.of(ANA));
      assert.equal(stored?.displayName, 'Ana B.');
      assert.equal(stored?.timezone, 'Europe/Berlin');

      const bad = await send(url, 'PATCH', '/me', ANA, { timezone: 'Nope/Nope' });
      assert.equal(bad.status, 400);
    });
  });

  test('GET /me returns every profile part for friends after sign-up', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);

      const me = (await (await send(url, 'GET', '/me', ANA)).json()) as MeDto;

      assert.deepEqual(me.visibility, {
        books: 'friends',
        stats: 'friends',
        reviews: 'friends',
        activity: 'friends',
        readingNow: 'friends',
        friendsList: 'friends',
      });
      assert.equal(me.profileVisibility, 'private');
    });
  });

  test('PATCH /me changes only the parts sent and keeps them', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);

      await send(url, 'PATCH', '/me', ANA, { visibility: { reviews: 'everyone' } });
      const res = await send(url, 'PATCH', '/me', ANA, { visibility: { books: 'only_me' } });
      const me = (await res.json()) as MeDto;
      const stored = (await userRepository.findById(UserId.of(ANA)))!;

      assert.equal(res.status, 200);
      assert.equal(me.visibility.reviews, 'everyone');
      assert.equal(me.visibility.books, 'only_me');
      assert.equal(me.visibility.stats, 'friends');
      assert.deepEqual(stored.visibility.toJSON(), me.visibility);
    });
  });

  test('PATCH /me with the public shortcut sets every part, and a part can follow it', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);

      const pub = (await (
        await send(url, 'PATCH', '/me', ANA, { profileVisibility: 'public' })
      ).json()) as MeDto;
      const mixed = (await (
        await send(url, 'PATCH', '/me', ANA, {
          profileVisibility: 'public',
          visibility: { friendsList: 'only_me' },
        })
      ).json()) as MeDto;

      assert.equal(pub.profileVisibility, 'public');
      assert.equal(pub.visibility.books, 'everyone');
      // Activity and "reading now" stop at friends, even on a public profile (#287).
      assert.equal(pub.visibility.activity, 'friends');
      assert.equal(pub.visibility.readingNow, 'friends');
      assert.equal(mixed.visibility.friendsList, 'only_me');
      assert.equal(mixed.visibility.books, 'everyone');
      // Not every part is for everyone, so the old switch reads private.
      assert.equal(mixed.profileVisibility, 'private');
    });
  });

  test('PATCH /me refuses an unknown part or audience with 400 and changes nothing', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);

      const unknownPart = await send(url, 'PATCH', '/me', ANA, {
        visibility: { avatar: 'only_me' },
      });
      const badAudience = await send(url, 'PATCH', '/me', ANA, {
        displayName: 'Changed',
        visibility: { books: 'public' },
      });
      const notObject = await send(url, 'PATCH', '/me', ANA, { visibility: 'everyone' });
      const publicActivity = await send(url, 'PATCH', '/me', ANA, {
        visibility: { activity: 'everyone' },
      });
      const stored = (await userRepository.findById(UserId.of(ANA)))!;

      assert.equal(unknownPart.status, 400);
      assert.equal(badAudience.status, 400);
      assert.equal(notObject.status, 400);
      assert.equal(publicActivity.status, 400);
      assert.equal(stored.displayName, 'Ana');
      assert.ok(Object.values(stored.visibility.toJSON()).every((a) => a === 'friends'));
    });
  });

  test('GET /usernames/:username/availability is public and case-insensitive', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);
      const check = async (username: string) => {
        const res = await send(url, 'GET', `/usernames/${username}/availability`);
        assert.equal(res.status, 200);
        return ((await res.json()) as { available: boolean }).available;
      };
      assert.equal(await check('ana_reads'), false);
      assert.equal(await check('Ana_Reads'), false);
      assert.equal(await check('bob_reads'), true);

      const invalid = await send(url, 'GET', '/usernames/a!/availability');
      assert.equal(invalid.status, 400);
    });
  });

  test('GET /usernames/:username/availability is limited to 20 checks a minute per IP', async () => {
    // A fresh app, so the checks made by other tests do not count.
    const limited = createApp({ authProvider: new FakeAuthProvider(), userRepository });
    await withApp(limited, async (url) => {
      for (let i = 0; i < 20; i++) {
        const res = await send(url, 'GET', `/usernames/reader_${i}/availability`);
        assert.equal(res.status, 200);
      }
      const blocked = await send(url, 'GET', '/usernames/one_more/availability');
      assert.equal(blocked.status, 429);
      assert.equal(((await blocked.json()) as { code: string }).code, 'TOO_MANY_REQUESTS');
      assert.ok(blocked.headers.get('ratelimit'));
    });
  });

  test('GET /users/:username returns the profile and friendship status', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);
      await send(url, 'POST', '/me', BOB, {
        username: 'bob_reads',
        displayName: 'Bob',
      });

      const res = await send(url, 'GET', '/users/ana_reads', BOB);
      assert.equal(res.status, 200);
      const profile = (await res.json()) as UserProfileView;
      assert.equal(profile.id, ANA);
      assert.equal(profile.username, 'ana_reads');
      assert.equal(profile.displayName, 'Ana');
      assert.equal(profile.isSelf, false);
      assert.equal(profile.friendshipStatus, 'none');

      const notFound = await send(url, 'GET', '/users/unknown_user', BOB);
      assert.equal(notFound.status, 404);

      const unauth = await send(url, 'GET', '/users/ana_reads');
      assert.equal(unauth.status, 401);
    });
  });

  // #193: read yesterday and today, the streak is 2, and every screen gets the same value.
  test('the streak on /users/:username equals GET /me/streak', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);
      await send(url, 'POST', '/me', BOB, { username: 'bob_reads', displayName: 'Bob' });
      const ana = (await userRepository.findById(UserId.of(ANA)))!;
      const today = isoDayInTimezone(new Date(), ana.timezone);
      const streak = await streakRepository.findByUser(ana.id);
      streak.recordReadingDay(previousIsoDay(today));
      streak.recordReadingDay(today);
      await streakRepository.save(streak);
      // Saving the profile afterwards must not touch the streak.
      ana.makeProfilePublic();
      await userRepository.save(ana);

      const mine = (await (await send(url, 'GET', '/me/streak', ANA)).json()) as StreakSummaryDto;
      const res = await send(url, 'GET', '/users/ana_reads', BOB);
      const profile = (await res.json()) as UserProfileView;

      assert.equal(mine.current, 2);
      assert.deepEqual(profile.streak, mine);
      assert.deepEqual(
        mine.days.filter((d) => d.read).map((d) => d.date),
        [previousIsoDay(today), today],
      );
    });
  });

  test('GET /users?q= searches users by username or display name', async () => {
    await withApp(app, async (url) => {
      await signUpAna(url);
      await send(url, 'POST', '/me', BOB, {
        username: 'bob_reads',
        displayName: 'Bob The Reader',
      });

      const res = await send(url, 'GET', '/users?q=ana', BOB);
      assert.equal(res.status, 200);
      const results = (await res.json()) as { username: string; displayName: string }[];
      assert.equal(results.length, 1);
      assert.equal(results[0]?.username, 'ana_reads');
      assert.equal(results[0]?.displayName, 'Ana');

      const byName = await send(url, 'GET', '/users?q=Reader', ANA);
      assert.equal(byName.status, 200);
      const resultsByName = (await byName.json()) as { username: string }[];
      assert.equal(resultsByName.length, 1);
      assert.equal(resultsByName[0]?.username, 'bob_reads');

      const empty = await send(url, 'GET', '/users?q=x', ANA);
      assert.equal(empty.status, 200);
      assert.deepEqual(await empty.json(), []);

      const unauth = await send(url, 'GET', '/users?q=ana');
      assert.equal(unauth.status, 401);
    });
  });
});
