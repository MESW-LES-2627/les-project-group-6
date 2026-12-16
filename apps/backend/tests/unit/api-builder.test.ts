// @req F-AUTH-01
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import express, { type Router } from 'express';
import { ApiBuilder, type ApiDependencies } from '../../src/api/api-builder.js';
import type { ChatService } from '../../src/features/groups/chat/chat-service.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import {
  InMemoryBookRepository,
  InMemoryChatMessageRepository,
  InMemoryGroupMembership,
  InMemoryUserRepository,
} from '../helpers/in-memory-repositories.js';

const READER = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a41';

const serve = (router: Router) => express().use(express.json()).use(router).use(errorHandler);

describe('ApiBuilder', () => {
  let deps: ApiDependencies;

  beforeEach(async () => {
    const users = new InMemoryUserRepository();
    await users.save(
      User.register({
        id: UserId.of(READER),
        email: Email.of('reader@example.com'),
        username: Username.of('reader'),
        displayName: 'Reader',
      }),
    );
    deps = {
      authProvider: new FakeAuthProvider(),
      userRepository: users,
      bookRepository: new InMemoryBookRepository(),
    };
  });

  test('mounts only the contexts whose step was called', async () => {
    const withoutBooks = new ApiBuilder(deps).withHealth().build();
    await withApp(serve(withoutBooks), async (url) => {
      const res = await fetch(`${url}/book?q=dune`, { headers: authHeader(READER) });
      assert.equal(res.status, 404);
    });

    const withBooks = new ApiBuilder(deps).withHealth().withBooks().build();
    await withApp(serve(withBooks), async (url) => {
      const res = await fetch(`${url}/book?q=dune`, { headers: authHeader(READER) });
      assert.equal(res.status, 200);
    });
  });

  test('skips a step whose dependencies are missing', async () => {
    const router = new ApiBuilder({ authProvider: new FakeAuthProvider() }).withBooks().build();
    await withApp(serve(router), async (url) => {
      const res = await fetch(`${url}/book?q=dune`, { headers: authHeader(READER) });
      assert.equal(res.status, 403);
      assert.equal(((await res.json()) as { code: string }).code, 'PROFILE_REQUIRED');
    });
  });

  test('keeps public routes public and guards the rest, whatever the step order', async () => {
    const router = new ApiBuilder(deps).withBooks().withHealth().build();
    await withApp(serve(router), async (url) => {
      assert.equal((await fetch(`${url}/health`)).status, 200);
      assert.equal((await fetch(`${url}/book?q=dune`)).status, 401);
    });
  });

  test('hands the chat service to onChatService once, when the chat can be built', () => {
    const received: ChatService[] = [];
    new ApiBuilder({
      ...deps,
      chatMessageRepository: new InMemoryChatMessageRepository(),
      groupMembership: new InMemoryGroupMembership(),
      onChatService: (chat) => received.push(chat),
    })
      .withChat()
      .withGroups()
      .build();
    assert.equal(received.length, 1);

    new ApiBuilder({ ...deps, onChatService: (chat) => received.push(chat) }).build();
    assert.equal(received.length, 1);
  });
});
