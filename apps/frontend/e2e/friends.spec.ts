// @req F-SOC-01 F-PROF-01
import { expect, test, type Page } from '@playwright/test';

// Deterministic friends list: a synthetic Supabase session and API fixtures, so the
// four acceptance scenarios run without the shared database. See e2e/README.md.
const USER = '11111111-1111-4111-8111-111111111111';
const ANA = {
  userId: '22222222-2222-4222-8222-222222222222',
  displayName: 'Ana Silva',
  username: 'ana.silva',
};
const JOAO = {
  userId: '33333333-3333-4333-8333-333333333333',
  displayName: 'João Pereira',
  username: 'joao.pereira',
};

const USERNAME = 'reader';

async function setup(page: Page, initialFriends = [ANA, JOAO]) {
  // The friends list changes as the test removes someone; the DELETE route edits this copy.
  const friends = initialFriends.map((friend) => ({ ...friend }));
  const deleted: string[] = [];
  const account = { id: USER, email: 'reader@example.com', user_metadata: {} };
  const now = Math.floor(Date.now() / 1000);
  const accessToken = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: USER, exp: now + 3600, iat: now, session_id: 'friends-fixture' })).toString('base64url')}.synthetic`;

  await page.addInitScript(
    ({ account, accessToken, now }) => {
      sessionStorage.setItem(
        'sb-friends-auth-token',
        JSON.stringify({
          user: account,
          access_token: accessToken,
          refresh_token: 'synthetic-refresh',
          expires_at: now + 3600,
          expires_in: 3600,
          token_type: 'bearer',
        }),
      );
    },
    { account, accessToken, now },
  );
  await page.route('https://friends.test.supabase.co/auth/v1/**', (route) =>
    route.fulfill({ json: account }),
  );

  // Removing a friend asks for confirmation first (F-SOC-01); accept it.
  page.on('dialog', (dialog) => dialog.accept());

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api/, '');
    const method = route.request().method();

    if (path === '/me')
      return route.fulfill({
        json: {
          ...account,
          username: USERNAME,
          displayName: 'Test Reader',
          timezone: 'Europe/Lisbon',
          photoUrl: null,
          profileVisibility: 'private',
          createdAt: '2026-11-01T00:00:00Z',
        },
      });
    if (path === '/me/friends' && method === 'GET') return route.fulfill({ json: friends });
    if (path === '/me/badges') return route.fulfill({ json: [] });

    const removed = path.match(/^\/friends\/([^/]+)$/);
    if (removed && method === 'DELETE') {
      const userId = decodeURIComponent(removed[1]!);
      deleted.push(userId);
      const index = friends.findIndex((friend) => friend.userId === userId);
      if (index >= 0) friends.splice(index, 1);
      return route.fulfill({ status: 204 });
    }

    if (path === '/users/ana.silva')
      return route.fulfill({
        json: {
          id: ANA.userId,
          username: ANA.username,
          displayName: ANA.displayName,
          photoUrl: null,
          bio: 'Classics in the morning, sci-fi at night.',
          timezone: 'Europe/Lisbon',
          profileVisibility: 'public',
          createdAt: '2026-11-01T00:00:00Z',
          isSelf: false,
          isVisible: true,
          friendshipStatus: 'friends',
          friendRequestId: null,
          streak: {
            current: 0,
            longest: 0,
            readToday: false,
            lastReadDate: null,
            streakType: 'daily',
            freezesLeft: 0,
            days: [],
          },
          books: [],
          badges: [],
          totalMinutes: 0,
          sessionsCount: 0,
        },
      });
    if (/^\/users\/[^/]+\/reviews$/.test(path)) return route.fulfill({ json: [] });

    return route.fulfill({ status: 404, json: { error: 'Not part of this fixture' } });
  });

  return { friends, deleted };
}

test('I see my friends with their name and username', async ({ page }) => {
  await setup(page);
  await page.goto('/profile');

  await expect(page.getByRole('heading', { level: 2, name: 'Friends' })).toBeVisible();
  const ana = page.getByRole('listitem').filter({ hasText: 'Ana Silva' });
  const joao = page.getByRole('listitem').filter({ hasText: 'João Pereira' });
  await expect(ana).toContainText('Ana Silva');
  await expect(ana).toContainText('@ana.silva');
  await expect(joao).toContainText('João Pereira');
  await expect(joao).toContainText('@joao.pereira');
});

test("I open a friend's profile", async ({ page }) => {
  await setup(page);
  await page.goto('/profile');

  await page.getByRole('link', { name: 'Ana Silva' }).click();

  await expect(page).toHaveURL((url) => url.pathname === '/users/ana.silva');
  await expect(page.getByRole('heading', { level: 1, name: 'Ana Silva' })).toBeVisible();
  await expect(page.getByText('@ana.silva', { exact: false })).toBeVisible();
});

test('removing a friend takes her out of my list', async ({ page }) => {
  const { deleted } = await setup(page);
  await page.goto('/profile');

  await page.getByRole('button', { name: 'Remove Ana Silva from your friends' }).click();

  await expect(page.getByRole('listitem').filter({ hasText: 'Ana Silva' })).toHaveCount(0);
  await expect(page.getByText('@ana.silva')).toHaveCount(0);
  await expect(page.getByRole('listitem').filter({ hasText: 'João Pereira' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText(
    'Ana Silva is no longer in your friends list.',
  );
  expect(deleted).toEqual([ANA.userId]);
});

test('with no friends yet, I am invited to find people in Explore', async ({ page }) => {
  await setup(page, []);
  await page.goto('/profile');

  await expect(page.getByRole('heading', { name: 'No friends yet' })).toBeVisible();
  const empty = page.locator('.empty-state');
  await expect(empty).toContainText('Find people in Explore and send them a friend request');
  await expect(empty.getByRole('link', { name: 'Find people in Explore' })).toHaveAttribute(
    'href',
    '/explore',
  );
});
