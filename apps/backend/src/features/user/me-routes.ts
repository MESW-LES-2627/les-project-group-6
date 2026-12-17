import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { currentIdentity, currentUser, currentUserId } from '../../middleware/auth.js';
import { ReadingStreak } from '../statistics/reading-streak.js';
import { StreakService, type StreakStatusDto } from '../statistics/streak-service.js';
import type { User } from './user.js';
import type { UserService } from './user-service.js';
import type { VisibilityMap } from './visibility.js';

export interface MeDto {
  id: string;
  email: string;
  username: string;
  displayName: string;
  bio: string | null;
  timezone: string;
  photoUrl: string | null;
  profileVisibility: string;
  /** #287: who can see each part of the profile. */
  visibility: VisibilityMap;
  /** #180: may open the moderation queue. */
  isPlatformAdmin: boolean;
  createdAt: string;
  streakType: string;
  /** Live streak: 0 once a whole day was missed (F-READ-04). */
  currentStreak: number;
  longestStreak: number;
  /** Today already counts for the streak. */
  readToday: boolean;
}

export const toMeDto = (user: User, streak: StreakStatusDto): MeDto => ({
  id: user.id.value,
  email: user.email.value,
  username: user.username.value,
  displayName: user.displayName,
  bio: user.bio,
  timezone: user.timezone,
  photoUrl: user.photoUrl,
  profileVisibility: user.profileVisibility,
  visibility: user.visibility.toJSON(),
  isPlatformAdmin: user.isPlatformAdmin,
  createdAt: user.createdAt.toISOString(),
  streakType: streak.streakType,
  currentStreak: streak.currentStreak,
  longestStreak: streak.longestStreak,
  readToday: streak.readToday,
});

/**
 * The signed-in reader's own profile (F-AUTH-01). `POST /me` only needs a valid
 * token (the row does not exist yet); `GET`/`PATCH` need the row.
 */
export function meRoutes(
  users: UserService,
  authenticated: RequestHandler,
  withUser: RequestHandler,
  streaks?: StreakService,
): Router {
  const router = Router();

  // The live streak of a reader; a new reader, or one without a streak service, has none yet.
  const streakOf = async (user: User): Promise<StreakStatusDto> =>
    streaks
      ? streaks.statusFor(user)
      : StreakService.statusOf(ReadingStreak.startFor(user.id), user.timezone, new Date());

  // Public: the sign-up form checks the username before creating the account.
  // Limited per IP so the route cannot be used to list which usernames exist.
  const usernameChecks = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: 'Too many username checks, try again in a minute',
      code: 'TOO_MANY_REQUESTS',
    },
  });
  router.get('/usernames/:username/availability', usernameChecks, async (req, res) => {
    res.status(200).json({ available: await users.isUsernameAvailable(req.params.username) });
  });

  router.post('/me', authenticated, async (req, res) => {
    const { username, displayName, timezone } = req.body ?? {};
    const user = await users.createProfile(currentIdentity(res), {
      username,
      displayName,
      timezone,
    });
    res.status(201).json(toMeDto(user, await streakOf(user)));
  });

  router.get('/me', authenticated, withUser, async (_req, res) => {
    const user = currentUser(res);
    res.status(200).json(toMeDto(user, await streakOf(user)));
  });

  router.get('/me/streak', authenticated, withUser, async (_req, res) => {
    const user = currentUser(res);
    const summary = streaks
      ? await streaks.summaryFor(user)
      : StreakService.emptySummary(user, new Date());
    res.status(200).json(summary);
  });

  router.patch('/me', authenticated, withUser, async (req, res) => {
    const { displayName, timezone, bio, profileVisibility, visibility } = req.body ?? {};
    const updated = await users.updateProfile(currentUser(res), {
      displayName,
      timezone,
      bio,
      profileVisibility,
      visibility,
    });
    res.status(200).json(toMeDto(updated, await streakOf(updated)));
  });

  router.get('/users', authenticated, withUser, async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const results = await users.searchUsers(query);
    res.status(200).json(results);
  });

  router.get('/users/:username', authenticated, withUser, async (req, res) => {
    const profile = await users.getProfileByUsername(req.params.username, currentUserId(res));
    res.status(200).json(profile);
  });

  return router;
}
