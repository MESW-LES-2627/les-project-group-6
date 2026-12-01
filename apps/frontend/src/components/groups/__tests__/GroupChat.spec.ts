// @req F-GRP-02
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiChatMessage } from '@/services/api';
import type { ChatSocketHandlers } from '@/services/chat-socket';
import GroupChat from '../GroupChat.vue';

const api = vi.hoisted(() => ({
  getGroupMessages: vi.fn<typeof import('@/services/api').getGroupMessages>(),
  sendGroupMessage: vi.fn<typeof import('@/services/api').sendGroupMessage>(),
  editGroupMessage: vi.fn<typeof import('@/services/api').editGroupMessage>(),
  deleteGroupMessage: vi.fn<typeof import('@/services/api').deleteGroupMessage>(),
}));
const socket = vi.hoisted(() => ({
  handlers: null as ChatSocketHandlers | null,
  close: vi.fn<() => void>(),
}));

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  ...api,
}));
vi.mock('@/services/chat-socket', () => ({
  connectChatSocket: (_groupId: string, handlers: ChatSocketHandlers) => {
    socket.handlers = handlers;
    return { close: socket.close };
  },
}));

const GROUP = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01';
const me = { id: 'u-me', name: 'Demo Reader', initials: 'DR', handle: 'demo' };
const ana = { id: 'u-ana', name: 'Ana Silva', initials: 'AS', handle: 'ana' };

function message(seq: number, overrides: Partial<ApiChatMessage> = {}): ApiChatMessage {
  return {
    id: `m-${seq}`,
    seq,
    groupId: GROUP,
    kind: 'text',
    authorId: ana.id,
    clientId: `c-${seq}`,
    body: `message ${seq}`,
    createdAt: '2026-11-02T10:00:00Z',
    editedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

/** The list item that shows `text`, whose menu and message it owns. */
function itemFor(wrapper: ReturnType<typeof mountLive>, text: string) {
  return wrapper.findAll('.messages > li').find((li) => li.text().includes(text))!;
}

async function openMenu(item: ReturnType<typeof itemFor>) {
  await item.get('button[aria-label="Message actions"]').trigger('click');
}

function mountLive(isAdmin = false) {
  return mount(GroupChat, {
    props: {
      messages: [],
      me,
      label: 'Message the group',
      placeholder: 'Write…',
      groupId: GROUP,
      members: [me, ana],
      isAdmin,
    },
  });
}

/** jsdom has no layout, so give the scroller the sizes the component reads. */
function setScrollSize(list: HTMLElement, scrollHeight: number, clientHeight: number) {
  Object.defineProperty(list, 'scrollHeight', { configurable: true, value: scrollHeight });
  Object.defineProperty(list, 'clientHeight', { configurable: true, value: clientHeight });
}

describe('GroupChat (live)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getGroupMessages.mockResolvedValue([
      message(1, {
        kind: 'system',
        authorId: null,
        clientId: null,
        body: 'Ana created the challenge',
      }),
      message(2),
    ]);
  });

  it('loads the history and shows pushed messages once', async () => {
    const wrapper = mountLive();
    await flushPromises();
    expect(wrapper.text()).toContain('System · Ana created the challenge');
    expect(wrapper.text()).toContain('Ana Silva');

    socket.handlers!.onMessage(message(3));
    socket.handlers!.onMessage(message(3));
    await flushPromises();
    expect(wrapper.findAll('.messages > li')).toHaveLength(3);
  });

  it('shows the sender name on every message loaded when the chat opens', async () => {
    api.getGroupMessages.mockResolvedValue([message(1), message(2, { authorId: me.id })]);
    const wrapper = mountLive();
    await flushPromises();

    const items = wrapper.findAll('.messages > li');
    expect(items[0]!.get('.name').text()).toBe('Ana Silva');
    expect(items[0]!.find('.you').exists()).toBe(false);
    expect(items[1]!.get('.name').text()).toBe('Demo Reader');
    expect(items[1]!.get('.you').text()).toBe('You');
  });

  it('shows the sender name on a message received live', async () => {
    const wrapper = mountLive();
    await flushPromises();

    socket.handlers!.onMessage(message(3, { body: 'Live hello' }));
    await flushPromises();

    const item = wrapper.findAll('.messages > li').find((li) => li.text().includes('Live hello'))!;
    expect(item.get('.name').text()).toBe('Ana Silva');
    expect(item.find('.you').exists()).toBe(false);
  });

  it('does not put a sender name on a system message', async () => {
    const wrapper = mountLive();
    await flushPromises();

    expect(wrapper.get('.system').find('.name').exists()).toBe(false);
  });

  it('opens at the newest message', async () => {
    const wrapper = mountLive();
    const list = wrapper.get('.messages').element as HTMLElement;
    setScrollSize(list, 1200, 400);
    await flushPromises();

    expect(list.scrollTop).toBe(1200);
  });

  it('follows new messages while the reader is at the bottom', async () => {
    const wrapper = mountLive();
    const list = wrapper.get('.messages').element as HTMLElement;
    setScrollSize(list, 1200, 400);
    await flushPromises();

    socket.handlers!.onMessage(message(3));
    await flushPromises();

    expect(list.scrollTop).toBe(1200);
    expect(wrapper.find('.new-messages').exists()).toBe(false);
  });

  it('keeps the reader in place and offers a jump when a message arrives while scrolled up', async () => {
    const wrapper = mountLive();
    const list = wrapper.get('.messages').element as HTMLElement;
    setScrollSize(list, 1200, 400);
    await flushPromises();

    list.scrollTop = 120;
    await wrapper.get('.messages').trigger('scroll');
    expect(wrapper.find('.new-messages').exists()).toBe(false);

    socket.handlers!.onMessage(message(3));
    await flushPromises();

    expect(list.scrollTop).toBe(120);
    const jump = wrapper.get('.new-messages');
    expect(jump.text()).toContain('New messages');

    await jump.trigger('click');
    expect(list.scrollTop).toBe(1200);
    expect(wrapper.find('.new-messages').exists()).toBe(false);
  });

  it('catches up from the last seq after the socket (re)joins', async () => {
    mountLive();
    await flushPromises();
    api.getGroupMessages.mockResolvedValue([message(3)]);
    socket.handlers!.onJoined();
    await flushPromises();
    expect(api.getGroupMessages).toHaveBeenLastCalledWith(GROUP, { after: 2 });
  });

  it('sends with a client id and replaces the pending copy with the stored one', async () => {
    api.sendGroupMessage.mockImplementation(async (_g, payload) =>
      message(3, { authorId: me.id, clientId: payload.clientId, body: payload.body }),
    );
    const wrapper = mountLive();
    await flushPromises();

    await wrapper.get('input').setValue('  Hello  ');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    const [, payload] = api.sendGroupMessage.mock.calls[0]!;
    expect(payload.body).toBe('Hello');
    // The push of the same message arrives after the response: still one copy.
    socket.handlers!.onMessage(
      message(3, { authorId: me.id, clientId: payload.clientId, body: 'Hello' }),
    );
    await flushPromises();
    expect(wrapper.findAll('.messages > li')).toHaveLength(3);
    expect(wrapper.text()).not.toContain('Sending…');
  });

  it('offers a retry when sending fails', async () => {
    api.sendGroupMessage.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mountLive();
    await flushPromises();
    await wrapper.get('input').setValue('Hello');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('Not sent.');

    api.sendGroupMessage.mockResolvedValueOnce(message(3, { authorId: me.id, body: 'Hello' }));
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Retry')!
      .trigger('click');
    await flushPromises();
    const [, first] = api.sendGroupMessage.mock.calls[0]!;
    const [, second] = api.sendGroupMessage.mock.calls[1]!;
    expect(second.clientId).toBe(first.clientId);
  });

  it('offers the actions menu only where the reader may act', async () => {
    api.getGroupMessages.mockResolvedValue([message(1), message(2, { authorId: me.id })]);
    const member = mountLive();
    await flushPromises();
    expect(member.findAll('button[aria-label="Message actions"]')).toHaveLength(1);
    expect(itemFor(member, 'message 1').find('button[aria-label="Message actions"]').exists()).toBe(
      false,
    );

    const admin = mountLive(true);
    await flushPromises();
    expect(admin.findAll('button[aria-label="Message actions"]')).toHaveLength(2);
  });

  it('shows Edit and Delete on my own message', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { authorId: me.id, body: 'Mine' })]);
    const wrapper = mountLive();
    await flushPromises();

    const item = itemFor(wrapper, 'Mine');
    await openMenu(item);

    const actions = item.findAll('[role="menuitem"]').map((b) => b.text());
    expect(actions).toEqual(['Edit', 'Delete']);
  });

  it('closes the menu when the three-dot button is clicked again', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { authorId: me.id, body: 'Mine' })]);
    const wrapper = mountLive();
    await flushPromises();

    const item = itemFor(wrapper, 'Mine');
    const button = item.get('button[aria-label="Message actions"]');
    await button.trigger('click');
    expect(item.find('[role="menu"]').exists()).toBe(true);
    await button.trigger('click');
    expect(item.find('[role="menu"]').exists()).toBe(false);
  });

  it('gives the admin Delete but not Edit on someone else’s message', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { authorId: ana.id, body: 'Theirs' })]);
    const wrapper = mountLive(true);
    await flushPromises();

    const item = itemFor(wrapper, 'Theirs');
    await openMenu(item);

    const actions = item.findAll('[role="menuitem"]').map((b) => b.text());
    expect(actions).toEqual(['Delete']);
  });

  it('edits my message through the API and marks it edited', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { authorId: me.id, body: 'See you at 7' })]);
    api.editGroupMessage.mockImplementation(async (_groupId, _id, body) =>
      message(1, { authorId: me.id, body, editedAt: '2026-11-02T10:05:00Z' }),
    );
    const wrapper = mountLive();
    await flushPromises();

    const item = itemFor(wrapper, 'See you at 7');
    await openMenu(item);
    await item
      .findAll('[role="menuitem"]')
      .find((b) => b.text() === 'Edit')!
      .trigger('click');

    const input = item.get('input[aria-label="Edit message"]');
    expect((input.element as HTMLInputElement).value).toBe('See you at 7');
    await input.setValue('  See you at 8  ');
    await item.get('form').trigger('submit');
    await flushPromises();

    expect(api.editGroupMessage).toHaveBeenCalledWith(GROUP, 'm-1', 'See you at 8');
    const updated = itemFor(wrapper, 'See you at 8');
    expect(updated.find('input[aria-label="Edit message"]').exists()).toBe(false);
    expect(updated.text()).toContain('edited');
  });

  it('cancels an edit without changing the message', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { authorId: me.id, body: 'Original' })]);
    const wrapper = mountLive();
    await flushPromises();

    const item = itemFor(wrapper, 'Original');
    await openMenu(item);
    await item
      .findAll('[role="menuitem"]')
      .find((b) => b.text() === 'Edit')!
      .trigger('click');
    await item.get('input[aria-label="Edit message"]').setValue('Changed');
    await item
      .findAll('button')
      .find((b) => b.text() === 'Cancel')!
      .trigger('click');
    await flushPromises();

    expect(api.editGroupMessage).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Original');
    expect(wrapper.text()).not.toContain('Changed');
  });

  it('keeps the editor open and shows the error when editing fails', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { authorId: me.id, body: 'Original' })]);
    api.editGroupMessage.mockRejectedValueOnce(new Error('Forbidden'));
    const wrapper = mountLive();
    await flushPromises();

    const item = itemFor(wrapper, 'Original');
    await openMenu(item);
    await item
      .findAll('[role="menuitem"]')
      .find((b) => b.text() === 'Edit')!
      .trigger('click');
    await item.get('input[aria-label="Edit message"]').setValue('Changed');
    await item.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('Forbidden');
    const editor = item.get('input[aria-label="Edit message"]');
    expect((editor.element as HTMLInputElement).value).toBe('Changed');
  });

  it('shows an edit pushed by the socket to every member', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { body: 'Before' })]);
    const wrapper = mountLive();
    await flushPromises();

    socket.handlers!.onEdited(
      message(1, { body: 'See you at 8', editedAt: '2026-11-02T10:05:00Z' }),
    );
    await flushPromises();

    expect(wrapper.text()).toContain('See you at 8');
    expect(wrapper.text()).toContain('edited');
    expect(wrapper.text()).not.toContain('Before');
  });

  it('marks a message deleted when told by the socket', async () => {
    const wrapper = mountLive();
    await flushPromises();
    socket.handlers!.onDeleted({ id: 'm-2', groupId: GROUP, seq: 2 });
    await flushPromises();
    expect(wrapper.text()).toContain('Message deleted');
    expect(wrapper.text()).not.toContain('message 2');
  });

  it('closes the socket when it leaves the page', async () => {
    const wrapper = mountLive();
    await flushPromises();
    wrapper.unmount();
    expect(socket.close).toHaveBeenCalled();
  });

  it('deletes own message through the API and shows it as deleted', async () => {
    api.deleteGroupMessage.mockResolvedValueOnce(undefined as never);
    api.getGroupMessages.mockResolvedValue([message(1, { authorId: me.id, body: 'Oops' })]);
    const wrapper = mountLive();
    await flushPromises();

    const item = itemFor(wrapper, 'Oops');
    await openMenu(item);
    await item
      .findAll('[role="menuitem"]')
      .find((b) => b.text() === 'Delete')!
      .trigger('click');
    await flushPromises();

    expect(api.deleteGroupMessage).toHaveBeenCalledWith(GROUP, 'm-1');
    expect(wrapper.text()).toContain('Message deleted');
    expect(wrapper.text()).not.toContain('Oops');
  });

  it('keeps the message and shows the error when deleting fails', async () => {
    api.deleteGroupMessage.mockRejectedValueOnce(new Error('Forbidden'));
    api.getGroupMessages.mockResolvedValue([message(1, { authorId: me.id, body: 'Oops' })]);
    const wrapper = mountLive();
    await flushPromises();

    const item = itemFor(wrapper, 'Oops');
    await openMenu(item);
    await item
      .findAll('[role="menuitem"]')
      .find((b) => b.text() === 'Delete')!
      .trigger('click');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('Forbidden');
    expect(wrapper.text()).toContain('Oops');
  });
});
