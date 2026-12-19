import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DependencySloCorrelatorService } from './dependency-slo-correlator.service.ts';

describe('DependencySloCorrelatorService (TELEMETRY-PIPE-10)', () => {
  it('pinpoints leaf failing dependency instead of cascading callers', () => {
    const corr = new DependencySloCorrelatorService();
    corr.addDependency('api-gateway', 'auth-service');
    corr.addDependency('auth-service', 'postgres-primary');

    corr.setServiceHealth('api-gateway', false);
    corr.setServiceHealth('auth-service', false);
    corr.setServiceHealth('postgres-primary', false);

    assert.deepStrictEqual(corr.findRootCauses(), ['postgres-primary']);
  });
});
