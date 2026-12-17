import { InvalidValueError } from '../../utils/errors.js';

/** The parts of a profile a reader can show or hide (#287, F-PROF-02). */
export const PROFILE_PARTS = [
  'books',
  'stats',
  'reviews',
  'activity',
  'readingNow',
  'friendsList',
] as const;
export type ProfilePart = (typeof PROFILE_PARTS)[number];

/** Who can see a part: only the reader, their friends, or every reader. */
export const AUDIENCES = ['only_me', 'friends', 'everyone'] as const;
export type Audience = (typeof AUDIENCES)[number];

/** A part with no stored choice counts as `friends`, the same as a private profile. */
export const DEFAULT_AUDIENCE: Audience = 'friends';

/**
 * Parts that never reach strangers (#287): there is no public feed or "reading now", so
 * strangers would only see them through a recommendation rule that does not exist yet.
 * They take `only_me` or `friends`.
 */
export const FRIENDS_ONLY_PARTS: readonly ProfilePart[] = ['activity', 'readingNow'];

/** The widest audience a part can have. */
export const widestAudience = (part: ProfilePart): Audience =>
  FRIENDS_ONLY_PARTS.includes(part) ? 'friends' : 'everyone';

/** The audiences a reader may choose for a part. */
export const audiencesFor = (part: ProfilePart): readonly Audience[] =>
  widestAudience(part) === 'everyone' ? AUDIENCES : AUDIENCES.filter((a) => a !== 'everyone');

/** Caps an audience at what the part allows: `everyone` on a friends-only part is `friends`. */
const capped = (part: ProfilePart, audience: Audience): Audience =>
  audience === 'everyone' ? widestAudience(part) : audience;

export type VisibilityMap = Record<ProfilePart, Audience>;
export type VisibilityChange = Partial<VisibilityMap>;

const isPart = (key: string): key is ProfilePart =>
  (PROFILE_PARTS as readonly string[]).includes(key);
const isAudience = (value: unknown): value is Audience =>
  typeof value === 'string' && (AUDIENCES as readonly string[]).includes(value);
const isObject = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw);

/**
 * Value object: who can see each part of a reader's profile (#287). Immutable: a change
 * returns a new one. The old public/private switch is a shortcut over it: "public" sets
 * every part to `everyone`, "private" sets every part to `friends`.
 */
export class Visibility {
  private constructor(private readonly parts: VisibilityMap) {}

  /** Every part shown to the same audience, capped where a part allows less. */
  static all(audience: Audience): Visibility {
    return new Visibility(
      Object.fromEntries(
        PROFILE_PARTS.map((part) => [part, capped(part, audience)]),
      ) as VisibilityMap,
    );
  }

  /** What a new reader starts with: everything for friends. */
  static default(): Visibility {
    return Visibility.all(DEFAULT_AUDIENCE);
  }

  /** The preset behind the public/private switch. */
  static fromShortcut(shortcut: 'public' | 'private'): Visibility {
    return Visibility.all(shortcut === 'public' ? 'everyone' : DEFAULT_AUDIENCE);
  }

  /**
   * Rebuilds what the database stores. The column's CHECK already allows only the three
   * audiences, so a missing part, or anything unexpected, falls back to `friends`: never
   * more open than the default.
   */
  static fromStored(raw: unknown): Visibility {
    const stored = isObject(raw) ? raw : {};
    return new Visibility(
      Object.fromEntries(
        PROFILE_PARTS.map((part) => [
          part,
          isAudience(stored[part]) ? capped(part, stored[part]) : DEFAULT_AUDIENCE,
        ]),
      ) as VisibilityMap,
    );
  }

  /**
   * Reads a change sent by the reader, e.g. `{ "reviews": "only_me" }`. Unlike
   * `fromStored` it is strict: an unknown part or audience is a 400.
   */
  static parseChange(raw: unknown): VisibilityChange {
    if (!isObject(raw)) {
      throw new InvalidValueError('Visibility must be an object of profile parts');
    }
    const change: VisibilityChange = {};
    for (const [key, value] of Object.entries(raw)) {
      if (!isPart(key)) {
        throw new InvalidValueError(
          `Unknown profile part: ${key}. Use ${PROFILE_PARTS.join(', ')}`,
        );
      }
      if (!isAudience(value) || !audiencesFor(key).includes(value)) {
        throw new InvalidValueError(
          `Visibility of ${key} must be ${audiencesFor(key).join(', ')}, got ${String(value)}`,
        );
      }
      change[key] = value;
    }
    return change;
  }

  audienceOf(part: ProfilePart): Audience {
    return this.parts[part];
  }

  /** A copy with the changed parts; the others keep their audience. */
  with(change: VisibilityChange): Visibility {
    const parts = { ...this.parts };
    for (const part of PROFILE_PARTS) {
      const audience = change[part];
      if (audience) parts[part] = capped(part, audience);
    }
    return new Visibility(parts);
  }

  /**
   * The old switch, worked out from the parts: `public` only when every part is as open
   * as it can be (friends-only parts at `friends`). A mixed profile reads as `private`,
   * so code that only knows the switch hides rather than shows.
   */
  get shortcut(): 'public' | 'private' {
    return PROFILE_PARTS.every((part) => this.parts[part] === widestAudience(part))
      ? 'public'
      : 'private';
  }

  toJSON(): VisibilityMap {
    return { ...this.parts };
  }

  equals(other: Visibility): boolean {
    return PROFILE_PARTS.every((part) => this.parts[part] === other.parts[part]);
  }
}
