import { randomInt, randomUUID } from 'node:crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  EloBracketTier,
  ELO_BRACKET_CONFIGS,
  GhostPersonaProfile,
  GHOST_PERSONA_NAMES,
  ScrimmageSession,
  GhostKeystrokeFrame,
} from './ai-ghost-persona.types';
import { AiGhostAstTrajectoryService } from './ai-ghost-ast-trajectory.service';
import {
  AiGhostDebriefService,
  PlayerMatchMetrics,
  GhostMatchMetrics,
  ScrimmageDebriefReport,
} from './ai-ghost-debrief.service';

export interface StartScrimmageRequestDto {
  userId: string;
  userElo?: number;
  targetBracket?: EloBracketTier;
  challengeId?: string;
  challengeTitle?: string;
}

export interface StartScrimmageResponseDto {
  sessionId: string;
  battleId: string;
  ghostPersona: GhostPersonaProfile;
  challengeId: string;
  challengeTitle: string;
  estimatedWaitMs: number;
  status: 'ACTIVE';
}

@Injectable()
export class AiGhostQueueBackfillService {
  private readonly logger = new Logger(AiGhostQueueBackfillService.name);

  // Active scrimmage sessions
  private readonly activeSessions = new Map<string, ScrimmageSession>();
  // Cached completed debrief reports
  private readonly debriefReports = new Map<string, ScrimmageDebriefReport>();

  // Queue wait thresholds (ms)
  public static readonly QUEUE_BACKFILL_THRESHOLD_MS = 8000; // 8 seconds SLA before auto-backfill

  constructor(
    private readonly trajectoryService: AiGhostAstTrajectoryService,
    private readonly debriefService: AiGhostDebriefService,
  ) {}

  /**
   * Resolves appropriate ELO bracket from a player's numeric rating.
   */
  public resolveBracket(userElo = 1500): EloBracketTier {
    if (userElo < 1400) return '1200';
    if (userElo < 1900) return '1600';
    return '2100';
  }

  /**
   * Synthesizes a realistic human ghost persona matching the player's rating.
   */
  public generateGhostPersona(userElo = 1500, forcedBracket?: EloBracketTier): GhostPersonaProfile {
    const bracket = forcedBracket || this.resolveBracket(userElo);
    const namesList = GHOST_PERSONA_NAMES[bracket];
    const picked = namesList[randomInt(0, namesList.length)];

    // Small jitter around nominal ELO (+/- 18 points) to feel human
    const jitter = randomInt(0, 36) - 18;
    const ghostElo = Math.max(100, ELO_BRACKET_CONFIGS[bracket].nominalElo + jitter);

    // Realistic human win-rate (50.5% - 55.5%)
    const winRatePct = Math.round((50.5 + randomInt(0, 51) / 10) * 10) / 10;
    const recentForm: ('W' | 'L')[] = ['W', 'W', randomInt(0, 2) === 1 ? 'W' : 'L', 'L', 'W'];

    return {
      id: `ghost_${bracket}_${Date.now()}_${randomUUID()}`,
      handle: picked.handle,
      displayName: picked.name,
      avatarUrl: picked.avatar,
      elo: ghostElo,
      bracket,
      countryCode: picked.country,
      winRatePct,
      recentForm,
      specialtyTag: bracket === '2100' ? 'Algorithm Grandmaster' : bracket === '1600' ? 'Ranked Contender' : 'Climbing Apprentice',
      isAiGhost: true,
    };
  }

  /**
   * Evaluates whether a queue ticket qualifies for AI ghost backfill.
   */
  public shouldBackfillQueue(joinedAt: number, now = Date.now()): boolean {
    return now - joinedAt >= AiGhostQueueBackfillService.QUEUE_BACKFILL_THRESHOLD_MS;
  }

  /**
   * Creates an instant zero-wait scrimmage match backfilling an empty or timed-out queue.
   */
  public createInstantScrimmage(dto: StartScrimmageRequestDto): StartScrimmageResponseDto {
    const userElo = dto.userElo || 1500;
    const bracket = dto.targetBracket || this.resolveBracket(userElo);
    const ghostPersona = this.generateGhostPersona(userElo, bracket);

    const sessionId = `scrimmage_${Date.now()}_${randomUUID()}`;
    const battleId = `arena_${Date.now()}_${dto.userId.substring(0, 8)}_${ghostPersona.id.substring(0, 8)}`;
    const challengeId = dto.challengeId || 'chal-two-sum-linear';
    const challengeTitle = dto.challengeTitle || 'Two Sum - Fast Complement Array';

    const session: ScrimmageSession = {
      sessionId,
      battleId,
      userId: dto.userId,
      userElo,
      ghostPersona,
      traits: ELO_BRACKET_CONFIGS[bracket],
      challengeId,
      challengeTitle,
      startedAt: Date.now(),
      status: 'ACTIVE',
      totalGhostFrames: 0,
    };

    this.activeSessions.set(sessionId, session);

    this.logger.log(
      `Zero-wait scrimmage backfilled for user ${dto.userId} (${userElo} ELO) vs Ghost ${ghostPersona.displayName} (${ghostPersona.elo} ELO, ${bracket} bracket)`,
    );

    return {
      sessionId,
      battleId,
      ghostPersona,
      challengeId,
      challengeTitle,
      estimatedWaitMs: 0, // Instant zero-wait match
      status: 'ACTIVE',
    };
  }

  /**
   * Streams realistic ghost keystrokes into the battle room with human typing delays.
   */
  public async streamGhostToArena(
    sessionId: string,
    onKeystroke: (frame: GhostKeystrokeFrame) => void | Promise<void>,
    options?: { maxFrames?: number; speedMultiplier?: number },
  ): Promise<{ totalFrames: number; totalDurationMs: number }> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new NotFoundException(`Scrimmage session '${sessionId}' not found`);
    }

    const trajectory = this.trajectoryService.generateTrajectory(session.ghostPersona.bracket);
    const frames = this.trajectoryService.generateKeystrokeFrames(
      session.ghostPersona.bracket,
      trajectory.finalCode,
      options?.maxFrames || 120,
    );

    const speedMultiplier = options?.speedMultiplier || 1.0;
    let totalDurationMs = 0;

    for (const frame of frames) {
      if (session.status !== 'ACTIVE') break;

      const adjustedDelay = Math.max(10, Math.round(frame.delayMs / speedMultiplier));
      totalDurationMs += adjustedDelay;

      // Yield frame
      await onKeystroke(frame);
      session.totalGhostFrames++;
    }

    return {
      totalFrames: frames.length,
      totalDurationMs,
    };
  }

  /**
   * Concludes a scrimmage session and generates an in-depth performance debrief report.
   */
  public finishScrimmage(
    sessionId: string,
    playerMetrics: PlayerMatchMetrics,
  ): ScrimmageDebriefReport {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new NotFoundException(`Scrimmage session '${sessionId}' not found`);
    }

    session.status = 'COMPLETED';
    session.endedAt = Date.now();

    const traits = session.traits;
    const ghostAvgWpm = Math.round((traits.typingSpeedWpmRange[0] + traits.typingSpeedWpmRange[1]) / 2);

    const ghostMetrics: GhostMatchMetrics = {
      ghostId: session.ghostPersona.id,
      bracket: session.ghostPersona.bracket,
      nominalElo: session.ghostPersona.elo,
      timeToFirstKeystrokeMs: traits.initialPlanningPauseSec * 1000,
      averageWpm: ghostAvgWpm,
      totalKeystrokes: session.totalGhostFrames || 85,
      backspaceCount: Math.round((session.totalGhostFrames || 85) * traits.syntaxTypoProbability),
      testRunsCount: traits.testRunCadenceCount,
      solvedInSeconds: Math.round(traits.initialPlanningPauseSec + 60),
      testsPassed: 5,
      totalTests: 5,
      algorithmicComplexity: traits.algorithmicComplexityGoal,
    };

    const debrief = this.debriefService.generateDebrief(
      sessionId,
      session.battleId,
      playerMetrics,
      ghostMetrics,
      session.ghostPersona,
    );

    this.debriefReports.set(sessionId, debrief);
    return debrief;
  }

  public getDebrief(sessionId: string): ScrimmageDebriefReport {
    const report = this.debriefReports.get(sessionId);
    if (!report) {
      throw new NotFoundException(`Debrief report for session '${sessionId}' not found`);
    }
    return report;
  }

  public getSession(sessionId: string): ScrimmageSession {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new NotFoundException(`Scrimmage session '${sessionId}' not found`);
    }
    return session;
  }
}
