import { describe, it, expect } from 'vitest';
import {
  isValidIpv4,
  isValidIpv6,
  normalizeIpToken,
  parseTrustedClientIp,
} from './trusted-client-ip';

describe('trusted-client-ip (#8572)', () => {
  describe('IP validators and normalizer', () => {
    it('validates IPv4 literals strictly and rejects leading zeros or out-of-range octets', () => {
      expect(isValidIpv4('203.0.113.10')).toBe(true);
      expect(isValidIpv4('0.0.0.0')).toBe(true);
      expect(isValidIpv4('255.255.255.255')).toBe(true);
      expect(isValidIpv4('256.0.0.1')).toBe(false);
      expect(isValidIpv4('01.2.3.4')).toBe(false);
      expect(isValidIpv4('1.2.3')).toBe(false);
      expect(isValidIpv4('1.2.3.4.5')).toBe(false);
    });

    it('validates IPv6 literals including compressed and IPv4-mapped forms', () => {
      expect(isValidIpv6('::1')).toBe(true);
      expect(isValidIpv6('2001:db8::1')).toBe(true);
      expect(isValidIpv6('::ffff:192.0.2.1')).toBe(true);
      expect(isValidIpv6('2001:db8:0:0:0:0:2:1')).toBe(true);
      expect(isValidIpv6('2001:::1')).toBe(false);
      expect(isValidIpv6('2001::db8::1')).toBe(false);
      expect(isValidIpv6('2001:db8::999.0.0.1')).toBe(false);
    });

    it('strips brackets, quotes, and ports safely', () => {
      expect(normalizeIpToken(' 198.51.100.7:443 ')).toBe('198.51.100.7');
      expect(normalizeIpToken('"[2001:DB8::1]:8443"')).toBe('2001:db8::1');
      expect(normalizeIpToken('not-an-ip')).toBeNull();
      expect(normalizeIpToken('[2001:db8::1]:bad')).toBeNull();
      expect(normalizeIpToken('[2001:db8::1')).toBeNull();
    });
  });

  describe('parseTrustedClientIp', () => {
    it('prevents left-side X-Forwarded-For spoofing using trusted proxy hop count', () => {
      // Attacker injected "1.1.1.1" on the left; outermost trusted proxy appended "203.0.113.42".
      const headers = new Headers({
        'x-forwarded-for': '1.1.1.1, 198.51.100.99, 203.0.113.42',
      });

      const oneHop = parseTrustedClientIp(headers, { trustedProxyHops: 1 });
      expect(oneHop.ip).toBe('203.0.113.42');
      expect(oneHop.source).toBe('x-forwarded-for');
      expect(oneHop.chain).toEqual(['1.1.1.1', '198.51.100.99', '203.0.113.42']);
      expect(oneHop.hadMalformedEntries).toBe(false);

      const twoHops = parseTrustedClientIp(headers, { trustedProxyHops: 2 });
      expect(twoHops.ip).toBe('198.51.100.99');
    });

    it('ignores forwarding headers entirely when trustedProxyHops is 0', () => {
      const result = parseTrustedClientIp(
        { 'X-Forwarded-For': '1.2.3.4', 'X-Real-IP': '5.6.7.8' },
        { trustedProxyHops: 0, fallbackIp: '127.0.0.1' },
      );
      expect(result.ip).toBe('127.0.0.1');
      expect(result.source).toBe('fallback');
      expect(result.chain).toEqual([]);
    });

    it('skips malformed X-Forwarded-For entries and falls back safely', () => {
      const partial = parseTrustedClientIp(
        { 'x-forwarded-for': 'spoofed, 203.0.113.55, garbage' },
        { trustedProxyHops: 1 },
      );
      expect(partial.ip).toBe('203.0.113.55');
      expect(partial.hadMalformedEntries).toBe(true);

      const allBad = parseTrustedClientIp(
        { 'x-forwarded-for': 'bad1, bad2' },
        { trustedProxyHops: 1, fallbackIp: '10.0.0.1' },
      );
      expect(allBad.ip).toBe('10.0.0.1');
      expect(allBad.source).toBe('fallback');
      expect(allBad.hadMalformedEntries).toBe(true);
    });

    it('falls back to X-Real-IP when X-Forwarded-For is absent or invalid', () => {
      const result = parseTrustedClientIp(
        { 'X-Real-IP': '[2001:DB8::5]:443' },
        { trustedProxyHops: 1, fallbackIp: '127.0.0.1' },
      );
      expect(result.ip).toBe('2001:db8::5');
      expect(result.source).toBe('x-real-ip');
    });

    it('returns unknown when no valid IP or fallback is available', () => {
      const result = parseTrustedClientIp({});
      expect(result).toEqual({
        ip: 'unknown',
        source: 'unknown',
        chain: [],
        hadMalformedEntries: false,
      });
    });
  });
});
