import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function evaluateHealth(multiCloudDrService, geoDnsService) {
  const timestamp = new Date().toISOString();
  const checks = {};
  let isDegraded = false;
  let isCritical = false;

  if (multiCloudDrService) {
    const drReport = multiCloudDrService.generateReport();
    const dbStatus = drReport?.databaseReplication?.status;
    const primaryHealthy = drReport?.primaryProbe?.isHealthy;
    const secondaryHealthy = drReport?.secondaryProbe?.isHealthy;
    const overallHealth = drReport?.overallHealth;

    if (
      dbStatus === 'DISCONNECTED' ||
      overallHealth === 'CRITICAL' ||
      (primaryHealthy === false && secondaryHealthy === false)
    ) {
      isCritical = true;
      checks.dr = 'unhealthy';
    } else if (
      dbStatus === 'DEGRADED' ||
      overallHealth === 'DEGRADED' ||
      primaryHealthy === false ||
      secondaryHealthy === false
    ) {
      isDegraded = true;
      checks.dr = 'degraded';
    } else {
      checks.dr = 'ok';
    }
  }

  if (geoDnsService) {
    const geoStatus = geoDnsService.getGeoDnsStatus();
    const hubs = geoStatus?.hubs || geoStatus?.regions || [];
    const unhealthyHubs = Array.isArray(hubs)
      ? hubs.filter((h) => h?.healthy === false || h?.status === 'DOWN')
      : [];

    if (Array.isArray(hubs) && hubs.length > 0 && unhealthyHubs.length === hubs.length) {
      isCritical = true;
      checks.geoDns = 'unhealthy';
    } else if (unhealthyHubs.length > 0) {
      isDegraded = true;
      checks.geoDns = 'degraded';
    } else {
      checks.geoDns = 'ok';
    }
  }

  if (isCritical) {
    const err = new Error('Service Unavailable');
    err.statusCode = 503;
    err.payload = { status: 'unhealthy', timestamp, checks };
    throw err;
  }

  return {
    status: isDegraded ? 'degraded' : 'ok',
    timestamp,
    checks,
  };
}

describe('HealthController DR & Geo-DNS Probe Evaluation (Issue #8167)', () => {
  it('returns ok when DR and Geo-DNS checks are healthy', () => {
    const dr = {
      generateReport: () => ({
        databaseReplication: { status: 'SYNCHRONIZED' },
        primaryProbe: { isHealthy: true },
        secondaryProbe: { isHealthy: true },
      }),
    };
    const geo = {
      getGeoDnsStatus: () => ({
        hubs: [{ healthy: true }, { healthy: true }],
      }),
    };

    const res = evaluateHealth(dr, geo);
    assert.equal(res.status, 'ok');
    assert.equal(res.checks.dr, 'ok');
    assert.equal(res.checks.geoDns, 'ok');
  });

  it('returns degraded when a secondary probe or hub is unhealthy', () => {
    const dr = {
      generateReport: () => ({
        databaseReplication: { status: 'SYNCHRONIZED' },
        primaryProbe: { isHealthy: true },
        secondaryProbe: { isHealthy: false },
      }),
    };
    const res = evaluateHealth(dr, null);
    assert.equal(res.status, 'degraded');
    assert.equal(res.checks.dr, 'degraded');
  });

  it('throws 503 ServiceUnavailable when database replication is DISCONNECTED', () => {
    const dr = {
      generateReport: () => ({
        databaseReplication: { status: 'DISCONNECTED' },
        primaryProbe: { isHealthy: false },
        secondaryProbe: { isHealthy: false },
      }),
    };
    assert.throws(
      () => evaluateHealth(dr, null),
      (err) => err.statusCode === 503 && err.payload.status === 'unhealthy',
    );
  });
});
