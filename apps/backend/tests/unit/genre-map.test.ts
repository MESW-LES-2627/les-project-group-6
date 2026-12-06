// @req F-EXP-06 F-LIB-03
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { classifySubject, GENRES, pickSubjects } from '../../src/features/book/genre-map.js';

describe('genre map', () => {
  test('has a fixed list of 15 genres', () => {
    assert.equal(GENRES.length, 15);
  });

  test('maps a subject to its genre, lower-cased and trimmed', () => {
    assert.deepEqual(classifySubject('  Fantasy fiction '), {
      name: 'fantasy fiction',
      genre: 'Fantasy',
      isNoise: false,
    });
    assert.equal(classifySubject('Juvenile fantasy')?.genre, 'Fantasy');
    assert.equal(classifySubject('Detective and mystery stories')?.genre, 'Mystery');
    assert.equal(classifySubject('Love stories')?.genre, 'Romance');
  });

  test('science fiction is not fantasy, and juvenile fiction goes to Children', () => {
    assert.equal(classifySubject('Science fiction')?.genre, 'Science Fiction');
    assert.equal(classifySubject('Fiction, science fiction, general')?.genre, 'Science Fiction');
    assert.equal(classifySubject('Juvenile fiction')?.genre, 'Children');
  });

  test('marks noise subjects', () => {
    for (const raw of [
      'Fiction',
      'General',
      'Large type books',
      'Accessible book',
      'nyt:bestseller',
    ]) {
      assert.equal(classifySubject(raw)?.isNoise, true, raw);
      assert.equal(classifySubject(raw)?.genre, null, raw);
    }
  });

  test('any other subject is a theme', () => {
    assert.deepEqual(classifySubject('Dragons'), { name: 'dragons', genre: null, isNoise: false });
  });

  test('a blank subject is nothing', () => {
    assert.equal(classifySubject('   '), null);
  });

  test('pickSubjects keeps the first distinct non-noise subjects, up to the limit', () => {
    const picked = pickSubjects(['Fiction', 'Dragons', 'dragons', 'Magic', 'Wizards'], 2);
    assert.deepEqual(
      picked.map((s) => s.name),
      ['dragons', 'magic'],
    );
  });
});
