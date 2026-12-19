import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DnsSrvFailoverCacheService } from './dns-srv-failover-cache.service.ts';

describe('DnsSrvFailoverCacheService (NET-MESH-02)', () => {
  it('fails over to secondary endpoint and recovers after cooldown', () => {
    const dns = new DnsSrvFailoverCacheService();
    dns.registerEndpoints('pg-read', [
      { host: '10.0.1.1', port: 5432, priority: 1, weight: 100, healthy: true, unhealthyUntilMs: 0 },
      { host: '10.0.1.2', port: 5432, priority: 2, weight: 50, healthy: true, unhealthyUntilMs: 0 },
    ]);

    assert.strictEqual(dns.resolveBest('pg-read', 100)?.host, '10.0.1.1');
    dns.markUnhealthy('pg-read', '10.0.1.1', 5432, 1000, 100);
    assert.strictEqual(dns.resolveBest('pg-read', 500)?.host, '10.0.1.2');
    assert.strictEqual(dns.resolveBest('pg-read', 1200)?.host, '10.0.1.1');
  });
});
