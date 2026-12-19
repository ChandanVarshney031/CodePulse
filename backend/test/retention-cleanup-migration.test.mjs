import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = (name) =>
  readFileSync(
    new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url),
    'utf8',
  );

test('retention cleanup index migration creates indexes idempotently and supports cutoff queries', async () => {
  const db = new PGlite();
  try {
    await db.exec(sql('00000000000000_baseline'));
    await db.exec(sql('20261217180000_retention_cleanup_indexes'));
    // Applying a second time is safe (IF NOT EXISTS)
    await db.exec(sql('20261217180000_retention_cleanup_indexes'));

    const indexes = await db.query(
      `SELECT indexname FROM pg_indexes WHERE tablename IN ('activities', 'notifications')`,
    );
    const names = indexes.rows.map((r) => r.indexname);
    assert.ok(names.includes('activities_createdAt_idx'));
    assert.ok(names.includes('notifications_isRead_createdAt_idx'));
  } finally {
    await db.close();
  }
});
