import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ShadowCodingService } from './shadow-coding.service';
import {
  CreateShadowSessionDto,
  HandoverDriverSeatDto,
  MatchPairingDto,
  UpdateMentorshipProfileDto,
  ViewportSyncDto,
} from './dto/mentorship.dto';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    userId?: string;
    sub?: string;
  };
}

@ApiTags('mentorship')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('mentorship')
export class MentorshipController {
  constructor(private readonly shadowService: ShadowCodingService) {}

  private resolveActingUserId(
    req: AuthenticatedRequest | undefined,
    requestedUserId?: string,
  ): string {
    const authUserId = req?.user?.id ?? req?.user?.userId ?? req?.user?.sub;
    if (authUserId && requestedUserId && requestedUserId !== authUserId) {
      throw new ForbiddenException('Cannot act on behalf of another user');
    }
    return authUserId || requestedUserId || '';
  }

  @Get('profiles/:userId')
  @ApiOperation({ summary: 'Get mentorship profile skills, target goals, and verified hours' })
  async getProfile(@Param('userId') userId: string) {
    return this.shadowService.getProfile(userId);
  }

  @Patch('profiles/:userId')
  @ApiOperation({ summary: 'Update mentorship profile attributes' })
  async updateProfile(
    @Param('userId') userId: string,
    @Body() dto: UpdateMentorshipProfileDto,
    @Request() req?: AuthenticatedRequest,
  ) {
    const actingUserId = this.resolveActingUserId(req, userId);
    return this.shadowService.updateProfile(actingUserId, dto);
  }

  @Get('pairings')
  @ApiOperation({ summary: 'Find compatible mentors based on skills, timezone, and ranking' })
  async findMentors(@Query() query: MatchPairingDto) {
    return this.shadowService.findCompatibleMentors(query);
  }

  @Post('sessions')
  @ApiOperation({ summary: 'Create and start a real-time shadow coding session' })
  async createSession(
    @Query('apprenticeId') apprenticeId: string,
    @Body() dto: CreateShadowSessionDto,
    @Request() req?: AuthenticatedRequest,
  ) {
    const actingUserId = this.resolveActingUserId(req, apprenticeId);
    return this.shadowService.createSession(actingUserId, dto);
  }

  @Get('sessions/:sessionId')
  @ApiOperation({ summary: 'Get shadow session details and live viewport state' })
  async getSession(@Param('sessionId') sessionId: string) {
    return this.shadowService.getSession(sessionId);
  }

  @Patch('sessions/:sessionId/driver-seat')
  @ApiOperation({ summary: 'One-click handover of the driver seat between Mentor and Apprentice' })
  async handoverDriverSeat(
    @Param('sessionId') sessionId: string,
    @Query('userId') userId: string,
    @Body() dto: HandoverDriverSeatDto,
    @Request() req?: AuthenticatedRequest,
  ) {
    const actingUserId = this.resolveActingUserId(req, userId);
    return this.shadowService.handoverDriverSeat(sessionId, actingUserId, dto);
  }

  @Post('sessions/:sessionId/sync-viewport')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Synchronize live viewport, cursor line/col, active file, and notes (< 20ms lag)' })
  async syncViewport(
    @Param('sessionId') sessionId: string,
    @Query('senderId') senderId: string,
    @Body() dto: ViewportSyncDto,
    @Request() req?: AuthenticatedRequest,
  ) {
    const actingUserId = this.resolveActingUserId(req, senderId);
    return this.shadowService.syncViewport(sessionId, actingUserId, dto);
  }

  @Post('sessions/:sessionId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete session and log verified mentorship hours towards Certified Mentor badge' })
  async completeSession(
    @Param('sessionId') sessionId: string,
    @Query('userId') userId: string,
    @Query('durationMinutes') durationMinutes?: number,
    @Request() req?: AuthenticatedRequest,
  ) {
    const actingUserId = this.resolveActingUserId(req, userId);
    return this.shadowService.completeSession(
      sessionId,
      actingUserId,
      durationMinutes ? Number(durationMinutes) : 60,
    );
  }
}
