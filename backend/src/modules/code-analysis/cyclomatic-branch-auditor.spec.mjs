import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CyclomaticBranchAuditorService } from './cyclomatic-branch-auditor.service.ts';

describe('CyclomaticBranchAuditorService (AST-ANALYZER-02)', () => {
  it('calculates McCabe complexity and flags violations above threshold', () => {
    const auditor = new CyclomaticBranchAuditorService(3);
    assert.deepStrictEqual(auditor.computeCyclomatic('const x = a ? 1 : 2;'), {
      complexity: 2,
      compliant: true,
    });
    assert.strictEqual(
      auditor.computeCyclomatic('if (a && b || c) { while (d) {} }').compliant,
      false,
    );
  });
});
