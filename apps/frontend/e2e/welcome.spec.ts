// @req F-ONB-01
import { expect, test } from '@playwright/test';

// A first-time visitor: signed out, and nothing remembered in this browser.
test.use({ storageState: { cookies: [], origins: [] } });

test('a first visit opens on the welcome story, which leads to sign-up and is shown once', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByText('A fitness tracker for books.')).toBeVisible();

  for (const heading of ['Every minute, counted.', 'Read together.']) {
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText(heading)).toBeVisible();
  }
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Ready for your first page?' })).toBeVisible();

  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page).toHaveURL(/\/login\?mode=signup$/);
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

  // Seen once: opening the site again goes straight to login.
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
});

test('Skip goes straight to the login page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Skip' }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});
