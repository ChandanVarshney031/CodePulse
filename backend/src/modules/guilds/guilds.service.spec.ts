import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { GuildsService } from './guilds.service';

describe('GuildsService', () => {
  it('creates a guild transactionally and adds owner membership', async () => {
    const tx = {
      developerRating: {
        update: jest.fn().mockResolvedValue({ userId: 'u1', xp: 50, level: 6 }),
      },
      xpTransaction: { create: jest.fn().mockResolvedValue({ id: 'tx-1' }) },
      guild: {
        create: jest.fn().mockResolvedValue({
          id: 'g-1',
          slug: 'alpha',
          isPrivate: false,
          maxMembers: 50,
        }),
      },
      guildMember: {
        create: jest
          .fn()
          .mockResolvedValue({ guildId: 'g-1', userId: 'u1', role: 'OWNER' }),
      },
    };
    const prisma = {
      developerRating: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ userId: 'u1', level: 6, xp: 300 }),
      },
      guild: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    const service = new GuildsService(prisma as unknown as PrismaService);
    const created = await service.createGuild('u1', {
      name: 'Alpha Guild',
      slug: 'ALPHA',
      tag: 'alp',
    });

    expect(created.id).toBe('g-1');
    expect(tx.guildMember.create).toHaveBeenCalledWith({
      data: {
        guildId: 'g-1',
        userId: 'u1',
        role: 'OWNER',
        xpContributed: 250,
      },
    });
  });

  it('rejects duplicate membership in joinGuild', async () => {
    const prisma = {
      guild: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'g-1',
          maxMembers: 50,
          isPrivate: false,
          members: [{ guildId: 'g-1', userId: 'u1', role: 'MEMBER' }],
        }),
      },
    };
    const service = new GuildsService(prisma as unknown as PrismaService);

    await expect(service.joinGuild('g-1', 'u1')).rejects.toThrow(
      BadRequestException,
    );
  });
});
