import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

export interface CertificateMetadata {
  id: string;
  recipientName: string;
  recipientUsername: string;
  achievementTitle: string;
  category: 'NSOC_COMPLETION' | 'LEVEL_3_CHAMPION' | 'TOP_CONTRIBUTOR' | 'DEV_BATTLE_LEGEND';
  issuedAt: string;
  sha256Fingerprint: string;
  verificationUrl: string;
  issuer: string;
}

@Injectable()
export class CertificatesService {
  private readonly secretSalt = process.env.CERTIFICATE_SALT || 'codepulse-nsoc-cryptographic-salt-2026';

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  async getUserCertificates(userId: string): Promise<CertificateMetadata[]> {
    if (!this.prisma) return [];
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        username: true,
        joinedAt: true,
        stats: {
          select: {
            totalCommits: true,
            totalPRs: true,
            totalStars: true,
          },
        },
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const earned: CertificateMetadata[] = [];
    const displayName = user.name || user.username;
    const issuedAt = user.joinedAt.toISOString();
    const totalCommits = user.stats?.totalCommits ?? 0;
    const totalPRs = user.stats?.totalPRs ?? 0;
    const totalStars = user.stats?.totalStars ?? 0;

    if (totalCommits >= 100 || totalPRs >= 10) {
      earned.push(
        this.buildDeterministicCertificate({
          suffix: `NSOC-${user.username.toUpperCase().slice(0, 6)}`,
          recipientName: displayName,
          recipientUsername: user.username,
          achievementTitle: 'CodePulse Core Contributor Milestone',
          category: 'NSOC_COMPLETION',
          issuedAt,
        }),
      );
    }

    if (totalCommits >= 500 || totalStars >= 25) {
      earned.push(
        this.buildDeterministicCertificate({
          suffix: `CHAMP-${user.username.toUpperCase().slice(0, 6)}`,
          recipientName: displayName,
          recipientUsername: user.username,
          achievementTitle: 'Open Source Distinction Milestone',
          category: 'LEVEL_3_CHAMPION',
          issuedAt,
        }),
      );
    }

    return earned;
  }

  private buildDeterministicCertificate(params: {
    suffix: string;
    recipientName: string;
    recipientUsername: string;
    achievementTitle: string;
    category: CertificateMetadata['category'];
    issuedAt: string;
  }): CertificateMetadata {
    const digest = crypto
      .createHash('sha256')
      .update(`${params.recipientUsername}|${params.category}|${this.secretSalt}`)
      .digest('hex');
    const certId = `CP-CERT-${params.suffix}-${digest.slice(0, 5).toUpperCase()}`;
    const rawPayload = `${certId}|${params.recipientUsername}|${params.achievementTitle}|${params.issuedAt}|${this.secretSalt}`;
    const sha256Fingerprint = crypto.createHash('sha256').update(rawPayload).digest('hex');

    return {
      id: certId,
      recipientName: params.recipientName,
      recipientUsername: params.recipientUsername,
      achievementTitle: params.achievementTitle,
      category: params.category,
      issuedAt: params.issuedAt,
      sha256Fingerprint,
      verificationUrl: `https://codepulse.dev/verify/${certId}`,
      issuer: 'Nexus Spring of Code (NSoC) & CodePulse Foundation',
    };
  }

  /**
   * Generates a tamper-proof cryptographic certificate record and SHA256 digest
   */
  async generateCertificate(params: {
    recipientName: string;
    recipientUsername: string;
    achievementTitle: string;
    category: CertificateMetadata['category'];
  }): Promise<CertificateMetadata> {
    const certId = `CP-CERT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const issuedAt = new Date().toISOString();

    const rawPayload = `${certId}|${params.recipientUsername}|${params.achievementTitle}|${issuedAt}|${this.secretSalt}`;
    const sha256Fingerprint = crypto.createHash('sha256').update(rawPayload).digest('hex');

    return {
      id: certId,
      recipientName: params.recipientName,
      recipientUsername: params.recipientUsername,
      achievementTitle: params.achievementTitle,
      category: params.category,
      issuedAt,
      sha256Fingerprint,
      verificationUrl: `https://codepulse.dev/verify/${certId}`,
      issuer: 'Nexus Spring of Code (NSoC) & CodePulse Foundation',
    };
  }

  /**
   * Verifies certificate authenticity against hash fingerprint
   */
  async verifyCertificate(certId: string, claimedFingerprint: string, issuedAt: string, username: string, title: string): Promise<boolean> {
    const expectedPayload = `${certId}|${username}|${title}|${issuedAt}|${this.secretSalt}`;
    const expectedHash = crypto.createHash('sha256').update(expectedPayload).digest('hex');
    return expectedHash === claimedFingerprint;
  }
}
