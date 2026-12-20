import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = (name) =>
  readFileSync(
    new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url),
    'utf8',
  );

test('user metric snapshots migration creates table/columns idempotently and enforces one snapshot per user per day', async () => {
  const db = new PGlite();
  try {
    await db.exec(sql('00000000000000_baseline'));
    await db.exec(sql('20261219120000_user_metric_snapshots'));
    // Re-running must be safe
    await db.exec(sql('20261219120000_user_metric_snapshots'));

    await db.query(
      `INSERT INTO users (id, "githubId", username, "updatedAt") VALUES ('u_snap_1', 'gh_1', 'octodev', NOW())`,
    );

    await db.query(
      `INSERT INTO user_metric_snapshots (id, "userId", "snapshotDay", version, score, "totalCommits", xp, rank)
       VALUES ('snap_1', 'u_snap_1', '2026-12-19', 1, 85.5, 140, 2200, 10)`,
    );

    await assert.rejects(
      () =>
        db.query(
          `INSERT INTO user_metric_snapshots (id, "userId", "snapshotDay", version, score, "totalCommits", xp, rank)
           VALUES ('snap_2', 'u_snap_1', '2026-12-19', 1, 86.0, 145, 2250, 9)`,
        ),
      /unique|duplicate/i,
    );

    const snapRes = await db.query(
      `SELECT version, score, "totalCommits" FROM user_metric_snapshots WHERE "userId" = 'u_snap_1'`,
    );
    assert.equal(snapRes.rows.length, 1);
    assert.equal(snapRes.rows[0].version, 1);
    assert.equal(snapRes.rows[0].totalCommits, 140);

    // Verify ALTER TABLE path when user_settings table is present
    await db.exec(
      `CREATE TABLE "user_settings" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL);`,
    );
    await db.exec(sql('20261219120000_user_metric_snapshots'));
    const colRes = await db.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'user_settings' AND column_name = 'metricSnapshotsEnabled'`,
    );
    assert.equal(colRes.rows.length, 1);
  } finally {
    await db.close();
  }
});
