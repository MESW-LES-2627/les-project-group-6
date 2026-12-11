// @req F-EXP-06
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { FeatureVector } from '../../src/features/explore/recommendation/feature-vector.js';
import {
  RecommendationScorer,
  type FeatureLabel,
} from '../../src/features/explore/recommendation/recommendation-scorer.js';

const v = (entries: Record<string, number>) => FeatureVector.of(Object.entries(entries));
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);

describe('FeatureVector', () => {
  test('identical vectors have cosine 1, disjoint ones 0', () => {
    close(v({ a: 1, b: 2 }).cosine(v({ a: 1, b: 2 })), 1);
    close(v({ a: 1 }).cosine(v({ b: 1 })), 0);
  });

  test('scaling does not change the cosine', () => {
    const a = v({ a: 1, b: 2 });
    const b = v({ a: 2, c: 1 });
    close(a.scale(3).cosine(b), a.cosine(b));
  });

  test('a zero vector has cosine 0 with anything', () => {
    close(FeatureVector.empty().cosine(v({ a: 1 })), 0);
  });

  test('add sums weights, dot and norm follow', () => {
    const sum = v({ a: 1 }).add(v({ a: 2, b: 4 }));
    assert.equal(sum.get('a'), 3);
    assert.equal(sum.dot(v({ a: 1, b: 1 })), 7);
    close(sum.norm(), 5);
  });

  test('is immutable', () => {
    const a = v({ a: 1 });
    a.add(v({ a: 5 }));
    a.scale(10);
    assert.equal(a.get('a'), 1);
  });
});

describe('RecommendationScorer', () => {
  const labels = new Map<string, FeatureLabel>([
    ['g:Fantasy', { kind: 'genre', label: 'Fantasy' }],
    ['t:dragons', { kind: 'theme', label: 'dragons' }],
    ['a:tolkien', { kind: 'author', label: 'J.R.R. Tolkien' }],
  ]);
  const scorer = new RecommendationScorer();

  test('sorts candidates by cosine and drops those with nothing in common', () => {
    const profile = v({ 'g:Fantasy': 1, 't:dragons': 1 });
    const ranked = scorer.rank(
      profile,
      [
        { bookId: 'half', vector: v({ 'g:Fantasy': 1, 'x:other': 1 }) },
        { bookId: 'same', vector: v({ 'g:Fantasy': 1, 't:dragons': 1 }) },
        { bookId: 'none', vector: v({ 'x:other': 1 }) },
      ],
      labels,
    );
    assert.deepEqual(
      ranked.map((r) => r.bookId),
      ['same', 'half'],
    );
    close(ranked[0]!.score, 1);
    close(ranked[1]!.score, 0.5);
  });

  test('a rare shared theme outranks a common shared genre', () => {
    // idf: Fantasy is on most books (0.2), dragons on few (3).
    const profile = v({ 'g:Fantasy': 0.2, 't:dragons': 3 });
    const ranked = scorer.rank(
      profile,
      [
        { bookId: 'genre-only', vector: v({ 'g:Fantasy': 0.2, 't:elves': 3 }) },
        { bookId: 'theme-only', vector: v({ 't:dragons': 3, 'g:Horror': 0.2 }) },
      ],
      labels,
    );
    assert.equal(ranked[0]!.bookId, 'theme-only');
  });

  test('reasons are the two features that add most to the score', () => {
    const profile = v({ 'g:Fantasy': 1, 't:dragons': 2, 'a:tolkien': 3 });
    const [top] = scorer.rank(
      profile,
      [{ bookId: 'b', vector: v({ 'g:Fantasy': 1, 't:dragons': 1, 'a:tolkien': 1 }) }],
      labels,
    );
    assert.deepEqual(top!.reasons, [
      { kind: 'author', label: 'J.R.R. Tolkien' },
      { kind: 'theme', label: 'dragons' },
    ]);
  });

  test('ties keep a stable order by book id', () => {
    const profile = v({ 'g:Fantasy': 1 });
    const ranked = scorer.rank(
      profile,
      [
        { bookId: 'b', vector: v({ 'g:Fantasy': 1 }) },
        { bookId: 'a', vector: v({ 'g:Fantasy': 1 }) },
      ],
      labels,
    );
    assert.deepEqual(
      ranked.map((r) => r.bookId),
      ['a', 'b'],
    );
  });
});
