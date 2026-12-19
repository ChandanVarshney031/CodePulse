import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DeadExportReachabilityService } from './dead-export-reachability.service.ts';

describe('DeadExportReachabilityService (AST-ANALYZER-05)', () => {
  it('identifies unreferenced exports across module graph', () => {
    const analyzer = new DeadExportReachabilityService();
    const dead = analyzer.findUnusedExports({
      'utils.ts': { exports: ['usedFn', 'legacyFn'], imports: [] },
      'main.ts': { exports: [], imports: [{ from: 'utils.ts', symbols: ['usedFn'] }] },
    });
    assert.deepStrictEqual(dead, { 'utils.ts': ['legacyFn'] });
  });
});
