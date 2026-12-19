import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SqlConcatTaintScannerService } from './sql-concat-taint-scanner.service.ts';

describe('SqlConcatTaintScannerService (AST-ANALYZER-07)', () => {
  it('flags interpolated SQL strings while allowing parameterized queries', () => {
    const scanner = new SqlConcatTaintScannerService();
    const lines = [
      'const q1 = `SELECT * FROM users WHERE id = ${userId}`;',
      'const q2 = prisma.$queryRaw`SELECT * FROM users WHERE id = ${id}`;',
      'const q3 = db.query("SELECT * FROM users WHERE id = $1", [id]);',
    ];
    assert.deepStrictEqual(scanner.detectUnsafeQueries(lines), [1, 2]);
  });
});
