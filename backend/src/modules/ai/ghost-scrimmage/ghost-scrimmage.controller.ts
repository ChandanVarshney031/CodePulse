import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  AiGhostQueueBackfillService,
  StartScrimmageRequestDto,
} from './ai-ghost-queue-backfill.service';
import { AiGhostAstTrajectoryService } from './ai-ghost-ast-trajectory.service';
import { EloBracketTier, ELO_BRACKET_CONFIGS, GHOST_PERSONA_NAMES } from './ai-ghost-persona.types';
import { PlayerMatchMetrics } from './ai-ghost-debrief.service';

@ApiTags('ai-ghost-scrimmage')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai/ghost-scrimmage')
export class GhostScrimmageController {
  constructor(
    private readonly backfillService: AiGhostQueueBackfillService,
    private readonly trajectoryService: AiGhostAstTrajectoryService,
  ) {}

  @Post('start')
  @ApiOperation({ summary: 'Instant zero-wait scrimmage match against an ELO-calibrated AI ghost' })
  startScrimmage(@Body() dto: StartScrimmageRequestDto) {
    return this.backfillService.createInstantScrimmage(dto);
  }

  @Get('brackets')
  @ApiOperation({ summary: 'List all calibrated ELO brackets (1200, 1600, 2100) and human traits' })
  getBrackets() {
    return {
      brackets: Object.values(ELO_BRACKET_CONFIGS),
      samplePersonas: GHOST_PERSONA_NAMES,
    };
  }

  @Get('preview-trajectory/:bracket')
  @ApiOperation({ summary: 'Preview multi-phase AST trajectory and keystroke frames for a bracket' })
  previewTrajectory(@Param('bracket') bracket: EloBracketTier) {
    const validBracket: EloBracketTier = bracket === '1200' || bracket === '1600' || bracket === '2100' ? bracket : '1600';
    const trajectory = this.trajectoryService.generateTrajectory(validBracket);
    const sampleFrames = this.trajectoryService.generateKeystrokeFrames(
      validBracket,
      trajectory.finalCode,
      40,
    );
    return {
      trajectory,
      sampleFrames,
    };
  }

  @Post('finish/:sessionId')
  @ApiOperation({ summary: 'Conclude scrimmage session and generate post-match performance debrief' })
  finishMatch(
    @Param('sessionId') sessionId: string,
    @Body() playerMetrics: PlayerMatchMetrics,
  ) {
    return this.backfillService.finishScrimmage(sessionId, playerMetrics);
  }

  @Get('debrief/:sessionId')
  @ApiOperation({ summary: 'Retrieve post-match performance debrief report' })
  getDebrief(@Param('sessionId') sessionId: string) {
    return this.backfillService.getDebrief(sessionId);
  }
}
