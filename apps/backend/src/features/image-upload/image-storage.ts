import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ImageBucket } from './image.js';

/** Lets the browser put one file at `path`; the token is only valid for that path. */
export interface UploadTicket {
  bucket: ImageBucket;
  path: string;
  token: string;
}

// Port: the object store that holds the images (Supabase Storage in production).
export interface ImageStorage {
  signUpload(bucket: ImageBucket, path: string): Promise<UploadTicket>;
  exists(bucket: ImageBucket, path: string): Promise<boolean>;
  /** Permanent URL of an object in a public bucket. */
  publicUrl(bucket: ImageBucket, path: string): string;
  /** Short-lived URLs of objects in a private bucket, by path. */
  signedUrls(bucket: ImageBucket, paths: string[], seconds: number): Promise<Map<string, string>>;
}

export class SupabaseImageStorage implements ImageStorage {
  private readonly client: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async signUpload(bucket: ImageBucket, path: string): Promise<UploadTicket> {
    const { data, error } = await this.client.storage.from(bucket).createSignedUploadUrl(path);
    if (error) throw error;
    return { bucket, path: data.path, token: data.token };
  }

  async exists(bucket: ImageBucket, path: string): Promise<boolean> {
    const { data, error } = await this.client.storage.from(bucket).exists(path);
    if (error) return false;
    return data;
  }

  publicUrl(bucket: ImageBucket, path: string): string {
    return this.client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  async signedUrls(
    bucket: ImageBucket,
    paths: string[],
    seconds: number,
  ): Promise<Map<string, string>> {
    const urls = new Map<string, string>();
    if (paths.length === 0) return urls;
    const { data, error } = await this.client.storage.from(bucket).createSignedUrls(paths, seconds);
    if (error) throw error;
    for (const item of data) {
      if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
    }
    return urls;
  }
}
