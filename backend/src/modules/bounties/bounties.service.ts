import { randomUUID } from 'node:crypto';
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export type BountyStatus = 'OPEN' | 'CLAIMED' | 'RELEASED' | 'REFUNDED';

export interface BountyItem {
  id: string;
  repoId: string;
  repoName: string;
  issueNumber: number;
  issueTitle: string;
  issueUrl: string;
  xpReward: number;
  sponsorUsername: string;
  status: BountyStatus;
  tags: string[];
  escrowTxHash?: string;
  claimedBy?: string;
  claimantUsername?: string;
  claimPrUrl?: string;
  createdAt: Date;
}

export interface CreateBountyPayload {
  repoId?: string;
  repoName: string;
  issueNumber: number;
  issueTitle: string;
  issueUrl?: string;
  xpReward: number;
  sponsorUsername: string;
  tags?: string[];
  escrowTxHash?: string;
}

const GITHUB_REPO_PATTERN = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;
const GITHUB_HTTPS_URL_PATTERN = /^https:\/\/(www\.)?github\.com\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+(\/(issues|pull)\/\d+)?([/?#].*)?$/i;

@Injectable()
export class BountiesService {
  constructor(private readonly prisma: PrismaService) {}

  private static bounties: BountyItem[] = [];

  static resetForTests(): void {
    BountiesService.bounties = [];
  }

  private resolveSafeIssueUrl(repoName: string, issueNumber: number, issueUrl?: string): string {
    const trimmed = issueUrl?.trim();
    if (trimmed) {
      if (!GITHUB_HTTPS_URL_PATTERN.test(trimmed)) {
        throw new BadRequestException('Issue URL must be a valid https://github.com/ repository URL.');
      }
      return trimmed;
    }
    return `https://github.com/${repoName}/issues/${issueNumber}`;
  }

  async listBounties(status?: string): Promise<BountyItem[]> {
    const normalizedStatus = status?.toUpperCase();
    const list =
      normalizedStatus && normalizedStatus !== 'ALL'
        ? BountiesService.bounties.filter((b) => b.status === normalizedStatus)
        : BountiesService.bounties;

    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async getOpenBounties(): Promise<BountyItem[]> {
    return this.listBounties('OPEN');
  }

  async createBounty(payload: CreateBountyPayload): Promise<BountyItem> {
    const repoName = payload.repoName?.trim();
    const issueTitle = payload.issueTitle?.trim();
    const sponsorUsername = payload.sponsorUsername?.trim();
    const issueNumber = Number(payload.issueNumber);
    const xpReward = Number(payload.xpReward);

    if (!repoName || !GITHUB_REPO_PATTERN.test(repoName)) {
      throw new BadRequestException('Repository name must be formatted as owner/repo.');
    }
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      throw new BadRequestException('Issue number must be a positive integer.');
    }
    if (!issueTitle) {
      throw new BadRequestException('Issue title is required.');
    }
    if (!Number.isFinite(xpReward) || xpReward <= 0) {
      throw new BadRequestException('Bounty XP reward must be greater than zero.');
    }
    if (!sponsorUsername) {
      throw new BadRequestException('Sponsor username is required.');
    }

    const issueUrl = this.resolveSafeIssueUrl(repoName, issueNumber, payload.issueUrl);
    const tags = Array.isArray(payload.tags)
      ? payload.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];

    const newBounty: BountyItem = {
      id: `bty_${Date.now()}_${randomUUID()}`,
      repoId: payload.repoId?.trim() || `repo_${repoName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`,
      repoName,
      issueNumber,
      issueTitle,
      issueUrl,
      xpReward,
      sponsorUsername,
      status: 'OPEN',
      tags,
      escrowTxHash: payload.escrowTxHash?.trim() || undefined,
      createdAt: new Date(),
    };

    BountiesService.bounties.unshift(newBounty);
    return newBounty;
  }

  async claimBountyById(
    bountyId: string,
    claimerUsername: string,
    prUrl?: string,
    escrowTxHash?: string,
  ): Promise<BountyItem> {
    const cleanClaimer = claimerUsername?.trim();
    if (!cleanClaimer) {
      throw new BadRequestException('Claimant username is required.');
    }
    if (prUrl && !GITHUB_HTTPS_URL_PATTERN.test(prUrl.trim())) {
      throw new BadRequestException('Pull request URL must be a valid https://github.com/ link.');
    }

    const bounty = BountiesService.bounties.find((b) => b.id === bountyId);
    if (!bounty) {
      throw new NotFoundException(`Bounty ${bountyId} was not found.`);
    }
    if (bounty.status !== 'OPEN') {
      throw new ConflictException(`Bounty ${bountyId} is already ${bounty.status}.`);
    }

    bounty.status = 'CLAIMED';
    bounty.claimedBy = cleanClaimer;
    bounty.claimantUsername = cleanClaimer;
    if (prUrl?.trim()) {
      bounty.claimPrUrl = prUrl.trim();
    }
    if (escrowTxHash?.trim()) {
      bounty.escrowTxHash = escrowTxHash.trim();
    }

    return bounty;
  }

  /**
   * Automatically triggered by GitHub pull_request.merged webhook event
   */
  async claimBounty(
    issueNumber: number,
    claimerUsername: string,
    prUrl?: string,
    escrowTxHash?: string,
  ): Promise<BountyItem> {
    const bounty = BountiesService.bounties.find(
      (b) => b.issueNumber === issueNumber && b.status === 'OPEN',
    );
    if (!bounty) {
      throw new NotFoundException(`No open bounty found for issue #${issueNumber}`);
    }

    return this.claimBountyById(bounty.id, claimerUsername, prUrl, escrowTxHash);
  }
}
