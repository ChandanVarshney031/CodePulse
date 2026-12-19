import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CardinalityLabelGuardService } from './cardinality-label-guard.service.ts';

describe('CardinalityLabelGuardService (TELEMETRY-PIPE-04)', () => {
  it('collapses excess unique label values into __overflow__', () => {
    const guard = new CardinalityLabelGuardService(2);
    assert.strictEqual(guard.sanitizeLabel('http_req', 'route', '/a'), '/a');
    assert.strictEqual(guard.sanitizeLabel('http_req', 'route', '/b'), '/b');
    assert.strictEqual(guard.sanitizeLabel('http_req', 'route', '/c'), '__overflow__');
    assert.strictEqual(guard.sanitizeLabel('http_req', 'route', '/a'), '/a');
    assert.strictEqual(guard.getCardinality('http_req', 'route'), 2);
  });
});
