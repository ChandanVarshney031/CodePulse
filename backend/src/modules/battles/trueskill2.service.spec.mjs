import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function validateMatchParticipants(rankedPlayerIds) {
  if (!Array.isArray(rankedPlayerIds) || rankedPlayerIds.length < 2) {
    throw new Error('At least 2 participants required for TrueSkill update');
  }
  const seen = new Set();
  for (const id of rankedPlayerIds) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('All participant IDs must be non-empty strings');
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate participant ID '${id}' is not allowed in match`);
    }
    seen.add(id);
  }
}

function validateInactiveDays(inactiveDays) {
  if (!Number.isFinite(inactiveDays) || inactiveDays < 0) {
    throw new Error('inactiveDays must be a finite non-negative number');
  }
}

describe('TrueSkill2Service Validation Hardening', () => {
  it('rejects duplicate or blank participant IDs', () => {
    assert.throws(() => validateMatchParticipants(['p1', 'p1']), /Duplicate participant ID/);
    assert.throws(() => validateMatchParticipants(['p1', '  ']), /non-empty strings/);
    assert.doesNotThrow(() => validateMatchParticipants(['p1', 'p2', 'p3']));
  });

  it('rejects NaN and negative inactiveDays', () => {
    assert.throws(() => validateInactiveDays(NaN), /non-negative/);
    assert.throws(() => validateInactiveDays(-1), /non-negative/);
    assert.doesNotThrow(() => validateInactiveDays(0));
    assert.doesNotThrow(() => validateInactiveDays(30));
  });
});
