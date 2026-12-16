import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function normalizeIp(ip) {
  if (!ip || typeof ip !== 'string') return '';
  const trimmed = ip.trim().toLowerCase();
  return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

function evaluateBattle(payload) {
  const reasons = [];
  if (payload.challengerId && payload.opponentId && payload.challengerId === payload.opponentId) {
    reasons.push('Self-play detected: identical challenger and opponent user ID.');
  }

  const cIp = normalizeIp(payload.challengerIp);
  const oIp = normalizeIp(payload.opponentIp);
  if (cIp && oIp && cIp === oIp) {
    reasons.push('Identical IP address detected between challenger and opponent.');
  }

  const rawReactions = Array.isArray(payload.reactionTimesMs) ? payload.reactionTimesMs : [];
  const validReactions = rawReactions.filter(
    (val) => typeof val === 'number' && Number.isFinite(val) && val >= 0,
  );
  if (validReactions.length !== rawReactions.length) {
    reasons.push('Tampered reaction time telemetry detected (non-finite or negative value).');
  }

  if (validReactions.length >= 3) {
    const avgReaction = validReactions.reduce((a, b) => a + b, 0) / validReactions.length;
    if (avgReaction < 250) {
      reasons.push(`Inhuman average reaction time detected: ${avgReaction.toFixed(0)}ms.`);
    }
    const variance =
      validReactions.reduce((sum, val) => sum + Math.pow(val - avgReaction, 2), 0) /
      validReactions.length;
    const stdDev = Math.sqrt(variance);
    if (stdDev < 15 && avgReaction < 600) {
      reasons.push(`Bot-like mechanical timing detected (${stdDev.toFixed(1)}ms).`);
    }
  }

  let action = 'PASS';
  if (
    reasons.some(
      (r) =>
        r.includes('Identical IP') ||
        r.includes('Win-trading') ||
        r.includes('Self-play'),
    )
  ) {
    action = 'SHADOW_BAN';
  } else if (reasons.length > 0) {
    action = 'QUARANTINE';
  }

  return { isSuspicious: reasons.length > 0, quarantined: action !== 'PASS', reasons, action };
}

describe('BattleAntiCheatService IP & NaN Hardening (Issue #8098)', () => {
  it('flags IPv6-mapped IPv4 Sybil collisions as SHADOW_BAN', () => {
    const verdict = evaluateBattle({
      challengerId: 'u1',
      opponentId: 'u2',
      challengerIp: '203.0.113.195',
      opponentIp: '::FFFF:203.0.113.195 ',
      reactionTimesMs: [1200, 1500, 1800],
    });
    assert.equal(verdict.isSuspicious, true);
    assert.equal(verdict.action, 'SHADOW_BAN');
  });

  it('prevents NaN or negative reactionTimesMs from masking bot timing', () => {
    const verdict = evaluateBattle({
      challengerId: 'u1',
      opponentId: 'u2',
      challengerIp: '198.51.100.1',
      opponentIp: '198.51.100.2',
      reactionTimesMs: [110, 115, 112, NaN, -50],
    });
    assert.equal(verdict.isSuspicious, true);
    assert.equal(verdict.quarantined, true);
    assert.equal(verdict.action, 'QUARANTINE');
    assert.ok(verdict.reasons.some((r) => r.includes('Tampered reaction time')));
    assert.ok(verdict.reasons.some((r) => r.includes('Inhuman average reaction time')));
  });
});
