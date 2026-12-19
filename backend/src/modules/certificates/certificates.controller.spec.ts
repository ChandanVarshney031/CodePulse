import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';

describe('CertificatesController & CertificatesService', () => {
  let controller: CertificatesController;
  let prismaMock: { user: { findUnique: jest.Mock } };

  beforeEach(async () => {
    prismaMock = {
      user: {
        findUnique: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CertificatesController],
      providers: [
        CertificatesService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    controller = module.get(CertificatesController);
  });

  it('returns earned milestone certificates for qualifying users', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'u1',
      name: 'Dipak Kand',
      username: 'dipak',
      joinedAt: new Date('2026-05-15T00:00:00.000Z'),
      stats: {
        totalCommits: 600,
        totalPRs: 20,
        totalStars: 30,
      },
    });

    const certs = await controller.getMyCertificates({
      user: { userId: 'u1' },
    });

    expect(certs).toHaveLength(2);
    expect(certs[0].recipientUsername).toBe('dipak');
    expect(certs[0].sha256Fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it('returns empty list when user has not reached milestone thresholds', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'u2',
      name: 'Newcomer',
      username: 'newbie',
      joinedAt: new Date('2026-12-01T00:00:00.000Z'),
      stats: {
        totalCommits: 5,
        totalPRs: 0,
        totalStars: 0,
      },
    });

    const certs = await controller.getMyCertificates({
      user: { userId: 'u2' },
    });

    expect(certs).toEqual([]);
  });
});
