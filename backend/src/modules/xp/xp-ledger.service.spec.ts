import { PrismaService } from '../../prisma/prisma.service';
import { XpLedgerService } from './xp-ledger.service';

describe('XpLedgerService (#7960)', () => {
  let service: XpLedgerService;

  beforeEach(() => {
    const mockPrisma = {
      user: {
        update: jest.fn().mockResolvedValue({}),
      },
    } as unknown as PrismaService;
    service = new XpLedgerService(mockPrisma);
    (
      XpLedgerService as unknown as { userChains: Map<string, unknown[]> }
    ).userChains.clear();
  });

  it('validates intact chains and detects tampered chain hashes in constant time', async () => {
    const first = await service.recordTransaction(
      'user-xp-1',
      100,
      'CHALLENGE',
      'Solved challenge',
    );
    await service.recordTransaction('user-xp-1', 50, 'BATTLE', 'Won duel');

    expect(service.verifyChainIntegrity('user-xp-1')).toEqual({ valid: true });

    const originalFirstHash = first.currentHash;
    first.currentHash =
      (originalFirstHash[0] === '0' ? '1' : '0') + originalFirstHash.slice(1);

    const broken = service.verifyChainIntegrity('user-xp-1');
    expect(broken.valid).toBe(false);
    expect(broken.errorIndex).toBe(0);
  });
});
