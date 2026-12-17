import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = (name) =>
  readFileSync(
    new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url),
    'utf8',
  );

test('weekly digest deliveries migration enforces per-week idempotency, status checks, and user cascade', async () => {
  const db = new PGlite();
  try {
    await db.exec(sql('00000000000000_baseline'));
    await db.exec(sql('20261216140000_weekly_digest_deliveries'));

    await db.exec(
      `INSERT INTO users(id, username, "githubId", "updatedAt") VALUES ('u1', 'alice', 'gh-1', now())`,
    );

    await db.query(
      `INSERT INTO weekly_digest_deliveries(id, "userId", "weekKey", status, attempts, "xpGained", "rankCurrent", "rankDelta", "challengesCompleted")
       VALUES ('d1', 'u1', '2026-W51', 'SENT', 1, 450, 12, 5, 2)`,
    );

    // Duplicate userId + weekKey must be rejected
    await assert.rejects(
      db.query(
        `INSERT INTO weekly_digest_deliveries(id, "userId", "weekKey", status)
         VALUES ('d2', 'u1', '2026-W51', 'PENDING')`,
      ),
      /unique|duplicate/i,
    );

    // Invalid status must be rejected by check constraint
    await assert.rejects(
      db.query(
        `INSERT INTO weekly_digest_deliveries(id, "userId", "weekKey", status)
         VALUES ('d3', 'u1', '2026-W52', 'INVALID_STATUS')`,
      ),
      /check constraint/i,
    );

    // Negative attempts must be rejected
    await assert.rejects(
      db.query(
        `INSERT INTO weekly_digest_deliveries(id, "userId", "weekKey", attempts)
         VALUES ('d4', 'u1', '2026-W52', -1)`,
      ),
      /check constraint/i,
    );

    // Deleting user cascades deliveries
    await db.exec(`DELETE FROM users WHERE id = 'u1'`);
    const remaining = await db.query('SELECT * FROM weekly_digest_deliveries');
    assert.equal(remaining.rows.length, 0);
  } finally {
    await db.close();
  }
});
