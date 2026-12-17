import { Injectable, Logger } from '@nestjs/common';

export interface BattleAuditPayload {
  battleId: string;
  challengerId: string;
  opponentId: string;
  challengerIp: string;
  opponentIp: string;
  reactionTimesMs: number[]; // response time per question
  recentMatchHistory: Array<{ opponentId: string; forfeited: boolean; timestamp: number }>;
}

export interface AntiCheatVerdict {
  isSuspicious: boolean;
  quarantined: boolean;
  reasons: string[];
  action: 'PASS' | 'QUARANTINE' | 'SHADOW_BAN';
}

@Injectable()
export class BattleAntiCheatService {
  private readonly logger = new Logger(BattleAntiCheatService.name);

  private normalizeIp(ip?: string): string {
    if (!ip || typeof ip !== 'string') return '';
    const trimmed = ip.trim().toLowerCase();
    return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
  }

  /**
   * Analyzes reaction time entropy, win-trading pairs, and subnet collisions
   */
  evaluateBattle(payload: BattleAuditPayload): AntiCheatVerdict {
    const reasons: string[] = [];

    if (
      payload.challengerId &&
      payload.opponentId &&
      payload.challengerId === payload.opponentId
    ) {
      reasons.push('Self-play detected: identical challenger and opponent user ID.');
    }

    // 1. IP / Subnet Collision Check (Sybil attack / self-play)
    const challengerIp = this.normalizeIp(payload.challengerIp);
    const opponentIp = this.normalizeIp(payload.opponentIp);
    if (challengerIp && opponentIp && challengerIp === opponentIp) {
      reasons.push('Identical IP address detected between challenger and opponent.');
    }

    // 2. Reaction Time Entropy & Inhuman Speed (< 250ms with zero variance)
    const rawReactions = Array.isArray(payload.reactionTimesMs)
      ? payload.reactionTimesMs
      : [];
    const validReactions = rawReactions.filter(
      (val) => typeof val === 'number' && Number.isFinite(val) && val >= 0,
    );

    if (validReactions.length !== rawReactions.length) {
      reasons.push(
        'Tampered reaction time telemetry detected (non-finite or negative value).',
      );
    }

    if (validReactions.length >= 3) {
      const avgReaction =
        validReactions.reduce((a, b) => a + b, 0) / validReactions.length;

      if (avgReaction < 250) {
        reasons.push(`Inhuman average reaction time detected: ${avgReaction.toFixed(0)}ms.`);
      }

      const variance =
        validReactions.reduce((sum, val) => sum + Math.pow(val - avgReaction, 2), 0) /
        validReactions.length;
      const stdDev = Math.sqrt(variance);

      if (stdDev < 15 && avgReaction < 600) {
        reasons.push(`Bot-like mechanical timing detected with near-zero std deviation (${stdDev.toFixed(1)}ms).`);
      }
    }

    // 3. Win-Trading Collusion Detector (> 3 matches against same opponent in 2h with forfeits)
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const recentHistory = Array.isArray(payload.recentMatchHistory)
      ? payload.recentMatchHistory
      : [];
    const recentAgainstOpponent = recentHistory.filter(
      m => m.opponentId === payload.opponentId && m.timestamp > twoHoursAgo
    );

    if (recentAgainstOpponent.length >= 3) {
      const forfeitCount = recentAgainstOpponent.filter(m => m.forfeited).length;
      if (forfeitCount >= 2) {
        reasons.push(`Win-trading pattern identified: ${recentAgainstOpponent.length} repetitive matches with ${forfeitCount} forfeits in 2 hours.`);
      }
    }

    const isSuspicious = reasons.length > 0;
    let action: AntiCheatVerdict['action'] = 'PASS';

    if (
      reasons.some(
        (r) =>
          r.includes('Identical IP') ||
          r.includes('Win-trading') ||
          r.includes('Self-play'),
      )
    ) {
      action = 'SHADOW_BAN';
    } else if (isSuspicious) {
      action = 'QUARANTINE';
    }

    if (isSuspicious) {
      this.logger.warn(`Battle ${payload.battleId} flagged by Anti-Cheat: ${reasons.join(' | ')}`);
    }

    return {
      isSuspicious,
      quarantined: action !== 'PASS',
      reasons,
      action,
    };
  }
}
