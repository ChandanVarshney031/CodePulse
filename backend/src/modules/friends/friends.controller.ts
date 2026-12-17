import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FriendsService } from './friends.service';
import type { GraphRecommendationResult } from '../graph/developer-graph.service';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    userId?: string;
    sub?: string;
  };
}

@ApiTags('friends')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller(['friends', 'api/v1/friends'])
export class FriendsController {
  constructor(private readonly friendsService: FriendsService) {}

  private resolveVerifiedUserId(
    req: AuthenticatedRequest | undefined,
    requestedUserId?: string,
  ): string {
    const authUserId = req?.user?.id ?? req?.user?.userId ?? req?.user?.sub;
    if (!authUserId) {
      throw new UnauthorizedException('Authenticated user claim is required');
    }
    if (requestedUserId && requestedUserId !== authUserId) {
      throw new ForbiddenException('Cannot act on behalf of another user');
    }
    return authUserId;
  }

  @Get('recommendations/graph')
  @ApiOperation({
    summary:
      'Get 2nd and 3rd degree peer suggestions based on developer social and skill graph',
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'userId', required: false, type: String })
  async getGraphRecommendations(
    @Request() req: AuthenticatedRequest,
    @Query('userId') userId?: string,
    @Query('limit') limit?: number,
  ): Promise<GraphRecommendationResult[]> {
    const currentUserId = this.resolveVerifiedUserId(req, userId);
    return this.friendsService.getGraphRecommendations(
      currentUserId,
      limit ? Number(limit) : 10,
    );
  }

  @Get('feed')
  @ApiOperation({ summary: 'Get social activity feed of followed developers' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  async getActivityFeed(
    @Request() req: AuthenticatedRequest,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
  ) {
    const currentUserId = this.resolveVerifiedUserId(req);
    return this.friendsService.getActivityFeed(
      currentUserId,
      limit ? Number(limit) : 20,
      offset ? Number(offset) : 0,
    );
  }

  @Post('follow/:id')
  @ApiOperation({ summary: 'Follow a user' })
  async followUser(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    const currentUserId = this.resolveVerifiedUserId(req);
    return this.friendsService.followUser(currentUserId, id);
  }

  @Delete('follow/:id')
  @ApiOperation({ summary: 'Unfollow a user' })
  async unfollowUser(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    const currentUserId = this.resolveVerifiedUserId(req);
    return this.friendsService.unfollowUser(currentUserId, id);
  }

  @Get(':id/followers')
  @ApiOperation({ summary: 'Get followers of a user' })
  async getFollowers(@Param('id') id: string) {
    return this.friendsService.getFollowers(id);
  }

  @Get(':id/following')
  @ApiOperation({ summary: 'Get users followed by a user' })
  async getFollowing(@Param('id') id: string) {
    return this.friendsService.getFollowing(id);
  }
}
