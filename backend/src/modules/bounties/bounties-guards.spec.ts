jest.mock('./bounties.service', () => ({
  BountiesService: class BountiesService {},
}));

import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { BountiesController } from './bounties.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('BountiesController Guards & Ownership (#7982)', () => {
  it('keeps public bounty listing open and guards POST create/claim mutations with JwtAuthGuard', () => {
    const listDescriptor = Object.getOwnPropertyDescriptor(
      BountiesController.prototype,
      'listBounties',
    );
    expect(
      Reflect.getMetadata(GUARDS_METADATA, listDescriptor?.value as object),
    ).toBeUndefined();

    for (const writeMethod of [
      'createBounty',
      'claimBountyById',
      'claimBountyByIssue',
    ] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        BountiesController.prototype,
        writeMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toEqual([JwtAuthGuard]);
    }
  });

  it('rejects spoofed sponsor or claimer usernames differing from verified JWT user', () => {
    const controller = new BountiesController({} as never);
    expect(() =>
      controller.createBounty(
        {
          repoName: 'org/repo',
          issueNumber: 1,
          issueTitle: 'Fix',
          xpReward: 100,
          sponsorUsername: 'victim',
        },
        { user: { id: 'u1', username: 'attacker' } },
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      controller.claimBountyById(
        'bty-1',
        { claimantUsername: 'victim' },
        { user: { id: 'u1', username: 'attacker' } },
      ),
    ).toThrow(ForbiddenException);
  });
});
