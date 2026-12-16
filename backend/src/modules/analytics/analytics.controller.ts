import { Body, Controller, Get, Optional, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ProfilerService,
  type CommitBenchmarkInput,
  type PerformanceProfileReport,
} from './profiler.service';
import {
  ScyllaDbTelemetryService,
  type KeystrokeTelemetryEvent,
  type ScyllaEngineStats,
  type TelemetryBenchmarkResult,
} from './scylladb-telemetry.service';

@UseGuards(JwtAuthGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(
    @Optional() private readonly profilerService: ProfilerService = new ProfilerService(),
    @Optional() private readonly scyllaTelemetry?: ScyllaDbTelemetryService,
  ) {}

  @Post('repositories/:id/performance-profile')
  createPerformanceProfile(
    @Param('id') id: string,
    @Body() body: Omit<CommitBenchmarkInput, 'repositoryId'>,
  ): PerformanceProfileReport {
    return this.profilerService.runCommitProfile({
      ...body,
      repositoryId: id,
    });
  }

  @Get('repositories/:id/performance-profile')
  getPerformanceProfile(
    @Param('id') id: string,
    @Query('commitSha') commitSha?: string,
  ): PerformanceProfileReport {
    return this.profilerService.getLatestPerformanceProfile(id, commitSha);
  }

  @Get('telemetry/stats')
  getTelemetryStats(): ScyllaEngineStats | null {
    return this.scyllaTelemetry?.getStats() ?? null;
  }

  @Post('telemetry/keystrokes/batch')
  async ingestTelemetryBatch(
    @Body() events: KeystrokeTelemetryEvent[],
  ): Promise<{ ack: boolean; ingestedCount: number }> {
    const safeEvents = Array.isArray(events) ? events : [];
    if (!this.scyllaTelemetry) {
      return { ack: false, ingestedCount: 0 };
    }

    for (const event of safeEvents) {
      this.scyllaTelemetry.recordTelemetryEvent(event);
    }
    const ingestedCount = await this.scyllaTelemetry.flushUnloggedBatch();
    return { ack: true, ingestedCount };
  }

  @Get('telemetry/keystrokes/:battleId')
  async getBattleTelemetry(
    @Param('battleId') battleId: string,
  ): Promise<KeystrokeTelemetryEvent[]> {
    if (!this.scyllaTelemetry) {
      return [];
    }
    return this.scyllaTelemetry.getBattleTimeline(battleId);
  }

  @Get('telemetry/benchmark')
  async runTelemetryBenchmark(
    @Query('count') count?: string,
  ): Promise<TelemetryBenchmarkResult | null> {
    if (!this.scyllaTelemetry) {
      return null;
    }
    const parsedCount = count ? Math.max(1, parseInt(count, 10) || 5000) : 5000;
    return this.scyllaTelemetry.runWriteBenchmark(parsedCount);
  }
}
