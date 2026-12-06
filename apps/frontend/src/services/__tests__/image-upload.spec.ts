// @req F-GRP-02 F-GRP-01 F-BOOK-02
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/auth', () => ({
  getSupabaseClient: () => {
    throw new Error('not used in tests');
  },
}));

import {
  MAX_IMAGE_BYTES,
  imageProblem,
  uploadImage,
  useImageUpload,
  type RequestTicket,
  type SignedUploadStorage,
} from '../image-upload';

function image(type = 'image/png', size = 1024, name = 'pic.png'): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function fakeStorage(error: { message: string } | null = null) {
  const uploadToSignedUrl = vi.fn<
    (...args: unknown[]) => Promise<{ error: { message: string } | null }>
  >(async () => ({ error }));
  const from = vi.fn<(bucket: string) => { uploadToSignedUrl: typeof uploadToSignedUrl }>(() => ({
    uploadToSignedUrl,
  }));
  return { storage: { from } as SignedUploadStorage, from, uploadToSignedUrl };
}

const ticket = { bucket: 'chat-images', path: 'g1/abc.png', token: 'tok' };

describe('imageProblem', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s', (type) => {
    expect(imageProblem(image(type))).toBeNull();
  });

  it('rejects other types', () => {
    expect(imageProblem(image('image/gif'))).toBe('Choose a JPEG, PNG or WebP image.');
    expect(imageProblem(image('application/pdf'))).toBe('Choose a JPEG, PNG or WebP image.');
  });

  it('accepts exactly 5 MB and rejects anything larger', () => {
    expect(imageProblem(image('image/png', MAX_IMAGE_BYTES))).toBeNull();
    expect(imageProblem(image('image/png', MAX_IMAGE_BYTES + 1))).toBe(
      'The image is too large. The limit is 5 MB.',
    );
  });

  it('rejects an empty file', () => {
    expect(imageProblem(image('image/png', 0))).toBe('The image is empty.');
  });
});

describe('uploadImage', () => {
  it('asks for a ticket, uploads to the signed URL and returns the path', async () => {
    const { storage, from, uploadToSignedUrl } = fakeStorage();
    const requestTicket = vi.fn<RequestTicket>(async () => ticket);
    const file = image('image/webp', 2048);

    await expect(uploadImage(file, requestTicket, storage)).resolves.toBe('g1/abc.png');
    expect(requestTicket).toHaveBeenCalledWith({ contentType: 'image/webp', size: 2048 });
    expect(from).toHaveBeenCalledWith('chat-images');
    expect(uploadToSignedUrl).toHaveBeenCalledWith('g1/abc.png', 'tok', file, {
      contentType: 'image/webp',
    });
  });

  it('never asks for a ticket for an invalid file', async () => {
    const { storage } = fakeStorage();
    const requestTicket = vi.fn<RequestTicket>(async () => ticket);
    await expect(uploadImage(image('image/gif'), requestTicket, storage)).rejects.toThrow(
      'Choose a JPEG, PNG or WebP image.',
    );
    expect(requestTicket).not.toHaveBeenCalled();
  });

  it('throws when Storage refuses the upload', async () => {
    const { storage } = fakeStorage({ message: 'expired token' });
    await expect(uploadImage(image(), async () => ticket, storage)).rejects.toThrow(
      'Could not upload the image: expired token',
    );
  });

  it('passes on a refused ticket', async () => {
    const { storage, uploadToSignedUrl } = fakeStorage();
    const requestTicket = vi.fn<RequestTicket>(async () => {
      throw new Error('Not allowed');
    });
    await expect(uploadImage(image(), requestTicket, storage)).rejects.toThrow('Not allowed');
    expect(uploadToSignedUrl).not.toHaveBeenCalled();
  });
});

describe('useImageUpload', () => {
  it('returns the path and tracks the uploading state', async () => {
    const { storage } = fakeStorage();
    const { upload, uploading, error } = useImageUpload(async () => ticket, storage);
    const pending = upload(image());
    expect(uploading.value).toBe(true);
    await expect(pending).resolves.toBe('g1/abc.png');
    expect(uploading.value).toBe(false);
    expect(error.value).toBe('');
  });

  it('returns null and keeps the message on failure', async () => {
    const { storage } = fakeStorage({ message: 'boom' });
    const { upload, error } = useImageUpload(async () => ticket, storage);
    await expect(upload(image())).resolves.toBeNull();
    expect(error.value).toBe('Could not upload the image: boom');
  });
});
