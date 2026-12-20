import { Controller, Get, Post, Query, Req, UseGuards, Param, Optional } from '@nestjs/common';
import { LeaderboardsService } from './leaderboards.service';
import { TrendingLeaderboardService } from './trending-leaderboard.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PowChallengeGuard } from '../../common/guards/pow-challenge.guard';
import { ApiTags, ApiOperation, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { MaterializedViewRefreshService } from './materialized-view-refresh.service';

@ApiTags('Leaderboards')
@Controller('leaderboards')
export class LeaderboardsController {
  constructor(
    private readonly leaderboardsService: LeaderboardsService,
    private readonly mvRefreshService: MaterializedViewRefreshService,
    @Optional() private readonly trendingLeaderboardService?: TrendingLeaderboardService,
  ) { }

  @Get('global')
  @ApiOperation({ summary: 'Get global leaderboard' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getGlobalLeaderboard(
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    return this.leaderboardsService.getGlobalLeaderboard(cursor, parsedLimit);
  }

  @Get('india')
  @ApiOperation({ summary: 'Get India leaderboard' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getIndiaLeaderboard(
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    return this.leaderboardsService.getIndiaLeaderboard(cursor, parsedLimit);
  }

  @Get('friends')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get friends leaderboard' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getFriendsLeaderboard(
    @Req() req: any,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    return this.leaderboardsService.getFriendsLeaderboard(req.user.id, cursor, parsedLimit);
  }

  @Get('trending')
  @ApiOperation({ summary: 'Get weekly trending developers by XP gain and rank climb' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getTrendingLeaderboard(
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    if (!this.trendingLeaderboardService) {
      return { data: [], nextCursor: null };
    }
    return this.trendingLeaderboardService.getTrendingLeaderboard(cursor, parsedLimit);
  }

  @Get('user/:username')
  @UseGuards(PowChallengeGuard)
  @ApiOperation({ summary: 'Search and get specific user profile stats' })
  async getUserProfile(@Param('username') username: string) {
    return this.leaderboardsService.searchProfile(username);
  }
}
