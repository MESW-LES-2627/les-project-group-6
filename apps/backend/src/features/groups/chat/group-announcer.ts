import type { IUserRepository } from '../../user/user-repository.js';
import type { UserId } from '../../user/user.js';
import type { GroupEvent, GroupEventListener } from '../group/group-events.js';
import type { SystemMessages } from './chat-service.js';

function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// Observer: writes the group's system messages in its chat (F-GRP-02 rule 5) when a
// challenge or club is created, a round starts or a vote opens. The group use cases
// only publish the event, so the wording lives here, next to the chat.
export class GroupAnnouncer implements GroupEventListener {
  constructor(
    private readonly chat: SystemMessages,
    private readonly users: IUserRepository,
  ) {}

  async groupChanged(event: GroupEvent): Promise<void> {
    await this.chat.postSystem(event.groupId, await this.textFor(event));
  }

  private async textFor(event: GroupEvent): Promise<string> {
    switch (event.kind) {
      case 'challenge-created':
        return `${(await this.nameOf(event.by)) ?? 'The admin'} created the challenge`;
      case 'club-started':
        return `${(await this.nameOf(event.by)) ?? 'The admin'} started ${event.clubName}. Round 1: ${event.book}, closes ${formatDay(event.deadline)}.`;
      case 'round-started': {
        const name = await this.nameOf(event.by);
        const who = name ? `admin ${name}` : 'the admin';
        return `${event.book} was selected by ${who}. Round ${event.round} closes ${formatDay(event.deadline)}.`;
      }
      case 'voting-opened':
        return 'Voting for the next book is open. Propose a title and vote.';
    }
  }

  private async nameOf(userId: UserId): Promise<string | null> {
    return (await this.users.findById(userId))?.displayName ?? null;
  }
}
