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

  /** Every part shown to the same audience. */
  static all(audience: Audience): Visibility {
    return new Visibility(
      Object.fromEntries(PROFILE_PARTS.map((part) => [part, audience])) as VisibilityMap,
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
          isAudience(stored[part]) ? stored[part] : DEFAULT_AUDIENCE,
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
      if (!isAudience(value)) {
        throw new InvalidValueError(
          `Visibility of ${key} must be ${AUDIENCES.join(', ')}, got ${String(value)}`,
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
    return new Visibility({ ...this.parts, ...change });
  }

  /**
   * The old switch, worked out from the parts: `public` only when every part is shown to
   * everyone. A mixed profile reads as `private`, so code that only knows the switch
   * hides rather than shows.
   */
  get shortcut(): 'public' | 'private' {
    return PROFILE_PARTS.every((part) => this.parts[part] === 'everyone') ? 'public' : 'private';
  }

  toJSON(): VisibilityMap {
    return { ...this.parts };
  }

  equals(other: Visibility): boolean {
    return PROFILE_PARTS.every((part) => this.parts[part] === other.parts[part]);
  }
}
