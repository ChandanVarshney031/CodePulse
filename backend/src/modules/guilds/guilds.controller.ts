import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Optional,
  Req,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import { GuildsService } from './guilds.service';
import { GuildBattlesService } from './guild-battles.service';
import { TerritoryConquestService } from './territory-conquest.service';
import {
  CreateGuildDto,
  JoinGuildDto,
  PostClanChatDto,
  RecordConquestDto,
  UpdateMemberRoleDto,
  UpsertRosterMemberDto,
} from './dto/guilds.dto';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    sub?: string;
    username?: string;
    role?: string;
  };
}

@ApiTags('guilds')
@Controller('guilds')
export class GuildsController {
  constructor(
    private readonly guildsService: GuildsService,
    @Optional() private readonly territoryConquest?: TerritoryConquestService,
    @Optional() private readonly guildBattles?: GuildBattlesService,
  ) {}

  private extractUserId(req: AuthenticatedRequest): string {
    const userId = req?.user?.id || req?.user?.sub;
    if (!userId) {
      throw new UnauthorizedException('Authenticated user is required');
    }
    return userId;
  }

  @Get('leaderboard')
  @ApiOperation({
    summary: 'Get persisted developer guild leaderboard rankings',
  })
  async getLeaderboard(@Query('limit') limit?: string) {
    if (!this.guildBattles) return [];
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    return this.guildBattles.getGuildLeaderboard(
      Number.isFinite(parsedLimit) ? parsedLimit : 20,
    );
  }

  @Get('matchups/featured')
  @ApiOperation({
    summary: 'Get live featured GvG matchup from top persisted guilds',
  })
  async getFeaturedMatchup() {
    if (!this.guildBattles) return null;
    return this.guildBattles.getFeaturedMatchup();
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new developer guild' })
  async createGuild(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateGuildDto,
  ) {
    const userId = this.extractUserId(req);
    return this.guildsService.createGuild(userId, dto);
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Get guild profile and members roster by slug' })
  async getGuildBySlug(@Param('slug') slug: string) {
    return this.guildsService.getGuildBySlug(slug);
  }

  @Post(':id/join')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Join a public guild or use invite code' })
  async joinGuild(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: JoinGuildDto,
  ) {
    const userId = this.extractUserId(req);
    return this.guildsService.joinGuild(id, userId, body?.inviteCode);
  }

  @Patch(':id/members/:userId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Promote or demote guild member' })
  async updateMemberRole(
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    const actorId = this.extractUserId(req);
    return this.guildsService.updateMemberRole(id, actorId, targetUserId, dto);
  }

  @Delete(':id/members/:userId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Kick or remove a member from guild' })
  async kickMember(
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = this.extractUserId(req);
    return this.guildsService.kickMember(id, actorId, targetUserId);
  }

  @Get('territories/map')
  @ApiOperation({
    summary: 'Get 16 regional tech territory nodes for conquest map',
  })
  getTerritoryMap() {
    const svc = this.territoryConquest ?? new TerritoryConquestService();
    return { season: svc.getSeasonNumber(), nodes: svc.getAllTerritoryNodes() };
  }

  @Post('territories/conquest')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Record conquest points from battle victory or merged PR',
  })
  async recordConquest(
    @Req() req: AuthenticatedRequest,
    @Body() dto: RecordConquestDto,
  ) {
    const userId = this.extractUserId(req);
    await this.guildsService.assertMembership(dto.guildId, userId);
    const svc = this.territoryConquest ?? new TerritoryConquestService();
    return svc.recordConquestContribution(dto);
  }

  @Post('seasons/reset')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Execute weekly season reset and distribute guild trophies & treasury',
  })
  async resetSeason() {
    const svc = this.territoryConquest ?? new TerritoryConquestService();
    return svc.executeWeeklySeasonReset();
  }

  @Get(':guildId/roster')
  @ApiOperation({ summary: 'Get guild roster members' })
  getRoster(@Param('guildId') guildId: string) {
    const svc = this.territoryConquest ?? new TerritoryConquestService();
    return svc.getGuildRoster(guildId);
  }

  @Post(':guildId/roster')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add or update a guild roster member' })
  async upsertRoster(
    @Param('guildId') guildId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpsertRosterMemberDto,
  ) {
    const actorId = this.extractUserId(req);
    await this.guildsService.assertMembership(guildId, actorId, [
      'OWNER',
      'ADMIN',
    ]);
    const svc = this.territoryConquest ?? new TerritoryConquestService();
    return svc.upsertRosterMember(guildId, dto);
  }

  @Get(':guildId/chat')
  @ApiOperation({ summary: 'Get guild clan chat messages' })
  getChat(@Param('guildId') guildId: string) {
    const svc = this.territoryConquest ?? new TerritoryConquestService();
    return svc.getClanChat(guildId);
  }

  @Post(':guildId/chat')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Post a message to guild clan chat' })
  async postChat(
    @Param('guildId') guildId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: PostClanChatDto,
  ) {
    const senderId = this.extractUserId(req);
    await this.guildsService.assertMembership(guildId, senderId);
    const svc = this.territoryConquest ?? new TerritoryConquestService();
    return svc.postClanChatMessage({
      guildId,
      senderId,
      senderName: dto.senderName || req.user?.username || 'Member',
      message: dto.message,
    });
  }
}
