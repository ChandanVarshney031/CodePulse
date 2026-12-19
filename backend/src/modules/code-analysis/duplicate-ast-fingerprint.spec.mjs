import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DuplicateAstFingerprintService } from './duplicate-ast-fingerprint.service.ts';

describe('DuplicateAstFingerprintService (AST-ANALYZER-08)', () => {
  it('computes high Jaccard similarity for duplicated token sequences', () => {
    const svc = new DuplicateAstFingerprintService(3);
    const a = 'for ( let i = 0 ; i < n ; i ++ ) { sum += i ; }';
    const b = '// comment\nfor ( let i = 0 ; i < n ; i ++ ) { sum += i ; }';
    const c = 'return Math.max ( x , y ) ;';

    assert.strictEqual(svc.jaccardSimilarity(a, b), 1);
    assert.strictEqual(svc.jaccardSimilarity(a, c), 0);
  });
});
