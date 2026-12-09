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
  requestChatUpload: vi.fn<typeof import('@/services/api').requestChatUpload>(),
}));
const storage = vi.hoisted(() => ({
  uploadToSignedUrl: vi.fn<(...args: unknown[]) => Promise<{ error: { message: string } | null }>>(
    async () => ({ error: null }),
  ),
}));
const socket = vi.hoisted(() => ({ handlers: null as ChatSocketHandlers | null }));

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  ...api,
}));
vi.mock('@/services/auth', () => ({
  authProvider: { accessToken: async () => null },
  isAuthConfigured: () => false,
  getSupabaseClient: () => ({ storage: { from: () => storage } }),
}));
vi.mock('@/services/chat-socket', () => ({
  connectChatSocket: (_groupId: string, handlers: ChatSocketHandlers) => {
    socket.handlers = handlers;
    return { close: () => {} };
  },
}));

const GROUP = 'g1';
const me = { id: 'u-me', name: 'Demo Reader', initials: 'DR', handle: 'demo' };
const ana = { id: 'u-ana', name: 'Ana Silva', initials: 'AS', handle: 'ana' };

function message(seq: number, overrides: Partial<ApiChatMessage> = {}): ApiChatMessage {
  return {
    id: `m${seq}`,
    seq,
    groupId: GROUP,
    kind: 'text',
    authorId: ana.id,
    clientId: `c-${seq}`,
    body: `message ${seq}`,
    createdAt: '2026-11-02T10:00:00Z',
    editedAt: null,
    deletedAt: null,
    imageUrl: null,
    ...overrides,
  };
}

function mountLive() {
  return mount(GroupChat, {
    props: {
      messages: [],
      me,
      label: 'Message the group',
      placeholder: 'Write…',
      groupId: GROUP,
      members: [me, ana],
    },
  });
}

async function pick(wrapper: ReturnType<typeof mountLive>, file: File) {
  const input = wrapper.get('input[type="file"]');
  Object.defineProperty(input.element, 'files', { configurable: true, value: [file] });
  await input.trigger('change');
}

describe('GroupChat pictures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn<(obj: Blob | MediaSource) => string>(() => 'blob:local');
    URL.revokeObjectURL = vi.fn<(url: string) => void>();
    api.getGroupMessages.mockResolvedValue([]);
  });

  it('shows pictures from history and from the socket, linked to the full image', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { imageUrl: 'https://s/1.png' })]);
    const wrapper = mountLive();
    await flushPromises();
    const link = wrapper.get('a.picture');
    expect(link.attributes('href')).toBe('https://s/1.png');
    expect(link.attributes('target')).toBe('_blank');
    expect(link.get('img').attributes('src')).toBe('https://s/1.png');

    socket.handlers!.onMessage(message(2, { body: '', imageUrl: 'https://s/2.png' }));
    await flushPromises();
    expect(wrapper.findAll('a.picture')).toHaveLength(2);
  });

  it('hides the picture of a deleted message', async () => {
    api.getGroupMessages.mockResolvedValue([message(1, { body: null, imageUrl: null })]);
    const wrapper = mountLive();
    await flushPromises();
    expect(wrapper.find('a.picture').exists()).toBe(false);
    expect(wrapper.text()).toContain('Message deleted');
  });

  it('uploads the picture first and sends its path with an empty caption', async () => {
    api.requestChatUpload.mockResolvedValue({ bucket: 'chat', path: 'g1/p.png', token: 't' });
    api.sendGroupMessage.mockImplementation(async (_g, payload) =>
      message(5, {
        authorId: me.id,
        clientId: payload.clientId,
        body: '',
        imageUrl: 'https://s/p.png',
      }),
    );
    const wrapper = mountLive();
    await flushPromises();

    const file = new File(['x'], 'p.png', { type: 'image/png' });
    await pick(wrapper, file);
    await wrapper.get('form.composer').trigger('submit');
    await flushPromises();

    expect(api.requestChatUpload).toHaveBeenCalledWith(GROUP, {
      contentType: 'image/png',
      size: 1,
    });
    expect(storage.uploadToSignedUrl).toHaveBeenCalledWith('g1/p.png', 't', file, {
      contentType: 'image/png',
    });
    expect(api.sendGroupMessage).toHaveBeenCalledWith(GROUP, {
      clientId: expect.any(String),
      body: '',
      imagePath: 'g1/p.png',
    });
    expect(wrapper.get('a.picture').attributes('href')).toBe('https://s/p.png');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');
  });

  it('marks the message as not sent when the upload fails', async () => {
    api.requestChatUpload.mockRejectedValue(new Error('Not a member'));
    const wrapper = mountLive();
    await flushPromises();
    await pick(wrapper, new File(['x'], 'p.png', { type: 'image/png' }));
    await wrapper.get('form.composer').trigger('submit');
    await flushPromises();

    expect(api.sendGroupMessage).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toBe('Not a member');
    expect(wrapper.text()).toContain('Not sent.');
  });

  it('lets the author clear the caption of a picture message', async () => {
    api.getGroupMessages.mockResolvedValue([
      message(1, { authorId: me.id, body: 'caption', imageUrl: 'https://s/1.png' }),
    ]);
    api.editGroupMessage.mockResolvedValue(
      message(1, { authorId: me.id, body: '', imageUrl: 'https://s/1.png', editedAt: 'x' }),
    );
    const wrapper = mountLive();
    await flushPromises();
    await wrapper.get('button[aria-label="Message actions"]').trigger('click');
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Edit')!
      .trigger('click');
    await wrapper.get('input[aria-label="Edit message"]').setValue('');
    await wrapper.get('form.edit-form').trigger('submit');
    await flushPromises();

    expect(api.editGroupMessage).toHaveBeenCalledWith(GROUP, 'm1', '');
  });
});
