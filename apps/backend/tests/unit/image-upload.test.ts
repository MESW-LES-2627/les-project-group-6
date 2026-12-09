// @req F-GRP-01 F-GRP-02 F-BOOK-02
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chatImageFolder,
  ImageFile,
  InvalidImageError,
  MAX_IMAGE_BYTES,
} from '../../src/features/image-upload/image.js';
import { ImageUploads } from '../../src/features/image-upload/image-uploads.js';
import { NotFoundError } from '../../src/utils/errors.js';
import { InMemoryImageStorage } from '../helpers/in-memory-repositories.js';

const GROUP = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const OTHER_GROUP = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';

describe('ImageFile', () => {
  test('accepts JPG, PNG and WebP up to 5 MB', () => {
    assert.equal(ImageFile.of('image/jpeg', 1).extension, 'jpg');
    assert.equal(ImageFile.of('image/png', 1000).extension, 'png');
    assert.equal(ImageFile.of('image/webp', MAX_IMAGE_BYTES).extension, 'webp');
  });

  test('refuses other types', () => {
    assert.throws(() => ImageFile.of('image/gif', 10), InvalidImageError);
    assert.throws(() => ImageFile.of(undefined, 10), InvalidImageError);
    assert.throws(() => ImageFile.of('toString', 10), InvalidImageError);
  });

  test('refuses empty, oversized and non-numeric sizes', () => {
    assert.throws(() => ImageFile.of('image/png', 0), InvalidImageError);
    assert.throws(() => ImageFile.of('image/png', MAX_IMAGE_BYTES + 1), InvalidImageError);
    assert.throws(() => ImageFile.of('image/png', '100'), InvalidImageError);
    assert.throws(() => ImageFile.of('image/png', 1.5), InvalidImageError);
  });
});

describe('ImageFolder', () => {
  const folder = chatImageFolder(GROUP);

  test('builds a fresh path under its prefix', () => {
    const path = folder.newPath(ImageFile.of('image/png', 10));
    assert.match(path, new RegExp(`^groups/${GROUP}/[0-9a-f-]{36}\\.png$`));
    assert.notEqual(path, folder.newPath(ImageFile.of('image/png', 10)));
  });

  test('accepts only paths it could have issued', () => {
    const path = folder.newPath(ImageFile.of('image/webp', 10));
    assert.equal(folder.pathOf(path), path);
    assert.throws(() => chatImageFolder(OTHER_GROUP).pathOf(path), InvalidImageError);
    assert.throws(() => folder.pathOf(`groups/${GROUP}/../x.png`), InvalidImageError);
    assert.throws(() => folder.pathOf(`groups/${GROUP}/a/b.png`), InvalidImageError);
    assert.throws(() => folder.pathOf(42), InvalidImageError);
  });
});

describe('ImageUploads', () => {
  let storage: InMemoryImageStorage;
  let uploads: ImageUploads;
  const folder = chatImageFolder(GROUP);

  beforeEach(() => {
    storage = new InMemoryImageStorage();
    uploads = new ImageUploads(storage);
  });

  test('issues a ticket for a valid image in the folder bucket', async () => {
    const ticket = await uploads.issue(folder, 'image/jpeg', 2048);
    assert.equal(ticket.bucket, 'chat-media');
    assert.ok(ticket.path.startsWith(`groups/${GROUP}/`));
    assert.ok(ticket.token);
  });

  test('refuses a ticket for an invalid image', async () => {
    await assert.rejects(uploads.issue(folder, 'application/pdf', 10), InvalidImageError);
  });

  test('confirms an uploaded path, and gives the public URL', async () => {
    const { path } = await uploads.issue(folder, 'image/png', 10);
    storage.upload('chat-media', path);
    assert.equal(await uploads.confirm(folder, path), path);
    assert.equal(
      await uploads.confirmPublic(folder, path),
      `https://storage.test/public/chat-media/${path}`,
    );
  });

  test('refuses a path that was never uploaded', async () => {
    const { path } = await uploads.issue(folder, 'image/png', 10);
    await assert.rejects(uploads.confirm(folder, path), NotFoundError);
  });

  test('signs links for private images', async () => {
    const urls = await uploads.signedUrls('chat-media', ['a.png']);
    assert.match(urls.get('a.png')!, /sign\/chat-media\/a\.png/);
  });
});
