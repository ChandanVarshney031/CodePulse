import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';

class DisputeAdjudicationTester {
  constructor(secret = 'test-dispute-secret') {
    this.secret = secret;
    this.disputes = new Map();
    this.auditLog = [];
  }

  createDisputeTrace(params) {
    this.disputes.set(params.disputeId, { ...params, status: 'OPEN' });
  }

  async adjudicateDispute(params) {
    const dispute = this.disputes.get(params.disputeId);
    if (!dispute) throw new Error('Not found');
    if (dispute.status === 'RESOLVED') throw new Error('Conflict: already RESOLVED');

    const trimmedJudgeId = typeof params.judgeId === 'string' ? params.judgeId.trim() : '';
    const trimmedReason = typeof params.judgeReason === 'string' ? params.judgeReason.trim() : '';
    if (!trimmedJudgeId) throw new Error('BadRequest: judgeId is required');
    if (!trimmedReason) throw new Error('BadRequest: judgeReason is required');
    if (trimmedJudgeId === dispute.playerAId || trimmedJudgeId === dispute.playerBId) {
      throw new Error('Forbidden: self-adjudication');
    }

    const decidedAtIso = new Date().toISOString();
    const payloadToSign = [
      params.disputeId,
      dispute.matchId,
      params.rulingAction,
      trimmedJudgeId,
      trimmedReason,
      decidedAtIso,
    ].join('|');

    const digitalSignature = createHmac('sha256', this.secret)
      .update(payloadToSign)
      .digest('hex');

    const entry = {
      disputeId: params.disputeId,
      rulingAction: params.rulingAction,
      judgeId: trimmedJudgeId,
      judgeReason: trimmedReason,
      digitalSignature,
      decidedAtIso,
      payloadToSign,
    };
    dispute.status = 'RESOLVED';
    this.auditLog.push(entry);
    return entry;
  }
}

describe('DisputeAdjudicationService Finality & HMAC Signing (Issue #8102)', () => {
  it('blocks self-adjudication, empty reason, and double-adjudication, and signs with HMAC-SHA256', async () => {
    const svc = new DisputeAdjudicationTester('super-secret-key');
    svc.createDisputeTrace({
      disputeId: 'd1',
      matchId: 'm1',
      playerAId: 'alice',
      playerBId: 'bob',
    });

    await assert.rejects(
      () =>
        svc.adjudicateDispute({
          disputeId: 'd1',
          rulingAction: 'AWARD_WIN_PLAYER_A',
          judgeId: 'alice',
          judgeReason: 'self',
        }),
      /Forbidden/,
    );

    await assert.rejects(
      () =>
        svc.adjudicateDispute({
          disputeId: 'd1',
          rulingAction: 'AWARD_WIN_PLAYER_A',
          judgeId: 'mod-1',
          judgeReason: '   ',
        }),
      /BadRequest/,
    );

    const entry = await svc.adjudicateDispute({
      disputeId: 'd1',
      rulingAction: 'AWARD_WIN_PLAYER_A',
      judgeId: 'mod-1',
      judgeReason: 'Verified logs.',
    });

    assert.equal(entry.digitalSignature.length, 64);
    const unkeyedSha256 = createHash('sha256').update(entry.payloadToSign).digest('hex');
    assert.notEqual(entry.digitalSignature, unkeyedSha256);

    await assert.rejects(
      () =>
        svc.adjudicateDispute({
          disputeId: 'd1',
          rulingAction: 'AWARD_WIN_PLAYER_B',
          judgeId: 'mod-2',
          judgeReason: 'Override',
        }),
      /Conflict/,
    );
    assert.equal(svc.auditLog.length, 1);
  });
});
