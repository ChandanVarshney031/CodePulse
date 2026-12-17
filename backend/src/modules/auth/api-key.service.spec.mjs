import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const MAX_RATE_LIMIT = 100_000;

function validateCreateApiKeyInput(dto) {
  const trimmedName = typeof dto?.name === 'string' ? dto.name.trim() : '';
  if (!trimmedName) {
    throw new Error('BadRequest: API key name is required');
  }

  let expiresAt = null;
  if (dto.expiresAt !== undefined && dto.expiresAt !== null && dto.expiresAt !== '') {
    const parsed = new Date(dto.expiresAt);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error('BadRequest: Invalid expiresAt date format');
    }
    expiresAt = parsed;
  }

  let rateLimit = 1000;
  if (dto.rateLimit !== undefined && dto.rateLimit !== null) {
    if (
      typeof dto.rateLimit !== 'number' ||
      !Number.isFinite(dto.rateLimit) ||
      dto.rateLimit <= 0
    ) {
      throw new Error('BadRequest: rateLimit must be a positive finite number');
    }
    rateLimit = Math.min(MAX_RATE_LIMIT, Math.floor(dto.rateLimit));
  }

  return { name: trimmedName, expiresAt, rateLimit };
}

function hasRequiredScopes(storedScopes, requiredScopes) {
  if (!requiredScopes || requiredScopes.length === 0) return true;
  const granted = Array.isArray(storedScopes) ? storedScopes : [];
  return requiredScopes.every(
    (req) => granted.includes('*') || granted.includes('admin:*') || granted.includes(req),
  );
}

describe('ApiKeyService Input & Scope Hardening', () => {
  it('rejects blank names, invalid expiresAt dates, and non-finite/non-positive rateLimit', () => {
    assert.throws(() => validateCreateApiKeyInput({ name: '   ' }), /BadRequest/);
    assert.throws(
      () => validateCreateApiKeyInput({ name: 'k1', expiresAt: 'not-a-date' }),
      /Invalid expiresAt/,
    );
    assert.throws(
      () => validateCreateApiKeyInput({ name: 'k1', rateLimit: Infinity }),
      /rateLimit/,
    );
    assert.throws(
      () => validateCreateApiKeyInput({ name: 'k1', rateLimit: -10 }),
      /rateLimit/,
    );

    const capped = validateCreateApiKeyInput({ name: '  My Key  ', rateLimit: 500_000 });
    assert.equal(capped.name, 'My Key');
    assert.equal(capped.rateLimit, 100_000);
  });

  it('handles null/undefined stored scopes without throwing TypeError', () => {
    assert.equal(hasRequiredScopes(null, ['read:analytics']), false);
    assert.equal(hasRequiredScopes(undefined, ['read:analytics']), false);
    assert.equal(hasRequiredScopes(['read:analytics'], ['read:analytics']), true);
    assert.equal(hasRequiredScopes(['*'], ['write:battles']), true);
  });
});
