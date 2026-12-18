import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import type { IUserRepository } from '../../src/features/user/user-repository.js';
import { Visibility, type VisibilityChange } from '../../src/features/user/visibility.js';

/**
 * A `findByIds` for services that only need readers' privacy settings (#287). Every id
 * is a reader with the default settings (all `friends`) unless `set` changed some parts.
 */
export class FakeVisibilityLookup implements Pick<IUserRepository, 'findByIds'> {
  private readonly settings = new Map<string, VisibilityChange>();

  set(id: UserId, change: VisibilityChange): void {
    this.settings.set(id.value, change);
  }

  async findByIds(ids: UserId[]): Promise<User[]> {
    return ids.map((id) =>
      User.reconstitute({
        id,
        email: Email.of(`${id.value}@example.com`),
        username: Username.of(`u${id.value.slice(0, 8)}`),
        displayName: 'Reader',
        photoUrl: null,
        bio: null,
        timezone: 'Europe/Lisbon',
        visibility: Visibility.default().with(this.settings.get(id.value) ?? {}),
        createdAt: new Date(),
      }),
    );
  }
}
