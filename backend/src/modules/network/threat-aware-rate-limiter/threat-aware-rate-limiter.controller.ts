/**
 * @file threat-aware-rate-limiter.controller.ts
 * @description REST API gateway and management endpoints for [NET-THROTTLER-085]: Adaptive Distributed Token-Bucket Rate Limiter with ASN & Threat Reputation Scoring.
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
import { ThreatAwareRateLimiterService } from './threat-aware-rate-limiter.service';
import {
  ThreatAwareRateLimiterConfig,
  ThreatAwareRateLimiterRecord,
  ThreatAwareRateLimiterMetricSnapshot,
  ThreatAwareRateLimiterFilterQuery,
  ThreatAwareRateLimiterHealthCheckResult,
  ThreatAwareRateLimiterAuditEvent,
  ThreatAwareRateLimiterBatchProcessResult,
  ThreatAwareRateLimiterState,
  ThreatAwareRateLimiterSeverity,
} from './threat-aware-rate-limiter.types';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@Controller('network/threat-aware-rate-limiter')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class ThreatAwareRateLimiterController {
  constructor(private readonly service: ThreatAwareRateLimiterService) {}

  @Get('health')
  @HttpCode(HttpStatus.OK)
  public getHealth(): ThreatAwareRateLimiterHealthCheckResult {
    return this.service.getHealth();
  }

  @Get('metrics')
  @HttpCode(HttpStatus.OK)
  public getMetrics(): ThreatAwareRateLimiterMetricSnapshot {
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
  public getConfig(): ThreatAwareRateLimiterConfig {
    return this.service.getConfig();
  }

  @Put('config')
  @HttpCode(HttpStatus.OK)
  public updateConfig(
    @Body() body: Partial<ThreatAwareRateLimiterConfig>,
    @Query('actor') actor = 'admin'
  ): ThreatAwareRateLimiterConfig {
    return this.service.updateConfig(body, actor);
  }

  @Post('records')
  @HttpCode(HttpStatus.CREATED)
  public async submitRecord(
    @Body() payload: Record<string, unknown>,
    @Query('actor') actor = 'client',
    @Query('tags') tags?: string
  ): Promise<ThreatAwareRateLimiterRecord> {
    const tagArray = tags ? tags.split(',') : [];
    return this.service.processRecord(payload, actor, tagArray);
  }

  @Post('records/batch')
  @HttpCode(HttpStatus.OK)
  public async submitBatch(
    @Body() body: { items: Array<Record<string, unknown>> },
    @Query('actor') actor = 'client'
  ): Promise<ThreatAwareRateLimiterBatchProcessResult> {
    return this.service.processBatch(body.items, actor);
  }

  @Get('records/:id')
  @HttpCode(HttpStatus.OK)
  public getRecord(@Param('id') id: string): ThreatAwareRateLimiterRecord {
    return this.service.getRecordById(id);
  }

  @Get('records')
  @HttpCode(HttpStatus.OK)
  public queryRecords(
    @Query('status') status?: ThreatAwareRateLimiterState,
    @Query('severity') severity?: ThreatAwareRateLimiterSeverity,
    @Query('tag') tag?: string,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
    @Query('startDate') startDate?: number,
    @Query('endDate') endDate?: number,
    @Query('sortBy') sortBy?: 'timestamp' | 'sequenceNumber' | 'executionDurationMs' | 'memoryDeltaBytes',
    @Query('sortOrder') sortOrder?: 'ASC' | 'DESC'
  ): { total: number; items: ThreatAwareRateLimiterRecord[] } {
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
  public getAuditTrail(@Query('limit') limit = 100): ThreatAwareRateLimiterAuditEvent[] {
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
