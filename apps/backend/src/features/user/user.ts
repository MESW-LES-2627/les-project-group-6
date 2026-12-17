import crypto from 'node:crypto';
import { BusinessRuleViolationError, InvalidValueError } from '../../utils/errors.js';
import { Uuid } from '../../utils/uuid.js';
import { Visibility, type VisibilityChange } from './visibility.js';

export class UserId extends Uuid {
  declare private readonly brand: 'UserId';

  static of(raw: unknown): UserId {
    return new UserId(Uuid.parse(raw, 'user id'));
  }

  static generate(): UserId {
    return new UserId(crypto.randomUUID());
  }
}

export class InvalidEmailError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Invalid email: ${String(raw)}`);
  }
}

export class Email {
  private constructor(readonly value: string) {}

  static of(raw: unknown): Email {
    const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new InvalidEmailError(raw);
    }
    return new Email(email);
  }

  equals(other: Email): boolean {
    return this.value === other.value;
  }
}

export class InvalidUsernameError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Username must be 3-50 letters, digits, '_' or '.', got ${String(raw)}`);
  }
}

/** Text as a reader types a username or a search for one: trimmed, without a leading `@`. */
export function withoutHandle(raw: string): string {
  return raw.trim().replace(/^@/, '');
}

export class Username {
  private constructor(readonly value: string) {}

  static of(raw: unknown): Username {
    if (typeof raw !== 'string' || !/^[A-Za-z0-9_.]{3,50}$/.test(raw)) {
      throw new InvalidUsernameError(raw);
    }
    return new Username(raw);
  }

  /**
   * A username as a reader types it (`  @ana_reads `): the spaces around it and a
   * leading `@` are ignored before it is validated.
   */
  static parse(raw: unknown): Username {
    return Username.of(typeof raw === 'string' ? withoutHandle(raw) : raw);
  }

  equals(other: Username): boolean {
    return this.value === other.value;
  }
}

/** Usernames are unique ignoring case (`Ana_Reads` and `ana_reads` are the same). */
export class UsernameTakenError extends BusinessRuleViolationError {
  constructor() {
    super('This username is already taken', 'USERNAME_TAKEN');
  }
}

/** Longest bio a reader can write (F-PROF-01). */
export const MAX_BIO_LENGTH = 160;

export const DEFAULT_TIMEZONE = 'Europe/Lisbon';

/** An IANA time zone name such as `Europe/Lisbon`, as reported by the browser. */
export function validTimezone(raw: unknown): string {
  if (typeof raw !== 'string' || raw.trim() === '' || raw.length > 100) {
    throw new InvalidValueError(`Invalid timezone: ${String(raw)}`);
  }
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: raw.trim() }).resolvedOptions().timeZone;
  } catch {
    throw new InvalidValueError(`Invalid timezone: ${raw}`);
  }
}

export type ProfileVisibility = 'private' | 'public';

export interface NewUserProps {
  // The identity is issued by Supabase Auth, so registration receives it.
  id: UserId;
  email: Email;
  username: Username;
  displayName: string;
  timezone?: string;
}

export interface UserState {
  id: UserId;
  email: Email;
  username: Username;
  displayName: string;
  photoUrl: string | null;
  bio: string | null;
  timezone: string;
  /**
   * The old public/private switch. Only read when `visibility` is not given, so code
   * that builds a user the old way keeps working (#287).
   */
  profileVisibility?: ProfileVisibility;
  /** #287: who can see each part of the profile. */
  visibility?: Visibility;
  /** #180: may moderate reader-added books. Granted with SQL, never by the app. */
  isPlatformAdmin?: boolean;
  createdAt: Date;
}

export class User {
  readonly id: UserId;
  readonly email: Email;
  readonly username: Username;
  private _displayName: string;
  private _photoUrl: string | null;
  private _bio: string | null;
  private _timezone: string;
  private _visibility: Visibility;
  readonly isPlatformAdmin: boolean;
  readonly createdAt: Date;

  private constructor(state: UserState) {
    this.id = state.id;
    this.email = state.email;
    this.username = state.username;
    this._displayName = state.displayName;
    this._photoUrl = state.photoUrl;
    this._bio = state.bio;
    this._timezone = state.timezone;
    this._visibility =
      state.visibility ?? Visibility.fromShortcut(state.profileVisibility ?? 'private');
    this.isPlatformAdmin = state.isPlatformAdmin ?? false;
    this.createdAt = state.createdAt;
  }

  /** A new reader joins with a private profile. Their streak lives in `ReadingStreak`. */
  static register(props: NewUserProps): User {
    return new User({
      id: props.id,
      email: props.email,
      username: props.username,
      displayName: User.validDisplayName(props.displayName),
      photoUrl: null,
      bio: null,
      timezone: props.timezone === undefined ? DEFAULT_TIMEZONE : validTimezone(props.timezone),
      visibility: Visibility.default(),
      createdAt: new Date(),
    });
  }

  /** Rebuilds a user that already exists (used by the repository). */
  static reconstitute(state: UserState): User {
    return new User(state);
  }

  get displayName(): string {
    return this._displayName;
  }

  get photoUrl(): string | null {
    return this._photoUrl;
  }

  get bio(): string | null {
    return this._bio;
  }

  get timezone(): string {
    return this._timezone;
  }

  /** The old switch, worked out from the parts: `public` only when all are `everyone`. */
  get profileVisibility(): ProfileVisibility {
    return this._visibility.shortcut;
  }

  /** #287: who can see each part of the profile. */
  get visibility(): Visibility {
    return this._visibility;
  }

  /** #287: changes the parts given; the others keep their audience. */
  changeVisibility(change: VisibilityChange): void {
    this._visibility = this._visibility.with(change);
  }

  rename(displayName: string): void {
    this._displayName = User.validDisplayName(displayName);
  }

  /** Sets the short bio shown on the profile (F-PROF-01); empty or null clears it. */
  describe(bio: unknown): void {
    if (bio === null) {
      this._bio = null;
      return;
    }
    if (typeof bio !== 'string') throw new InvalidValueError('Bio must be text');
    const text = bio.trim();
    if (text.length > MAX_BIO_LENGTH) {
      throw new InvalidValueError(`Bio must be at most ${MAX_BIO_LENGTH} characters`);
    }
    this._bio = text === '' ? null : text;
  }

  /** The profile picture's URL, or null to show the initials again (F-PROF-01). */
  changePhoto(url: string | null): void {
    this._photoUrl = url;
  }

  moveTo(timezone: string): void {
    this._timezone = validTimezone(timezone);
  }

  /** The "public" shortcut: every part shown to every reader. */
  makeProfilePublic(): void {
    this._visibility = Visibility.fromShortcut('public');
  }

  /** The "private" shortcut: every part shown to friends only. */
  makeProfilePrivate(): void {
    this._visibility = Visibility.fromShortcut('private');
  }

  private static validDisplayName(raw: string): string {
    const name = raw.trim();
    if (name === '' || name.length > 255) {
      throw new InvalidValueError('Display name must have between 1 and 255 characters');
    }
    return name;
  }
}
