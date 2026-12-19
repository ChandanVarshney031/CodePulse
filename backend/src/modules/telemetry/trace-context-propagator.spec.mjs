import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TraceContextPropagatorService } from './trace-context-propagator.service.ts';

describe('TraceContextPropagatorService (TELEMETRY-PIPE-07)', () => {
  it('propagates traceId to child spans and rejects malformed headers', () => {
    const prop = new TraceContextPropagatorService();
    const root = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const child = prop.createChildHeader(root);
    const parsedChild = prop.parse(child);

    assert.ok(parsedChild);
    assert.strictEqual(parsedChild.traceId, '4bf92f3577b34da6a3ce929d0e0e4736');
    assert.notStrictEqual(parsedChild.parentId, '00f067aa0ba902b7');
    assert.strictEqual(prop.parse('invalid-header'), null);
  });
});
