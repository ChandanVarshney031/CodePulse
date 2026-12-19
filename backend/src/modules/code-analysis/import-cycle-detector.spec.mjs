import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ImportCycleDetectorService } from './import-cycle-detector.service.ts';

describe('ImportCycleDetectorService (AST-ANALYZER-03)', () => {
  it('detects circular module dependency SCCs via Tarjan algorithm', () => {
    const detector = new ImportCycleDetectorService();
    const cycles = detector.findCycles({
      'a.ts': ['b.ts'],
      'b.ts': ['c.ts'],
      'c.ts': ['a.ts'],
      'd.ts': ['a.ts'],
    });
    assert.deepStrictEqual(cycles, [['a.ts', 'b.ts', 'c.ts']]);
  });
});
