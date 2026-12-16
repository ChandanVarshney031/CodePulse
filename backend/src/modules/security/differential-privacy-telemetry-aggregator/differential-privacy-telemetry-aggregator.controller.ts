/**
 * @file differential-privacy-telemetry-aggregator.controller.ts
 * @description REST API gateway and management endpoints for [SEC-DIFF-PRIVACY-106]: Differential Privacy Telemetry Aggregator Injecting Calibrated Laplace Noise on Analytics.
 * Exposes full CRUD, batch processing, telemetry metrics, and observability probes.
 */

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ValidationPipe,
  UsePipes,
  UseGuards,
  Header,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles, RolesGuard, UserRole } from '../../../common/guards/roles.guard';
import { DifferentialPrivacyTelemetryAggregatorService } from './differential-privacy-telemetry-aggregator.service';
import {
  DifferentialPrivacyTelemetryAggregatorConfig,
  DifferentialPrivacyTelemetryAggregatorRecord,
  DifferentialPrivacyTelemetryAggregatorMetricSnapshot,
  DifferentialPrivacyTelemetryAggregatorFilterQuery,
  DifferentialPrivacyTelemetryAggregatorHealthCheckResult,
  DifferentialPrivacyTelemetryAggregatorAuditEvent,
  DifferentialPrivacyTelemetryAggregatorBatchProcessResult,
  DifferentialPrivacyTelemetryAggregatorState,
  DifferentialPrivacyTelemetryAggregatorSeverity,
} from './differential-privacy-telemetry-aggregator.types';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@Controller('security/differential-privacy-telemetry-aggregator')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class DifferentialPrivacyTelemetryAggregatorController {
  constructor(private readonly service: DifferentialPrivacyTelemetryAggregatorService) {}

  @Get('health')
  @HttpCode(HttpStatus.OK)
  public getHealth(): DifferentialPrivacyTelemetryAggregatorHealthCheckResult {
    return this.service.getHealth();
  }

  @Get('metrics')
  @HttpCode(HttpStatus.OK)
  public getMetrics(): DifferentialPrivacyTelemetryAggregatorMetricSnapshot {
    return this.service.getMetricsSnapshot();
  }

  @Get('metrics/prometheus')
  @HttpCode(HttpStatus.OK)
  @Header('Content-Type', 'text/plain')
  public getPrometheusMetrics(): string {
    return this.service.exportPrometheusMetrics();
  }

  @Get('config')
  @HttpCode(HttpStatus.OK)
  public getConfig(): DifferentialPrivacyTelemetryAggregatorConfig {
    return this.service.getConfig();
  }

  @Put('config')
  @HttpCode(HttpStatus.OK)
  public updateConfig(
    @Body() body: Partial<DifferentialPrivacyTelemetryAggregatorConfig>,
    @Query('actor') actor = 'admin'
  ): DifferentialPrivacyTelemetryAggregatorConfig {
    return this.service.updateConfig(body, actor);
  }

  @Post('records')
  @HttpCode(HttpStatus.CREATED)
  public async submitRecord(
    @Body() payload: Record<string, unknown>,
    @Query('actor') actor = 'client',
    @Query('tags') tags?: string
  ): Promise<DifferentialPrivacyTelemetryAggregatorRecord> {
    const tagArray = tags ? tags.split(',') : [];
    return this.service.processRecord(payload, actor, tagArray);
  }

  @Post('records/batch')
  @HttpCode(HttpStatus.OK)
  public async submitBatch(
    @Body() body: { items: Array<Record<string, unknown>> },
    @Query('actor') actor = 'client'
  ): Promise<DifferentialPrivacyTelemetryAggregatorBatchProcessResult> {
    return this.service.processBatch(body.items, actor);
  }

  @Get('records/:id')
  @HttpCode(HttpStatus.OK)
  public getRecord(@Param('id') id: string): DifferentialPrivacyTelemetryAggregatorRecord {
    return this.service.getRecordById(id);
  }

  @Get('records')
  @HttpCode(HttpStatus.OK)
  public queryRecords(
    @Query('status') status?: DifferentialPrivacyTelemetryAggregatorState,
    @Query('severity') severity?: DifferentialPrivacyTelemetryAggregatorSeverity,
    @Query('tag') tag?: string,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
    @Query('startDate') startDate?: number,
    @Query('endDate') endDate?: number,
    @Query('sortBy') sortBy?: 'timestamp' | 'sequenceNumber' | 'executionDurationMs' | 'memoryDeltaBytes',
    @Query('sortOrder') sortOrder?: 'ASC' | 'DESC'
  ): { total: number; items: DifferentialPrivacyTelemetryAggregatorRecord[] } {
    return this.service.queryRecords({
      status,
      severity,
      tag,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
      startDate: startDate ? Number(startDate) : undefined,
      endDate: endDate ? Number(endDate) : undefined,
      sortBy,
      sortOrder,
    });
  }

  @Get('audit')
  @HttpCode(HttpStatus.OK)
  public getAuditTrail(@Query('limit') limit = 100): DifferentialPrivacyTelemetryAggregatorAuditEvent[] {
    return this.service.getAuditTrail(Number(limit));
  }

  @Delete('purge')
  @HttpCode(HttpStatus.OK)
  public purge(
    @Query('olderThanMs') olderThanMs = 86400000,
    @Query('actor') actor = 'admin'
  ): { purged: number } {
    const purged = this.service.purge(Number(olderThanMs), actor);
    return { purged };
  }

  @Post('reset')
  @HttpCode(HttpStatus.OK)
  public reset(@Query('actor') actor = 'admin'): { message: string } {
    this.service.reset();
    return { message: 'Reset completed successfully by ' + actor };
  }

  
}
