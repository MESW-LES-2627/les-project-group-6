// @req F-LIB-01
import { describe, expect, it } from 'vitest';

import type { LibraryBook } from '@/types/library';
import { sortBooks } from '../library';

const book = (title: string, author: string, updatedAt: string) =>
  ({ id: title, title, author, updatedAt }) as LibraryBook;

const BOOKS = [
  book('Emma', 'Jane Austen', '2026-11-01'),
  book('Circe', 'Madeline Miller', '2026-11-03'),
  book('Dune', 'Frank Herbert', '2026-11-02'),
];
const titles = (books: LibraryBook[]) => books.map((b) => b.title);

describe('sortBooks', () => {
  it('sorts by title, author or most recent update', () => {
    expect(titles(sortBooks(BOOKS, 'title'))).toEqual(['Circe', 'Dune', 'Emma']);
    expect(titles(sortBooks(BOOKS, 'author'))).toEqual(['Dune', 'Emma', 'Circe']);
    expect(titles(sortBooks(BOOKS, 'recent'))).toEqual(['Circe', 'Dune', 'Emma']);
  });

  it('keeps the given order for best match, in a copy', () => {
    const sorted = sortBooks(BOOKS, 'relevance');

    expect(titles(sorted)).toEqual(['Emma', 'Circe', 'Dune']);
    expect(sorted).not.toBe(BOOKS);
  });
});
