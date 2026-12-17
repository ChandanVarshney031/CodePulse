import { BattleAntiCheatService } from './anti-cheat.service';

describe('BattleAntiCheatService', () => {
  let service: BattleAntiCheatService;

  beforeEach(() => {
    service = new BattleAntiCheatService();
  });

  it('passes normal human player reaction times and distinct IPs', () => {
    const verdict = service.evaluateBattle({
      battleId: 'b_1',
      challengerId: 'usr_1',
      opponentId: 'usr_2',
      challengerIp: '192.168.1.10',
      opponentIp: '10.0.0.5',
      reactionTimesMs: [1200, 1850, 950, 2400],
      recentMatchHistory: [],
    });

    expect(verdict.isSuspicious).toBe(false);
    expect(verdict.action).toBe('PASS');
  });

  it('flags automated bots answering in < 250ms', () => {
    const verdict = service.evaluateBattle({
      battleId: 'b_2',
      challengerId: 'usr_1',
      opponentId: 'usr_2',
      challengerIp: '192.168.1.10',
      opponentIp: '10.0.0.5',
      reactionTimesMs: [120, 115, 118, 122],
      recentMatchHistory: [],
    });

    expect(verdict.isSuspicious).toBe(true);
    expect(verdict.quarantined).toBe(true);
  });

  it('detects IP collisions between players as Sybil self-play', () => {
    const verdict = service.evaluateBattle({
      battleId: 'b_3',
      challengerId: 'usr_1',
      opponentId: 'usr_2',
      challengerIp: '203.0.113.195',
      opponentIp: '203.0.113.195',
      reactionTimesMs: [1200, 1500, 1800],
      recentMatchHistory: [],
    });

    expect(verdict.isSuspicious).toBe(true);
    expect(verdict.action).toBe('SHADOW_BAN');
  });

  it('detects IPv6-mapped IPv4 collisions and prevents NaN reaction time evasion (Issue #8098)', () => {
    const ipBypass = service.evaluateBattle({
      battleId: 'b_4',
      challengerId: 'usr_1',
      opponentId: 'usr_2',
      challengerIp: '203.0.113.195',
      opponentIp: '::FFFF:203.0.113.195 ',
      reactionTimesMs: [1200, 1500, 1800],
      recentMatchHistory: [],
    });

    expect(ipBypass.isSuspicious).toBe(true);
    expect(ipBypass.action).toBe('SHADOW_BAN');

    const nanBot = service.evaluateBattle({
      battleId: 'b_5',
      challengerId: 'usr_1',
      opponentId: 'usr_2',
      challengerIp: '198.51.100.1',
      opponentIp: '198.51.100.2',
      reactionTimesMs: [110, 115, 112, NaN],
      recentMatchHistory: [],
    });

    expect(nanBot.isSuspicious).toBe(true);
    expect(nanBot.quarantined).toBe(true);
    expect(nanBot.reasons.some((r) => r.includes('Tampered reaction time'))).toBe(true);
    expect(nanBot.reasons.some((r) => r.includes('Inhuman average reaction time'))).toBe(true);
  });
});
