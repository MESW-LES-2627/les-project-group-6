import { eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { users } from '../../database/schema.js';
import { BusinessRuleViolationError } from '../../utils/errors.js';
import { Email, User, UserId, Username, UsernameTakenError, withoutHandle } from './user.js';
import { Visibility } from './visibility.js';

export interface IUserRepository {
  findById(id: UserId): Promise<User | null>;
  /** Matches ignoring case, since usernames are unique case-insensitively. */
  findByUsername(username: Username): Promise<User | null>;
  /** The users with these ids, in no particular order; unknown ids are left out. */
  findByIds(ids: UserId[]): Promise<User[]>;
  /** Searches users by username or display name (case-insensitive substring match). */
  search(query: string, limit: number): Promise<User[]>;
  /** Inserts a new user only; throws if the id, username or email is already used. */
  add(user: User): Promise<void>;
  /** Inserts or updates; throws `UsernameTakenError` if another user holds the username. */
  save(user: User): Promise<void>;
}

/** Translates a unique violation on `users` into the matching domain error. */
function uniqueViolation(error: unknown): Error | null {
  const cause = (error as { cause?: unknown })?.cause ?? error;
  const { code, constraint } = (cause ?? {}) as { code?: string; constraint?: string };
  if (code !== '23505' || !constraint) return null;
  if (constraint.startsWith('users_username')) return new UsernameTakenError();
  if (constraint === 'users_email_key') {
    return new BusinessRuleViolationError('This email is already registered');
  }
  if (constraint === 'users_pkey')
    return new BusinessRuleViolationError('Your profile already exists');
  return null;
}

type UserRow = typeof users.$inferSelect;

// Data Mapper: the only place that knows both the users row and the User entity. The
// streak columns belong to `ReadingStreak` (statistics/streak-repository.ts).
function toDomain(row: UserRow): User {
  return User.reconstitute({
    id: UserId.of(row.id),
    email: Email.of(row.email),
    username: Username.of(row.username),
    displayName: row.displayName,
    photoUrl: row.photoUrl,
    bio: row.bio,
    timezone: row.timezone,
    // #287: the parts are the truth; `profile_visibility` is only kept in step for now.
    visibility: Visibility.fromStored(row.visibility),
    // Read only: `toRow` never writes it, so only SQL grants or removes the role (#180).
    isPlatformAdmin: row.isPlatformAdmin,
    createdAt: row.createdAt ? new Date(row.createdAt) : new Date(),
  });
}

function toRow(user: User): typeof users.$inferInsert {
  return {
    id: user.id.value,
    email: user.email.value,
    username: user.username.value,
    displayName: user.displayName,
    photoUrl: user.photoUrl,
    bio: user.bio,
    timezone: user.timezone,
    // Kept in step with the parts (#287) until every reader of the old column is gone.
    profileVisibility: user.profileVisibility,
    visibility: user.visibility.toJSON(),
    createdAt: user.createdAt.toISOString(),
  };
}

export class DrizzleUserRepository implements IUserRepository {
  constructor(private readonly db: NodePgDatabase) {}

  async findById(id: UserId): Promise<User | null> {
    const rows = await this.db.select().from(users).where(eq(users.id, id.value)).limit(1);
    const row = rows[0];
    return row ? toDomain(row) : null;
  }

  async findByUsername(username: Username): Promise<User | null> {
    const rows = await this.db
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = lower(${username.value})`)
      .limit(1);
    const row = rows[0];
    return row ? toDomain(row) : null;
  }

  async findByIds(ids: UserId[]): Promise<User[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select()
      .from(users)
      .where(
        inArray(
          users.id,
          ids.map((id) => id.value),
        ),
      );
    return rows.map(toDomain);
  }

  async search(query: string, limit: number): Promise<User[]> {
    const trimmed = withoutHandle(query);
    if (!trimmed) return [];
    const pattern = `%${trimmed.toLowerCase()}%`;
    const rows = await this.db
      .select()
      .from(users)
      .where(
        sql`lower(${users.username}) LIKE ${pattern} OR lower(${users.displayName}) LIKE ${pattern}`,
      )
      .orderBy(
        sql`CASE WHEN lower(${users.username}) = lower(${trimmed}) THEN 0 WHEN lower(${users.username}) LIKE ${trimmed.toLowerCase() + '%'} THEN 1 ELSE 2 END`,
        users.displayName,
      )
      .limit(limit);
    return rows.map(toDomain);
  }

  async add(user: User): Promise<void> {
    try {
      await this.db.insert(users).values(toRow(user));
    } catch (error) {
      throw uniqueViolation(error) ?? error;
    }
  }

  async save(user: User): Promise<void> {
    try {
      await this.upsert(toRow(user));
    } catch (error) {
      throw uniqueViolation(error) ?? error;
    }
  }

  private async upsert(row: typeof users.$inferInsert): Promise<void> {
    await this.db
      .insert(users)
      .values(row)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          displayName: row.displayName,
          photoUrl: row.photoUrl,
          bio: row.bio,
          timezone: row.timezone,
          profileVisibility: row.profileVisibility,
          visibility: row.visibility,
        },
      });
  }
}
