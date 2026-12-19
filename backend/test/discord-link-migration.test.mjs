import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

describe('discord account link SQL migration (embedded PostgreSQL)', () => {
  it(
    'creates discord_links with 1:1 unique constraints and cascade deletion',
    { timeout: 60000 },
    async () => {
      const db = new PGlite();
      const migrations = fileURLToPath(
        new URL('../prisma/migrations/', import.meta.url),
      );
      try {
        await db.exec(
          readFileSync(
            join(migrations, '00000000000000_baseline/migration.sql'),
            'utf8',
          ),
        );
        await db.exec(
          readFileSync(
            join(migrations, '20261219220000_discord_account_links/migration.sql'),
            'utf8',
          ),
        );

        await db.exec(
          `INSERT INTO users (id,"githubId",username,"updatedAt") VALUES ('u1','g1','octocat',now()),('u2','g2','torvalds',now());`,
        );

        await db.exec(
          `INSERT INTO discord_links (id,"userId","discordUserId","discordUsername","discordGlobalName") VALUES ('dl1','u1','999111222','octo#0001','Octo');`,
        );

        // Enforce 1:1 uniqueness on discordUserId
        await assert.rejects(
          db.exec(
            `INSERT INTO discord_links (id,"userId","discordUserId","discordUsername") VALUES ('dl2','u2','999111222','other');`,
          ),
          /unique/,
        );

        // Enforce 1:1 uniqueness on userId
        await assert.rejects(
          db.exec(
            `INSERT INTO discord_links (id,"userId","discordUserId","discordUsername") VALUES ('dl3','u1','888777666','second');`,
          ),
          /unique/,
        );

        // Deleting user cascades to discord_links
        await db.exec(`DELETE FROM users WHERE id = 'u1';`);
        assert.deepEqual(
          (await db.query(`SELECT count(*)::int AS count FROM discord_links`))
            .rows,
          [{ count: 0 }],
        );
      } finally {
        await db.close();
      }
    },
  );
});
