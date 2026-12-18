// The single import path views, stores and components use for the backend API (a barrel).
// Each feature's endpoints and mappers live in their own module under `./api/`, all
// built on the shared HTTP core in `./api/http.ts`; this file only re-exports them, so
// callers (and tests that mock `@/services/api`) do not know how the client is split.
// The HTTP helpers (`apiFetch`, `getJson`, `sendJson`) stay private to `./api/`.
export { ApiError, apiEndpoint, setUnauthorizedHandler } from './api/http';
export * from './api/account';
export * from './api/book-clubs';
export * from './api/books';
export * from './api/chat';
export * from './api/groups';
export * from './api/health';
export * from './api/library';
export * from './api/moderation';
export * from './api/notifications';
export * from './api/reading-goals';
export * from './api/reading-sessions';
export * from './api/recaps';
export * from './api/reviews';
export * from './api/social';
export * from './api/uploads';
