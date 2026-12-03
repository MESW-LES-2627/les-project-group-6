// @req F-EXP-01 F-EXP-04 F-SOC-02
import { expect, test } from '@playwright/test';
import { fixtureBook } from './env';

test('explore searches books and readers from one bar', async ({ page }) => {
  const book = fixtureBook();
  await page.goto('/explore');
  await expect(page.getByRole('heading', { name: 'Follow your curiosity.' })).toBeVisible();
  await expect(page.getByRole('search')).toHaveCount(1);

  await page.getByRole('searchbox', { name: 'Search books and readers' }).fill(book.title);
  await page.keyboard.press('Enter');
  // Only the seeded book is asserted; Open Library results may also appear.
  // Scoped to the Books tab panel: trending cards link the same title.
  const books = page.getByRole('tabpanel', { name: /^Books/ });
  await expect(books.getByRole('link', { name: book.title }).first()).toBeVisible();

  await page.getByRole('tab', { name: /^Readers/ }).click();
  await expect(page.getByRole('tabpanel', { name: /^Readers/ })).toBeVisible();
  await expect(books).toBeHidden();
});

test('a book search result opens from anywhere on its row, by click or by Enter', async ({
  page,
}) => {
  const book = fixtureBook();
  await page.goto('/explore');
  await page.getByRole('searchbox', { name: 'Search books and readers' }).fill(book.title);
  await page.keyboard.press('Enter');

  // `has` is matched inside each row, so it takes the link alone, not a panel-rooted locator.
  const row = page
    .getByRole('tabpanel', { name: /^Books/ })
    .locator('li', { has: page.getByRole('link', { name: book.title }) })
    .first();
  const link = row.getByRole('link', { name: book.title });
  // The title link's ::after covers the row: the point over the cover belongs to that
  // link, so it shows a pointer and opens the book (the row itself keeps cursor: auto).
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  expect(box).not.toBeNull();
  const hit = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('a')?.textContent?.trim(),
    { x: box!.x + 12, y: box!.y + 12 },
  );
  expect(hit).toBe(book.title);
  await expect(link).toHaveCSS('cursor', 'pointer');

  // The cover, away from the title, still opens the book
  await row.click({ position: { x: 12, y: 12 } });
  await expect(page).toHaveURL(/\/library\/[^/]+$/);

  await page.goBack();
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/library\/[^/]+$/);
});
