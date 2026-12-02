// @req F-EXP-01 F-EXP-04 F-SOC-02 F-BOOK-02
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
  // Scoped to the Books tab panel: trending cards use the same "View <title>" link.
  const books = page.getByRole('tabpanel', { name: /^Books/ });
  await expect(books.getByRole('link', { name: `View ${book.title}` }).first()).toBeVisible();

  await page.getByRole('tab', { name: /^Readers/ }).click();
  await expect(page.getByRole('tabpanel', { name: /^Readers/ })).toBeVisible();
  await expect(books).toBeHidden();
});

// The add form is opened but not submitted: there is no delete route for books.
test('explore keeps "Add book" in view and offers it when nothing matches', async ({ page }) => {
  await page.goto('/explore');
  const addBook = page.getByRole('button', { name: 'Add book', exact: true });
  await expect(addBook).toBeInViewport();

  await addBook.click();
  await expect(page.getByLabel('Title')).toHaveValue('');
  await page.getByRole('button', { name: 'Cancel' }).click();

  const query = 'zzqxv no such book 7341';
  await page.getByRole('searchbox', { name: 'Search books and readers' }).fill(query);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Add this book to the catalog' }).click();
  await expect(page.getByLabel('Title')).toHaveValue(query);
});
