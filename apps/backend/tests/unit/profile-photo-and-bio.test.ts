// @req F-PROF-01
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { InvalidImageError } from '../../src/features/image-upload/image.js';
import { ImageUploads } from '../../src/features/image-upload/image-uploads.js';
import { ProfilePhotoService } from '../../src/features/user/profile-photo-service.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { InvalidValueError, NotFoundError } from '../../src/utils/errors.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { InMemoryImageStorage, InMemoryUserRepository } from '../helpers/in-memory-repositories.js';

const USER_ID = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a77';
const OTHER_ID = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a78';

const newReader = () =>
  User.register({
    id: UserId.of(USER_ID),
    email: Email.of('ana@example.com'),
    username: Username.of('ana'),
    displayName: 'Ana Reads',
  });

describe('User bio', () => {
  test('a bio is saved trimmed', () => {
    const user = newReader();
    user.describe('  Fantasy and coffee ');
    assert.equal(user.bio, 'Fantasy and coffee');
  });

  test('an empty bio clears it', () => {
    const user = newReader();
    user.describe('Fantasy');
    user.describe('   ');
    assert.equal(user.bio, null);
    user.describe('Fantasy');
    user.describe(null);
    assert.equal(user.bio, null);
  });

  test('160 characters is fine, 161 is refused', () => {
    const user = newReader();
    user.describe('a'.repeat(160));
    assert.equal(user.bio?.length, 160);
    assert.throws(() => user.describe('a'.repeat(161)), InvalidValueError);
    assert.equal(user.bio?.length, 160);
  });

  test('a bio that is not text is refused', () => {
    assert.throws(() => newReader().describe(42), InvalidValueError);
  });
});

describe('Profile photo', () => {
  let users: InMemoryUserRepository;
  let storage: InMemoryImageStorage;
  let photos: ProfilePhotoService;
  let user: User;

  beforeEach(async () => {
    users = new InMemoryUserRepository();
    storage = new InMemoryImageStorage();
    photos = new ProfilePhotoService(users, new ImageUploads(storage));
    user = newReader();
    await users.save(user);
  });

  test('upload a PNG: it becomes the profile picture', async () => {
    const ticket = await photos.uploadTicket(user, 'image/png', 1024 * 1024);
    assert.equal(ticket.bucket, 'avatars');
    assert.ok(ticket.path.startsWith(`users/${USER_ID}/`));
    storage.upload('avatars', ticket.path);

    const url = await photos.set(user, ticket.path);

    assert.equal(url, `https://storage.test/public/avatars/${ticket.path}`);
    assert.equal((await users.findById(user.id))?.photoUrl, url);
  });

  test('a PDF or a 20 MB file is refused and the picture does not change', async () => {
    await assert.rejects(photos.uploadTicket(user, 'application/pdf', 1000), InvalidImageError);
    await assert.rejects(
      photos.uploadTicket(user, 'image/png', 20 * 1024 * 1024),
      InvalidImageError,
    );
    assert.equal((await users.findById(user.id))?.photoUrl, null);
  });

  test('a path in another reader folder is refused', async () => {
    const other = `users/${OTHER_ID}/${crypto.randomUUID()}.png`;
    storage.upload('avatars', other);
    await assert.rejects(photos.set(user, other), InvalidImageError);
  });

  test('a path that was never uploaded is not found', async () => {
    const ticket = await photos.uploadTicket(user, 'image/jpeg', 10);
    await assert.rejects(photos.set(user, ticket.path), NotFoundError);
  });

  test('remove the picture: back to the initials', async () => {
    user.changePhoto('https://storage.test/public/avatars/x.png');
    await users.save(user);
    await photos.remove(user);
    assert.equal((await users.findById(user.id))?.photoUrl, null);
  });
});

describe('/me photo and bio routes', () => {
  let users: InMemoryUserRepository;
  let storage: InMemoryImageStorage;

  beforeEach(async () => {
    users = new InMemoryUserRepository();
    storage = new InMemoryImageStorage();
    await users.save(newReader());
  });

  const app = () =>
    createApp({
      authProvider: new FakeAuthProvider(),
      userRepository: users,
      imageStorage: storage,
    });

  const send = (url: string, method: string, path: string, body?: unknown) =>
    fetch(`${url}${path}`, {
      method,
      headers: { ...authHeader(USER_ID), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  test('PATCH /me saves the bio and GET /me shows it', async () => {
    await withApp(app(), async (url) => {
      const res = await send(url, 'PATCH', '/me', { bio: 'Fantasy and coffee' });
      assert.equal(res.status, 200);
      assert.equal(((await res.json()) as { bio: string }).bio, 'Fantasy and coffee');
      const me = (await (await send(url, 'GET', '/me')).json()) as { bio: string };
      assert.equal(me.bio, 'Fantasy and coffee');
    });
  });

  test('PATCH /me with a bio over 160 characters is a 400', async () => {
    await withApp(app(), async (url) => {
      const res = await send(url, 'PATCH', '/me', { bio: 'a'.repeat(161) });
      assert.equal(res.status, 400);
    });
  });

  test('upload, set and remove the picture', async () => {
    await withApp(app(), async (url) => {
      const ticketRes = await send(url, 'POST', '/me/photo/uploads', {
        contentType: 'image/webp',
        size: 5000,
      });
      assert.equal(ticketRes.status, 201);
      const ticket = (await ticketRes.json()) as { path: string };
      storage.upload('avatars', ticket.path);

      const setRes = await send(url, 'PUT', '/me/photo', { path: ticket.path });
      assert.equal(setRes.status, 200);
      const { photoUrl } = (await setRes.json()) as { photoUrl: string };
      assert.match(photoUrl, /avatars/);

      const del = await send(url, 'DELETE', '/me/photo');
      assert.equal(del.status, 204);
      const me = (await (await send(url, 'GET', '/me')).json()) as { photoUrl: string | null };
      assert.equal(me.photoUrl, null);
    });
  });

  test('a PDF ticket request is a 400', async () => {
    await withApp(app(), async (url) => {
      const res = await send(url, 'POST', '/me/photo/uploads', {
        contentType: 'application/pdf',
        size: 1000,
      });
      assert.equal(res.status, 400);
    });
  });
});
