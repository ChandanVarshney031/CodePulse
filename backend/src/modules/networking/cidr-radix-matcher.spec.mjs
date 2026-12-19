import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CidrRadixMatcherService } from './cidr-radix-matcher.service.ts';

describe('CidrRadixMatcherService (NET-MESH-06)', () => {
  it('matches IPv4 addresses against registered CIDR subnets accurately', () => {
    const matcher = new CidrRadixMatcherService();
    matcher.addCidr('10.24.0.0/16');
    matcher.addCidr('192.168.1.128/25');

    assert.strictEqual(matcher.matches('10.24.55.9'), true);
    assert.strictEqual(matcher.matches('10.25.0.1'), false);
    assert.strictEqual(matcher.matches('192.168.1.200'), true);
    assert.strictEqual(matcher.matches('192.168.1.10'), false);
  });
});
