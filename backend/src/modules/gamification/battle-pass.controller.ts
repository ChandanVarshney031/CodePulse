import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Post,
  Query,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  BattlePassService,
  type BattlePassSnapshot,
  type BattlePassTrack,
  type BattlePassXpSource,
} from './battle-pass.service';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    userId?: string;
    sub?: string;
  };
}

const VALID_SOURCES: ReadonlySet<BattlePassXpSource> = new Set([
  'DAILY_CHALLENGE',
  'BATTLE_VICTORY',
  'CODE_REVIEW',
  'NSOC_PR_MERGE',
]);

@ApiTags('gamification')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('battle-pass')
export class BattlePassController {
  constructor(private readonly battlePassService: BattlePassService) {}

  private resolveVerifiedUserId(
    req: AuthenticatedRequest | undefined,
    requestedUserId?: string,
  ): string {
    const authUserId = req?.user?.id ?? req?.user?.userId ?? req?.user?.sub;
    if (!authUserId) {
      throw new UnauthorizedException('Authenticated user claim is required');
    }
    const trimmed = requestedUserId?.trim();
    if (trimmed && trimmed !== authUserId) {
      throw new ForbiddenException('Cannot modify another user battle pass');
    }
    return authUserId;
  }

  @Get()
  getProgress(
    @Request() req: AuthenticatedRequest,
    @Query('userId') userId?: string,
    @Query('season') season?: string,
  ): Promise<BattlePassSnapshot> {
    const verifiedUserId = this.resolveVerifiedUserId(req, userId);
    const seasonNumber = season ? Math.max(1, parseInt(season, 10) || 1) : 1;
    return this.battlePassService.loadOrCreateProgress(
      verifiedUserId,
      seasonNumber,
    );
  }

  @Post('xp')
  recordXpEvent(
    @Request() req: AuthenticatedRequest,
    @Body()
    body: {
      userId?: string;
      source: BattlePassXpSource;
      count?: number;
      seasonNumber?: number;
      customXp?: number;
    },
  ) {
    if (!body?.source || !VALID_SOURCES.has(body.source)) {
      throw new BadRequestException('Invalid Battle Pass XP source');
    }
    const verifiedUserId = this.resolveVerifiedUserId(req, body.userId);
    return this.battlePassService.recordXpEvent({
      userId: verifiedUserId,
      source: body.source,
      count: body.count,
      seasonNumber: body.seasonNumber,
      customXp: body.customXp,
    });
  }

  @Post('claim')
  claimReward(
    @Request() req: AuthenticatedRequest,
    @Body()
    body: {
      userId?: string;
      tier: number;
      track: BattlePassTrack;
      seasonNumber?: number;
    },
  ) {
    if (body?.track !== 'FREE' && body?.track !== 'ELITE') {
      throw new BadRequestException('track must be FREE or ELITE');
    }
    const verifiedUserId = this.resolveVerifiedUserId(req, body.userId);
    return this.battlePassService.claimTierReward({
      userId: verifiedUserId,
      tier: Number(body.tier),
      track: body.track,
      seasonNumber: body.seasonNumber,
    });
  }

  @Patch('elite')
  toggleElite(
    @Request() req: AuthenticatedRequest,
    @Body()
    body: {
      userId?: string;
      isEliteUnlocked: boolean;
      seasonNumber?: number;
    },
  ): Promise<BattlePassSnapshot> {
    const verifiedUserId = this.resolveVerifiedUserId(req, body?.userId);
    return this.battlePassService.setEliteUnlocked(
      verifiedUserId,
      Boolean(body?.isEliteUnlocked),
      body?.seasonNumber ?? 1,
    );
  }
}
