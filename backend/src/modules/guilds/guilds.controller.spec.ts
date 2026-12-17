import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  PostClanChatDto,
  RecordConquestDto,
  UpsertRosterMemberDto,
} from './dto/guilds.dto';
import { GuildBattlesService } from './guild-battles.service';
import { GuildsController } from './guilds.controller';
import { GuildsService } from './guilds.service';
import { TerritoryConquestService } from './territory-conquest.service';

describe('GuildsController', () => {
  let controller: GuildsController;
  let guildsServiceMock: {
    createGuild: jest.Mock;
    getGuildBySlug: jest.Mock;
    joinGuild: jest.Mock;
    updateMemberRole: jest.Mock;
    kickMember: jest.Mock;
    assertMembership: jest.Mock;
  };
  let territoryConquestMock: {
    getSeasonNumber: jest.Mock;
    getAllTerritoryNodes: jest.Mock;
    recordConquestContribution: jest.Mock;
    executeWeeklySeasonReset: jest.Mock;
    getGuildRoster: jest.Mock;
    upsertRosterMember: jest.Mock;
    getClanChat: jest.Mock;
    postClanChatMessage: jest.Mock;
  };

  beforeEach(async () => {
    guildsServiceMock = {
      createGuild: jest.fn(),
      getGuildBySlug: jest.fn(),
      joinGuild: jest.fn(),
      updateMemberRole: jest.fn(),
      kickMember: jest.fn(),
      assertMembership: jest
        .fn()
        .mockResolvedValue({ guildId: 'g-1', userId: 'u-1', role: 'OWNER' }),
    };

    territoryConquestMock = {
      getSeasonNumber: jest.fn().mockReturnValue(1),
      getAllTerritoryNodes: jest.fn().mockReturnValue([]),
      recordConquestContribution: jest
        .fn()
        .mockReturnValue({ nodeKey: 'ts-citadel' }),
      executeWeeklySeasonReset: jest
        .fn()
        .mockResolvedValue({ seasonNumber: 2 }),
      getGuildRoster: jest.fn().mockReturnValue([]),
      upsertRosterMember: jest.fn().mockReturnValue([]),
      getClanChat: jest.fn().mockReturnValue([]),
      postClanChatMessage: jest.fn((params: unknown) => params),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GuildsController],
      providers: [
        { provide: GuildsService, useValue: guildsServiceMock },
        { provide: TerritoryConquestService, useValue: territoryConquestMock },
        {
          provide: GuildBattlesService,
          useValue: {
            getGuildLeaderboard: jest.fn(),
            getFeaturedMatchup: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<GuildsController>(GuildsController);
  });

  it('attaches JwtAuthGuard to all mutation routes and RolesGuard to season reset', () => {
    const guardedMethods = [
      'createGuild',
      'joinGuild',
      'updateMemberRole',
      'kickMember',
      'recordConquest',
      'upsertRoster',
      'postChat',
    ] as const;

    for (const method of guardedMethods) {
      const descriptor = Object.getOwnPropertyDescriptor(
        GuildsController.prototype,
        method,
      );
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        descriptor?.value as object,
      ) as unknown[];
      expect(guards).toContain(JwtAuthGuard);
    }

    const resetDescriptor = Object.getOwnPropertyDescriptor(
      GuildsController.prototype,
      'resetSeason',
    );
    const resetGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      resetDescriptor?.value as object,
    ) as unknown[];
    expect(resetGuards).toEqual([JwtAuthGuard, RolesGuard]);
  });

  it('rejects missing authenticated user instead of falling back to mock-user-id', async () => {
    await expect(
      controller.recordConquest(
        {},
        {
          nodeKey: 'ts-citadel',
          guildId: 'g-1',
          guildName: 'Alpha',
          source: 'MERGED_PR',
        },
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('enforces guild membership on conquest and chat and derives senderId from req.user', async () => {
    await controller.recordConquest(
      { user: { id: 'u-1' } },
      {
        nodeKey: 'ts-citadel',
        guildId: 'g-1',
        guildName: 'Alpha',
        source: 'MERGED_PR',
      },
    );
    expect(guildsServiceMock.assertMembership).toHaveBeenCalledWith(
      'g-1',
      'u-1',
    );

    const chatEntry = await controller.postChat(
      'g-1',
      { user: { id: 'u-1', username: 'alice' } },
      { message: 'Hello guild' },
    );
    expect(chatEntry).toEqual({
      guildId: 'g-1',
      senderId: 'u-1',
      senderName: 'alice',
      message: 'Hello guild',
    });
  });

  it('enforces OWNER/ADMIN role check on upsertRoster', async () => {
    guildsServiceMock.assertMembership.mockRejectedValueOnce(
      new ForbiddenException('Insufficient guild permissions'),
    );
    await expect(
      controller.upsertRoster(
        'g-1',
        { user: { id: 'u-2' } },
        {
          userId: 'u-3',
          username: 'bob',
          role: 'MEMBER',
          contributedPoints: 10,
        },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(guildsServiceMock.assertMembership).toHaveBeenCalledWith(
      'g-1',
      'u-2',
      ['OWNER', 'ADMIN'],
    );
  });

  it('validates DTOs strictly with ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    await expect(
      pipe.transform(
        { nodeKey: 'ts-citadel', guildId: 'g-1', source: 'INVALID' },
        { type: 'body', metatype: RecordConquestDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { userId: 'u-1', username: 'a', role: 'GOD', contributedPoints: -5 },
        { type: 'body', metatype: UpsertRosterMemberDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { message: '', extraField: 'hack' },
        { type: 'body', metatype: PostClanChatDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
