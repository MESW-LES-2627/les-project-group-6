// @req F-EXP-04
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { databaseTarget } from '../../src/database/database-target.js';

describe('databaseTarget', () => {
  test('names the host and database without the user or password', () => {
    const target = databaseTarget('postgresql://postgres:s3cret@db.example.com:6543/bookmarked');

    assert.equal(target, 'db.example.com:6543/bookmarked');
    assert.ok(!target.includes('s3cret'));
    assert.ok(!target.includes('postgres@'));
  });

  test('refuses a missing or blank DATABASE_URL', () => {
    for (const url of [undefined, '', '  ']) {
      assert.throws(() => databaseTarget(url), /DATABASE_URL is not set/);
    }
  });

  test('refuses a DATABASE_URL that is not a URL, without echoing it', () => {
    assert.throws(
      () => databaseTarget('not a url with s3cret'),
      (error: Error) => /not a valid URL/.test(error.message) && !error.message.includes('s3cret'),
    );
  });
});
