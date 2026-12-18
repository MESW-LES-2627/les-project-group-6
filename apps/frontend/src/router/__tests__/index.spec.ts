// @req F-AUTH-01 F-AUTH-02 F-BOOK-02 F-ONB-01 F-RET-01 F-PROF-02
import { createMemoryHistory, createRouter } from 'vue-router';
import { describe, expect, it, vi } from 'vitest';
import { createSession } from '@/stores/session';
import { fakeAuth, fakeProfileApi, TEST_ACCOUNT, TEST_ME } from '@/stores/__tests__/fake-session';
import router, { installAuthGuard } from '../index';

// The app router runs with a signed-in reader; the guard itself is tested below.
vi.mock('@/stores/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/session')>();
  const { readySession } = await import('@/stores/__tests__/fake-session');
  return { ...actual, session: readySession(actual.createSession) };
});

describe('router', () => {
  it('redirects the root path to home', async () => {
    await router.push('/');

    expect(router.currentRoute.value.path).toBe('/home');
  });

  it('hides the app chrome on the login route and marks it public', () => {
    const login = router.getRoutes().find((r) => r.name === 'login')!;

    expect(login.meta.hideAppChrome).toBe(true);
    expect(login.meta.public).toBe(true);
  });

  it('keeps the settings page for signed-in readers only (#285)', () => {
    const settings = router.getRoutes().find((r) => r.name === 'settings')!;

    expect(settings.path).toBe('/settings');
    // Not public, so the guard sends a signed-out visit to the login page.
    expect(settings.meta.public).toBeFalsy();
  });

  it('routes to the home page', async () => {
    await router.push('/home');

    expect(router.currentRoute.value.name).toBe('home');
  });

  it('routes to the library page', async () => {
    await router.push('/library');

    expect(router.currentRoute.value.name).toBe('library');
  });

  it('routes to a book detail page with the book id', async () => {
    await router.push('/library/emma');

    expect(router.currentRoute.value.name).toBe('book-detail');
    expect(router.currentRoute.value.params.bookId).toBe('emma');
  });

  it('routes to the active session for a book id', async () => {
    await router.push('/session/emma');

    expect(router.currentRoute.value.name).toBe('active-session');
    expect(router.currentRoute.value.params.bookId).toBe('emma');
  });

  it('routes to the profile page', async () => {
    await router.push('/profile');

    expect(router.currentRoute.value.name).toBe('profile');
  });

  it('routes to the privacy page (#287)', async () => {
    await router.push('/privacy');

    expect(router.currentRoute.value.name).toBe('privacy');
  });

  it('routes to the recaps and to one month told without the app chrome (F-RET-01)', async () => {
    await router.push('/profile/recaps');
    expect(router.currentRoute.value.name).toBe('recaps');
    expect(router.currentRoute.value.meta.hideAppChrome).toBeUndefined();

    await router.push('/profile/recaps/2026-11');
    expect(router.currentRoute.value.name).toBe('recap');
    expect(router.currentRoute.value.params.period).toBe('2026-11');
    expect(router.currentRoute.value.meta.hideAppChrome).toBe(true);
  });

  it('routes to another reader profile page with username', async () => {
    await router.push('/users/jane_doe');

    expect(router.currentRoute.value.name).toBe('user-profile');
    expect(router.currentRoute.value.params.username).toBe('jane_doe');
  });

  it('routes unknown paths to the not-found page', async () => {
    await router.push('/unknown');

    expect(router.currentRoute.value.name).toBe('not-found');
  });

  it('routes to the groups pages', async () => {
    await router.push('/groups');
    expect(router.currentRoute.value.name).toBe('groups');

    await router.push('/groups/new');
    expect(router.currentRoute.value.name).toBe('group-create');

    await router.push('/groups/october-sprint');
    expect(router.currentRoute.value.name).toBe('group-detail');
    expect(router.currentRoute.value.params.groupId).toBe('october-sprint');
  });
});

describe('auth guard (F-AUTH-01)', () => {
  function guarded(state: 'signed-out' | 'profile-required' | 'ready', seenWelcome = true) {
    // No sign-up metadata, so the profile cannot be finished silently.
    const account = { ...TEST_ACCOUNT, username: null, displayName: null };
    const session = createSession(
      fakeAuth(state === 'signed-out' ? null : account).auth,
      fakeProfileApi(state === 'ready' ? undefined : null),
    );
    const target = createRouter({ history: createMemoryHistory(), routes: router.options.routes });
    installAuthGuard(target, session, () => seenWelcome);
    return { target, session };
  }

  describe('welcome story on the first visit (F-ONB-01)', () => {
    it('shows a first-time visitor who opens the site the welcome story', async () => {
      const { target } = guarded('signed-out', false);
      await target.push('/');

      expect(target.currentRoute.value.name).toBe('welcome');
      expect(target.currentRoute.value.meta.hideAppChrome).toBe(true);
    });

    it('sends a visitor who has seen it straight to login', async () => {
      const { target } = guarded('signed-out', true);
      await target.push('/');

      expect(target.currentRoute.value.name).toBe('login');
    });

    it.each(['/login', '/library', '/home'])(
      'never holds up a first-time visitor who follows a link to %s',
      async (path) => {
        const { target } = guarded('signed-out', false);
        await target.push(path);

        expect(target.currentRoute.value.name).toBe('login');
      },
    );

    it('lets anyone signed out open the welcome story again', async () => {
      const { target } = guarded('signed-out', true);
      await target.push('/welcome');

      expect(target.currentRoute.value.name).toBe('welcome');
    });

    it('sends a signed-in reader away from the welcome story to Home', async () => {
      const { target } = guarded('ready', false);
      await target.push('/');
      expect(target.currentRoute.value.name).toBe('home');

      await target.push('/welcome');
      expect(target.currentRoute.value.name).toBe('home');
    });
  });

  it.each(['/home', '/library', '/groups/new', '/profile', '/unknown'])(
    'sends a visitor who opens %s to the login page, remembering where they were going',
    async (path) => {
      const { target } = guarded('signed-out');
      await target.push(path);

      expect(target.currentRoute.value.name).toBe('login');
      expect(target.currentRoute.value.query.redirect).toBe(path);
    },
  );

  it('lets a visitor open the login page', async () => {
    const { target } = guarded('signed-out');
    await target.push('/login');

    expect(target.currentRoute.value.name).toBe('login');
  });

  it('keeps a reader without a profile on the complete-profile step', async () => {
    const { target } = guarded('profile-required');
    await target.push('/home');
    expect(target.currentRoute.value.name).toBe('complete-profile');

    await target.push('/login');
    expect(target.currentRoute.value.name).toBe('complete-profile');
  });

  it('sends a signed-in reader away from login and complete-profile to Home', async () => {
    const { target } = guarded('ready');
    await target.push('/login');
    expect(target.currentRoute.value.name).toBe('home');

    await target.push('/complete-profile');
    expect(target.currentRoute.value.name).toBe('home');

    await target.push('/library');
    expect(target.currentRoute.value.name).toBe('library');
  });

  // #180: the moderation queue is for platform admins only.
  it.each([
    [true, 'moderation'],
    [false, 'home'],
  ] as const)(
    'a reader with isPlatformAdmin=%s opening /admin/moderation lands on %s',
    async (isPlatformAdmin, expected) => {
      const account = { ...TEST_ACCOUNT, username: null, displayName: null };
      const session = createSession(
        fakeAuth(account).auth,
        fakeProfileApi({ ...TEST_ME, isPlatformAdmin }),
      );
      const target = createRouter({
        history: createMemoryHistory(),
        routes: router.options.routes,
      });
      installAuthGuard(target, session);
      await target.push('/admin/moderation');

      expect(target.currentRoute.value.name).toBe(expected);
    },
  );

  it('shows the login page again after logging out', async () => {
    const { target, session } = guarded('ready');
    await target.push('/home');
    await session.signOut();
    await target.push('/library');

    expect(target.currentRoute.value.name).toBe('login');
  });
  it.each(['signed-out', 'profile-required', 'ready'] as const)(
    'keeps recovery routes accessible when %s',
    async (state) => {
      const { target } = guarded(state);
      for (const path of ['/forgot-password', '/reset-password']) {
        await target.push(path);
        expect(target.currentRoute.value.path).toBe(path);
        expect(target.currentRoute.value.meta.hideAppChrome).toBe(true);
      }
    },
  );

  it('keeps a recovery session away from private routes and profile creation', async () => {
    const auth = fakeAuth().auth;
    auth.hasRecoverySession = async () => true;
    const api = fakeProfileApi(null);
    const getMe = vi.spyOn(api, 'getMe');
    const session = createSession(auth, api);
    const target = createRouter({ history: createMemoryHistory(), routes: router.options.routes });
    installAuthGuard(target, session);
    for (const path of ['/home', '/complete-profile', '/login', '/library']) {
      await target.push(path);
      expect(target.currentRoute.value.name).toBe('reset-password');
    }
    expect(await session.refresh()).toBe('recovery');
    expect(getMe).not.toHaveBeenCalled();
  });
});
