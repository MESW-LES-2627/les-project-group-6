// The HTTP core every feature module uses: the base URL, the bearer token, errors and JSON helpers.
import { authProvider, isAuthConfigured } from '@/services/auth';

const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

/** The API answered with an error status; `code` is set for auth errors (e.g. `PROFILE_REQUIRED`). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let onUnauthorized: () => void = () => {};

/** Called whenever the API answers 401 (expired or revoked session). */
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

/**
 * Every API request goes through here: it adds the Supabase access token as
 * `Authorization: Bearer` (F-AUTH-01). The API takes the user from that token.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  const token = isAuthConfigured() ? await authProvider.accessToken() : null;
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    // A caller's signal (e.g. a newer search) and the timeout both cancel the request.
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    headers,
  });
  if (response.status === 401) onUnauthorized();
  return response;
}

/** Throws an ApiError with the server's message when the response is not ok. */
export async function ensureOk(response: Response, fallback: string): Promise<Response> {
  if (response.ok) return response;
  let message = `${fallback}: HTTP ${response.status}`;
  let code: string | undefined;
  try {
    const body = (await response.json()) as { error?: string; code?: string };
    message = body.error ?? message;
    code = body.code;
  } catch {
    // Not JSON: keep the fallback message.
  }
  throw new ApiError(message, response.status, code);
}

export const JSON_HEADERS = { 'Content-Type': 'application/json' };

export async function errorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

/** Where the API lives, so the chat socket can connect to the same server. */
export function apiEndpoint(): { origin: string; path: string } {
  const url = new URL(baseUrl, window.location.origin);
  return { origin: url.origin, path: url.pathname.replace(/\/+$/, '') };
}

export async function getJson<T>(path: string, fallback: string, init?: RequestInit): Promise<T> {
  const response = await ensureOk(await apiFetch(path, init), fallback);
  return response.json() as Promise<T>;
}

export async function sendJson<T>(
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  body: unknown,
  fallback: string,
): Promise<T> {
  const response = await ensureOk(
    await apiFetch(path, { method, headers: JSON_HEADERS, body: JSON.stringify(body) }),
    fallback,
  );
  return response.json() as Promise<T>;
}

export const id = (value: string) => encodeURIComponent(value);
