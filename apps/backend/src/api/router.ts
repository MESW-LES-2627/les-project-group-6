import type { Router } from 'express';
import { ApiBuilder, type ApiDependencies } from './api-builder.js';

export type { ApiDependencies };

// Director: the full API, every bounded context. Each step mounts only the routes
// whose dependencies were provided (tests pass just the ones they need).
export function apiRouter(deps: ApiDependencies = {}): Router {
  return new ApiBuilder(deps)
    .withHealth()
    .withAccount()
    .withBooks()
    .withReading()
    .withChat()
    .withGroups()
    .withSocial()
    .withLibrary()
    .withExplore()
    .withRecaps()
    .build();
}
