import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CompareService } from './compare.service';

describe('CompareService', () => {
  it('computes Jaccard language similarity and head-to-head battle tallies', async () => {
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'u1',
            username: 'alice',
            stats: { commits: 10 },
            rating: { overall: 1500 },
            languages: [{ name: 'TypeScript' }, { name: 'Rust' }],
          })
          .mockResolvedValueOnce({
            id: 'u2',
            username: 'bob',
            stats: { commits: 8 },
            rating: { overall: 1400 },
            languages: [{ name: 'TypeScript' }, { name: 'Go' }],
          }),
      },
      battle: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'b1', winnerId: 'u1' },
          { id: 'b2', winnerId: 'u2' },
          { id: 'b3', winnerId: null },
        ]),
      },
    };

    const service = new CompareService(prisma as unknown as PrismaService);
    const result = await service.compareDevelopers('alice', 'bob');

    expect(result.comparison.winner).toBe('alice');
    expect(result.comparison.jaccardSimilarity).toBe(33);
    expect(result.comparison.sharedLanguages).toEqual(['TypeScript']);
    expect(result.comparison.headToHead).toEqual({
      totalMatches: 3,
      dev1Wins: 1,
      dev2Wins: 1,
      draws: 1,
    });
  });

  it('throws NotFoundException when either developer does not exist', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
      battle: { findMany: jest.fn() },
    };
    const service = new CompareService(prisma as unknown as PrismaService);

    await expect(service.compareDevelopers('missing', 'bob')).rejects.toThrow(
      NotFoundException,
    );
  });
});
