/**
 * Hardened `X-Forwarded-For` client IP parser for rate-limiting and audit logging.
 *
 * Security model:
 * - Attackers control the *left-most* entries of `X-Forwarded-For` when sending
 *   spoofed headers through a reverse proxy chain.
 * - Each trusted proxy appends the socket address of its immediate peer to the
 *   *right-hand* side of the header.
 * - Therefore, with `trustedProxyHops = k`, we count `k` hops from the right
 *   and return the client IP directly before the trusted proxy boundary.
 */

export interface TrustedClientIpOptions {
  /** Number of trusted reverse-proxy hops in front of the application. Defaults to 1. */
  trustedProxyHops?: number;
  /** Direct socket / peer IP used when `X-Forwarded-For` is absent or malformed. */
  fallbackIp?: string;
}

export interface ParsedClientIpResult {
  /** Normalized client IP suitable as a rate-limit bucket key. */
  ip: string;
  /** Where the resolved IP originated. */
  source: 'x-forwarded-for' | 'x-real-ip' | 'fallback' | 'unknown';
  /** Valid IP entries parsed from `X-Forwarded-For` in header order. */
  chain: string[];
  /** Whether any malformed or untrusted entries were stripped/ignored. */
  hadMalformedEntries: boolean;
}

const DEFAULT_FALLBACK_IP = 'unknown';

/**
 * Checks whether a string is a valid dotted-quad IPv4 address (0-255 per octet).
 */
export function isValidIpv4(value: string): boolean {
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    // Reject leading zeros like "01" or "001" to avoid octal ambiguity.
    if (part.length > 1 && part.startsWith('0')) return false;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return false;
  }
  return true;
}

/**
 * Checks whether a string is a valid IPv6 address (including compressed `::` forms
 * and IPv4-mapped `::ffff:a.b.c.d` addresses).
 */
export function isValidIpv6(value: string): boolean {
  if (!value.includes(':') || value.length > 45) return false;
  // Reject triple colons or multiple `::` compressions.
  if (value.includes(':::')) return false;
  const doubleColonParts = value.split('::');
  if (doubleColonParts.length > 2) return false;

  const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const right = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];

  const checkTailIpv4 = (segments: string[]): number => {
    if (segments.length === 0) return 0;
    const last = segments[segments.length - 1];
    if (last.includes('.')) {
      if (!isValidIpv4(last)) return -1;
      return 1;
    }
    return 0;
  };

  let embeddedIpv4 = 0;
  if (doubleColonParts.length === 2) {
    const leftV4 = checkTailIpv4(left);
    if (leftV4 > 0) return false; // IPv4 suffix can only appear at the end.
    const rightV4 = checkTailIpv4(right);
    if (rightV4 < 0) return false;
    embeddedIpv4 = rightV4;
  } else {
    const leftV4 = checkTailIpv4(left);
    if (leftV4 < 0) return false;
    embeddedIpv4 = leftV4;
  }

  const hexSegments = [...left, ...right].slice(
    0,
    left.length + right.length - embeddedIpv4,
  );
  for (const seg of hexSegments) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(seg)) return false;
  }

  const totalHextets = hexSegments.length + embeddedIpv4 * 2;
  if (doubleColonParts.length === 2) {
    return totalHextets < 8;
  }
  return totalHextets === 8;
}

/**
 * Strips whitespace, optional IPv6 brackets, and optional `:port` suffix.
 * Returns `null` if the resulting token is not a valid IPv4 or IPv6 literal.
 */
export function normalizeIpToken(raw: string): string | null {
  let token = raw.trim();
  if (!token) return null;

  // Handle RFC 7239-style quoted entries or bracketed IPv6 `[::1]:8080`.
  if (token.startsWith('"') && token.endsWith('"') && token.length > 1) {
    token = token.slice(1, -1).trim();
  }

  if (token.startsWith('[')) {
    const closeIdx = token.indexOf(']');
    if (closeIdx === -1) return null;
    const host = token.slice(1, closeIdx);
    const rest = token.slice(closeIdx + 1);
    if (rest && !/^:\d{1,5}$/.test(rest)) return null;
    token = host;
  } else {
    // Strip port from IPv4 `1.2.3.4:443` without mangling IPv6 addresses.
    const colonCount = (token.match(/:/g) || []).length;
    if (colonCount === 1) {
      const [host, port] = token.split(':');
      if (!/^\d{1,5}$/.test(port)) return null;
      token = host;
    }
  }

  if (isValidIpv4(token)) {
    return token;
  }
  if (isValidIpv6(token)) {
    return token.toLowerCase();
  }
  return null;
}

/**
 * Extracts a header value case-insensitively from `Headers` or a plain object map.
 */
export function readHeaderValue(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const lower = name.toLowerCase();
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return headers.get(name) ?? headers.get(lower) ?? undefined;
  }
  const map = headers as Record<string, string | string[] | undefined>;
  for (const [key, value] of Object.entries(map)) {
    if (key.toLowerCase() === lower) {
      return Array.isArray(value) ? value.join(', ') : value;
    }
  }
  return undefined;
}

/**
 * Resolves the trusted client IP from request headers while defending against
 * left-side `X-Forwarded-For` spoofing attacks.
 */
export function parseTrustedClientIp(
  headers: Headers | Record<string, string | string[] | undefined>,
  options: TrustedClientIpOptions = {},
): ParsedClientIpResult {
  const rawHops = options.trustedProxyHops ?? 1;
  const trustedProxyHops = Number.isInteger(rawHops) && rawHops >= 0 ? rawHops : 1;
  const normalizedFallback = options.fallbackIp ? normalizeIpToken(options.fallbackIp) : null;

  // When no proxy hops are trusted, never trust client-supplied forwarding headers.
  if (trustedProxyHops === 0) {
    return {
      ip: normalizedFallback ?? DEFAULT_FALLBACK_IP,
      source: normalizedFallback ? 'fallback' : 'unknown',
      chain: [],
      hadMalformedEntries: false,
    };
  }

  const xffRaw = readHeaderValue(headers, 'x-forwarded-for');
  if (xffRaw && xffRaw.trim().length > 0) {
    const tokens = xffRaw.split(',');
    const chain: string[] = [];
    let hadMalformedEntries = false;

    for (const tok of tokens) {
      const normalized = normalizeIpToken(tok);
      if (normalized) {
        chain.push(normalized);
      } else if (tok.trim().length > 0) {
        hadMalformedEntries = true;
      }
    }

    if (chain.length > 0) {
      // With `k` trusted proxies appending to the right, index `chain.length - k`
      // is the right-most untrusted client IP appended by the outermost trusted proxy.
      const clientIndex = Math.max(0, chain.length - trustedProxyHops);
      return {
        ip: chain[clientIndex],
        source: 'x-forwarded-for',
        chain,
        hadMalformedEntries,
      };
    }

    // All entries in X-Forwarded-For were malformed.
    const realIp = normalizeIpToken(readHeaderValue(headers, 'x-real-ip') ?? '');
    if (realIp) {
      return {
        ip: realIp,
        source: 'x-real-ip',
        chain: [],
        hadMalformedEntries: true,
      };
    }

    return {
      ip: normalizedFallback ?? DEFAULT_FALLBACK_IP,
      source: normalizedFallback ? 'fallback' : 'unknown',
      chain: [],
      hadMalformedEntries: true,
    };
  }

  const realIp = normalizeIpToken(readHeaderValue(headers, 'x-real-ip') ?? '');
  if (realIp) {
    return {
      ip: realIp,
      source: 'x-real-ip',
      chain: [],
      hadMalformedEntries: false,
    };
  }

  return {
    ip: normalizedFallback ?? DEFAULT_FALLBACK_IP,
    source: normalizedFallback ? 'fallback' : 'unknown',
    chain: [],
    hadMalformedEntries: false,
  };
}
