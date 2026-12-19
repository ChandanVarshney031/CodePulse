import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UnsafeEvalPatternGuardService } from './unsafe-eval-pattern-guard.service.ts';

describe('UnsafeEvalPatternGuardService (AST-ANALYZER-04)', () => {
  it('flags eval and dynamic Function calls with exact line numbers', () => {
    const guard = new UnsafeEvalPatternGuardService();
    const findings = guard.scan('const a = 1;\nconst fn = new Function("return 1");\neval("2+2");');
    assert.strictEqual(findings.length, 2);
    assert.strictEqual(findings[0].rule, 'NO_FUNCTION_CONSTRUCTOR');
    assert.strictEqual(findings[1].line, 3);
  });
});
