// @req F-EXP-01 F-EXP-04
import { expect, test } from '@playwright/test';
import { fixtureBook } from './env';

test('explore search finds a seeded book', async ({ page }) => {
  const book = fixtureBook();
  await page.goto('/explore');
  await expect(page.getByRole('heading', { name: 'Follow your curiosity.' })).toBeVisible();

  await page.getByPlaceholder('Try “harry potter” or an ISBN').fill(book.title);
  await page.keyboard.press('Enter');
  // Only the seeded book is asserted; Open Library results may also appear.
  // Scoped to the results: trending cards link the same title.
  const results = page.getByRole('region', { name: 'Books' });
  await expect(results.getByRole('link', { name: book.title }).first()).toBeVisible();
});

test('a book search result opens from anywhere on its row, by click or by Enter', async ({
  page,
}) => {
  const book = fixtureBook();
  await page.goto('/explore');
  await page.getByPlaceholder('Try “harry potter” or an ISBN').fill(book.title);
  await page.keyboard.press('Enter');

  const link = page
    .getByRole('region', { name: 'Books' })
    .getByRole('link', { name: book.title })
    .first();
  const row = page.locator('li', { has: link });
  await expect(row).toHaveCSS('cursor', 'pointer');

  // The cover, away from the title, still opens the book
  await row.click({ position: { x: 12, y: 12 } });
  await expect(page).toHaveURL(/\/library\/[^/]+$/);

  await page.goBack();
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/library\/[^/]+$/);
});
