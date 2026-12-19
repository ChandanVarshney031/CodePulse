import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GrpcDeadlinePropagatorService } from './grpc-deadline-propagator.service.ts';

describe('GrpcDeadlinePropagatorService (NET-MESH-03)', () => {
  it('propagates remaining deadline and aborts when budget falls below minimum hop', () => {
    const prop = new GrpcDeadlinePropagatorService(20);
    const ok = prop.propagateForDownstream(1500, 10, 1000);
    assert.strictEqual(ok.allowed, true);
    assert.strictEqual(ok.remainingMs, 490);

    const expired = prop.propagateForDownstream(1025, 10, 1000);
    assert.strictEqual(expired.allowed, false);
  });
});
