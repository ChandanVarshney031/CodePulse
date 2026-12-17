import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  BadRequestException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  GameDayRunnerService,
  GameDayScenario,
} from './gameday-runner.service';
import type { GameDayReport } from './gameday-runner.service';
import { MultiCloudDrService } from './multi-cloud-dr.service';
import type {
  MultiCloudDrReport,
  CloudProvider,
} from './multi-cloud-dr.service';
import { GeoDnsService } from './geo-dns.service';
import type {
  GeoDnsStatusReport,
  RouteOptimizationDecision,
} from './geo-dns.service';
import { ChaosRunnerService } from './chaos-runner.service';
import type {
  ChaosExperimentResult,
  ResilienceScorecard,
} from './chaos-runner.service';
import { RunChaosExperimentDto } from './dto/chaos-experiment.dto';

export class DivertTrafficDto {
  fromRegion!: string;
  toRegion!: string;
  reason?: string;
}

export class SimulateProbeDto {
  hubId!: string;
  latencyMs!: number;
  consecutiveFailures?: number;
}

export class StartGameDayDrillDto {
  @ApiPropertyOptional({
    enum: GameDayScenario,
    description: 'Disaster recovery drill scenario to execute',
    default: GameDayScenario.PRIMARY_DB_CRASH,
  })
  @IsOptional()
  @IsEnum(GameDayScenario)
  scenario?: GameDayScenario;

  @ApiPropertyOptional({
    description:
      'Dry-run mode (runs verification checks without active fault delays)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @ApiPropertyOptional({
    description:
      'Force drill execution if in production or restricted environment',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  force?: boolean;

  @ApiPropertyOptional({
    description: 'Initiator identity or service name',
    default: 'ADMIN_TRIGGER',
  })
  @IsOptional()
  @IsString()
  triggeredBy?: string;

  @ApiPropertyOptional({
    description:
      'Override simulated RTO in seconds for testing and SLA validation',
  })
  @IsOptional()
  @IsNumber()
  mockRtoSeconds?: number;

  @ApiPropertyOptional({
    description:
      'Override simulated RPO in seconds for testing and SLA validation',
  })
  @IsOptional()
  @IsNumber()
  mockRpoSeconds?: number;
}

@ApiTags('admin', 'health', 'gameday', 'geo-dns')
@Controller('health')
export class HealthController {
  constructor(
    @Optional() private readonly gamedayService?: GameDayRunnerService,
    @Optional() private readonly multiCloudDrService?: MultiCloudDrService,
    @Optional() private readonly geoDnsService?: GeoDnsService,
    @Optional() private readonly chaosRunner?: ChaosRunnerService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Readiness & infrastructure health check' })
  getHealth(): {
    status: 'ok' | 'degraded';
    timestamp: string;
    checks: Record<string, string>;
  } {
    const timestamp = new Date().toISOString();
    const checks: Record<string, string> = {};
    let isDegraded = false;
    let isCritical = false;

    if (this.multiCloudDrService) {
      const drReport = this.multiCloudDrService.generateReport() as unknown as Record<
        string,
        any
      >;
      const dbStatus = drReport?.databaseReplication?.status;
      const primaryHealthy = drReport?.primaryProbe?.isHealthy;
      const secondaryHealthy = drReport?.secondaryProbe?.isHealthy;
      const overallHealth = drReport?.overallHealth;

      if (
        dbStatus === 'DISCONNECTED' ||
        overallHealth === 'CRITICAL' ||
        (primaryHealthy === false && secondaryHealthy === false)
      ) {
        isCritical = true;
        checks.dr = 'unhealthy';
      } else if (
        dbStatus === 'DEGRADED' ||
        overallHealth === 'DEGRADED' ||
        primaryHealthy === false ||
        secondaryHealthy === false
      ) {
        isDegraded = true;
        checks.dr = 'degraded';
      } else {
        checks.dr = 'ok';
      }
    }

    if (this.geoDnsService) {
      const geoStatus = this.geoDnsService.getGeoDnsStatus() as unknown as Record<
        string,
        any
      >;
      const hubs: Array<{ healthy?: boolean; status?: string }> =
        geoStatus?.hubs || geoStatus?.regions || [];
      const unhealthyHubs = Array.isArray(hubs)
        ? hubs.filter((h) => h?.healthy === false || h?.status === 'DOWN')
        : [];

      if (Array.isArray(hubs) && hubs.length > 0 && unhealthyHubs.length === hubs.length) {
        isCritical = true;
        checks.geoDns = 'unhealthy';
      } else if (unhealthyHubs.length > 0) {
        isDegraded = true;
        checks.geoDns = 'degraded';
      } else {
        checks.geoDns = 'ok';
      }
    }

    if (isCritical) {
      throw new ServiceUnavailableException({
        status: 'unhealthy',
        timestamp,
        checks,
      });
    }

    return {
      status: isDegraded ? 'degraded' : 'ok',
      timestamp,
      checks,
    };
  }

  // --- Geo-DNS BGP Routing Endpoints ---

  @Get('geo-dns')
  @ApiOperation({ summary: 'Get current Geo-DNS latency and routing status' })
  getGeoDnsStatus(): GeoDnsStatusReport {
    if (!this.geoDnsService) {
      throw new BadRequestException('GeoDnsService is not available');
    }
    return this.geoDnsService.getGeoDnsStatus();
  }

  @Post('geo-dns/divert')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manually divert traffic between regions' })
  async divertTraffic(
    @Body() dto: DivertTrafficDto,
  ): Promise<RouteOptimizationDecision> {
    if (!this.geoDnsService) {
      throw new BadRequestException('GeoDnsService is not available');
    }
    if (!dto.fromRegion || !dto.toRegion) {
      throw new BadRequestException('fromRegion and toRegion are required');
    }
    return this.geoDnsService.divertTraffic(
      dto.fromRegion,
      dto.toRegion,
      dto.reason || 'Manual disaster recovery drill or operator override',
    );
  }

  @Post('geo-dns/simulate-probe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Simulate BGP latency probe update for testing' })
  simulateProbe(@Body() dto: SimulateProbeDto): {
    success: boolean;
    hubId: string;
  } {
    if (!this.geoDnsService) {
      throw new BadRequestException('GeoDnsService is not available');
    }
    if (!dto.hubId || typeof dto.latencyMs !== 'number') {
      throw new BadRequestException('hubId and numeric latencyMs are required');
    }
    this.geoDnsService.simulateProbeLatency(
      dto.hubId,
      dto.latencyMs,
      dto.consecutiveFailures ?? 0,
    );
    return { success: true, hubId: dto.hubId };
  }

  // --- Multi-Cloud Disaster Recovery Endpoints ---

  @Get('dr')
  @ApiOperation({
    summary:
      'Get active-active cross-cloud disaster recovery status and heartbeats',
  })
  getDrReport(): MultiCloudDrReport {
    if (!this.multiCloudDrService) {
      throw new BadRequestException('MultiCloudDrService is not available');
    }
    return this.multiCloudDrService.generateReport();
  }

  @Post('dr/failover')
  @ApiOperation({
    summary: 'Manually trigger cross-cloud DNS failover (Admin / Drill)',
  })
  async triggerFailover(
    @Body('targetCloud') targetCloud: CloudProvider,
  ): Promise<{
    success: boolean;
    targetCloud: CloudProvider;
    report: MultiCloudDrReport;
  }> {
    if (!this.multiCloudDrService) {
      throw new BadRequestException('MultiCloudDrService is not available');
    }
    const success =
      await this.multiCloudDrService.triggerDnsFailover(targetCloud);
    return {
      success,
      targetCloud,
      report: this.multiCloudDrService.generateReport(),
    };
  }

  // --- Game-Day Chaos Drill Endpoints ---

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Trigger an automated disaster recovery Game-Day drill',
    description:
      'Executes a chaos drill in staging/pre-production simulating PRIMARY_DB_CRASH, REDIS_CLUSTER_SPLIT, or NETWORK_BLACKHOLE, measuring actual RTO/RPO against SLAs and generating an audit report.',
  })
  @ApiResponse({
    status: 200,
    description: 'Drill executed and compliance report generated',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden in production environments without force override',
  })
  @ApiResponse({
    status: 400,
    description: 'A drill is already in progress or invalid scenario provided',
  })
  async startDrill(@Body() dto?: StartGameDayDrillDto) {
    if (!this.gamedayService) {
      throw new BadRequestException('GameDayRunnerService is not available');
    }
    return this.gamedayService.startDrill(dto ?? {});
  }

  @Get('status')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get current Game-Day drill status and last report summary',
  })
  async getStatus() {
    if (!this.gamedayService) {
      throw new BadRequestException('GameDayRunnerService is not available');
    }
    return this.gamedayService.getStatus();
  }

  @Get('start')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Status query alias for drill start endpoint',
  })
  async getStartStatus() {
    if (!this.gamedayService) {
      throw new BadRequestException('GameDayRunnerService is not available');
    }
    return this.gamedayService.getStatus();
  }

  @Get('reports')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List automated compliance Game-Day audit reports',
  })
  async getReports(): Promise<{ count: number; reports: GameDayReport[] }> {
    if (!this.gamedayService) {
      throw new BadRequestException('GameDayRunnerService is not available');
    }
    const reports = this.gamedayService.getReports();
    return {
      count: reports.length,
      reports,
    };
  }

  @Get('reports/:drillId')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get a specific Game-Day compliance audit report by drillId',
  })
  @ApiResponse({
    status: 200,
    description: 'Compliance report retrieved successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Report not found',
  })
  async getReportById(
    @Param('drillId') drillId: string,
  ): Promise<GameDayReport> {
    if (!this.gamedayService) {
      throw new BadRequestException('GameDayRunnerService is not available');
    }
    return this.gamedayService.getReportById(drillId);
  }

  @Post('abort')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Abort the currently active Game-Day drill',
  })
  async abortDrill() {
    if (!this.gamedayService) {
      throw new BadRequestException('GameDayRunnerService is not available');
    }
    return this.gamedayService.abortDrill();
  }

  // --- Chaos Engineering & Disaster Recovery Game-Day Drill Runner Endpoints ---

  @Post('chaos/experiment')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Schedule and execute a controlled Chaos Engineering experiment',
  })
  @ApiResponse({
    status: 201,
    description: 'Chaos experiment executed and resilience scorecard generated',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid blast radius configuration or experiment parameters',
  })
  async runChaosExperiment(
    @Body() dto: RunChaosExperimentDto,
  ): Promise<ChaosExperimentResult> {
    if (!this.chaosRunner) {
      throw new BadRequestException('ChaosRunnerService is not available');
    }
    return this.chaosRunner.executeExperiment(dto);
  }

  @Post('chaos/abort/:id')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Manually abort an active chaos experiment',
  })
  @ApiResponse({
    status: 200,
    description: 'Chaos experiment aborted successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Chaos experiment not active or service unavailable',
  })
  async abortChaosExperiment(
    @Param('id') id: string,
    @Body('reason') reason?: string,
  ): Promise<ChaosExperimentResult> {
    if (!this.chaosRunner) {
      throw new BadRequestException('ChaosRunnerService is not available');
    }
    return this.chaosRunner.abortExperiment(
      id,
      reason || 'Manual operator trigger',
    );
  }

  @Get('chaos/scorecard')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Generate Executive Resilience Scorecard from chaos experiments',
  })
  @ApiResponse({
    status: 200,
    description: 'Resilience scorecard generated',
  })
  getChaosScorecard(): ResilienceScorecard {
    if (!this.chaosRunner) {
      throw new BadRequestException('ChaosRunnerService is not available');
    }
    return this.chaosRunner.generateScorecard();
  }

  @Get('chaos/active')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get currently active chaos experiment if running',
  })
  getActiveChaosExperiment(): { active: boolean; experiment: ChaosExperimentResult | null } {
    if (!this.chaosRunner) {
      throw new BadRequestException('ChaosRunnerService is not available');
    }
    const experiment = this.chaosRunner.getActiveExperiment();
    return {
      active: !!experiment,
      experiment,
    };
  }
}
