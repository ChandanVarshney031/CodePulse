import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import {
  ClickhouseFinOpsLedgerService,
} from './clickhouse-finops-ledger.service';
import {
  PredictiveFinOpsCircuitBreakerService,
  OrgBudgetPolicy,
} from './predictive-finops-circuit-breaker.service';
import {
  OtelBaggageCorrelatorService,
  LlmTokenUsageEvent,
  RedisZsetMemoryEvent,
} from './otel-baggage-correlator.service';
import {
  EbpfCgroupAccountingService,
  CgroupProbeSample,
} from './ebpf-cgroup-accounting.service';

@ApiTags('finops')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@Controller('finops')
export class FinOpsController {
  constructor(
    private readonly clickhouseLedger: ClickhouseFinOpsLedgerService,
    private readonly circuitBreaker: PredictiveFinOpsCircuitBreakerService,
    private readonly correlator: OtelBaggageCorrelatorService,
    private readonly ebpfProbeService: EbpfCgroupAccountingService,
  ) {}

  @Get('tenants/:tenantId/meter')
  @ApiOperation({ summary: 'Real-time tenant cost meter with kernel eBPF and LLM token breakdowns' })
  getTenantMeter(@Param('tenantId') tenantId: string) {
    const summary = this.clickhouseLedger.getTenantCostSummary(tenantId);
    return {
      meter: summary,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('orgs/:orgId/forecast')
  @ApiOperation({ summary: 'Predictive burn-rate forecast and monthly budget utilization' })
  getOrgForecast(@Param('orgId') orgId: string) {
    const evaluation = this.circuitBreaker.evaluateCircuit(orgId);
    return {
      forecast: evaluation,
      timestamp: new Date().toISOString(),
    };
  }

  @Post('orgs/:orgId/budget')
  @ApiOperation({ summary: 'Update organizational unit monthly budget thresholds' })
  setOrgBudget(
    @Param('orgId') orgId: string,
    @Body() body: { monthlyBudgetUsd: number; advisoryPct?: number; downgradePct?: number; rateLimitPct?: number },
  ) {
    return this.circuitBreaker.setOrgBudget({
      orgId,
      monthlyBudgetUsd: body.monthlyBudgetUsd,
      advisoryThresholdPct: body.advisoryPct || 75,
      downgradeThresholdPct: body.downgradePct || 85,
      rateLimitThresholdPct: body.rateLimitPct || 95,
      loadShedThresholdPct: 100,
    });
  }

  @Get('circuit-breakers/:orgId')
  @ApiOperation({ summary: 'Inspect active FinOps circuit-breaker tier and progressive mitigations' })
  getCircuitStatus(@Param('orgId') orgId: string) {
    return this.circuitBreaker.evaluateCircuit(orgId);
  }

  @Post('admit')
  @ApiOperation({ summary: 'Evaluate whether an execution is admitted, model-downgraded, or load-shed' })
  evaluateAdmission(
    @Body() body: { orgId: string; priority?: 'CRITICAL' | 'NORMAL' | 'BATCH'; requestedModelSku?: string },
  ) {
    return this.circuitBreaker.shouldAdmitExecution(
      body.orgId,
      body.priority || 'NORMAL',
      body.requestedModelSku,
    );
  }

  @Post('cgroup/ingest')
  @ApiOperation({ summary: 'Ingest raw eBPF cgroup accounting probe sample' })
  ingestCgroupSample(@Body() sample: {
    cgroupId: string;
    cgroupPath: string;
    tenantId: string;
    orgId: string;
    executionId: string;
    cpuCoreNanoseconds: string;
    memoryPeakBytes: string;
    memoryCurrentBytes: string;
    diskReadBytes: string;
    diskWriteBytes: string;
    diskIops: number;
  }) {
    const rawSample: CgroupProbeSample = {
      cgroupId: sample.cgroupId,
      cgroupPath: sample.cgroupPath,
      tenantId: sample.tenantId,
      orgId: sample.orgId,
      executionId: sample.executionId,
      cpuCoreNanoseconds: BigInt(sample.cpuCoreNanoseconds || 0),
      memoryPeakBytes: BigInt(sample.memoryPeakBytes || 0),
      memoryCurrentBytes: BigInt(sample.memoryCurrentBytes || 0),
      diskReadBytes: BigInt(sample.diskReadBytes || 0),
      diskWriteBytes: BigInt(sample.diskWriteBytes || 0),
      diskIops: sample.diskIops || 0,
      timestampNs: process.hrtime.bigint(),
    };

    this.ebpfProbeService.ingestRawEbpfEvent(rawSample);
    return { accepted: true, cgroupId: sample.cgroupId };
  }

  @Post('llm/ingest')
  @ApiOperation({ summary: 'Ingest LLM token usage with distributed OpenTelemetry baggage correlation' })
  ingestLlmUsage(@Body() body: {
    tenantId: string;
    orgId: string;
    executionId: string;
    modelSku: string;
    promptTokens: number;
    completionTokens: number;
    otelTraceId?: string;
    otelBaggage?: string;
  }) {
    const costMicrocents = this.correlator.correlateLlmUsage({
      tenantId: body.tenantId,
      orgId: body.orgId,
      executionId: body.executionId,
      modelSku: body.modelSku,
      promptTokens: body.promptTokens,
      completionTokens: body.completionTokens,
      otelTraceId: body.otelTraceId,
      otelBaggage: body.otelBaggage,
    });

    return {
      costMicrocents: costMicrocents.toString(),
      costUsd: Number(costMicrocents) / 100_000_000,
    };
  }

  @Post('redis/ingest')
  @ApiOperation({ summary: 'Ingest Redis sorted set memory footprint attribution' })
  ingestRedisFootprint(@Body() body: {
    tenantId: string;
    orgId: string;
    zsetKey: string;
    allocatedBytes: string;
    memberCount: number;
    durationSeconds: number;
    otelTraceId?: string;
  }) {
    this.correlator.correlateRedisFootprint({
      tenantId: body.tenantId,
      orgId: body.orgId,
      zsetKey: body.zsetKey,
      allocatedBytes: BigInt(body.allocatedBytes || 0),
      memberCount: body.memberCount || 0,
      durationSeconds: body.durationSeconds || 1,
      otelTraceId: body.otelTraceId,
    });

    return { accepted: true, zsetKey: body.zsetKey };
  }

  @Get('stats')
  @ApiOperation({ summary: 'Global FinOps engine and eBPF probe statistics' })
  getGlobalStats() {
    return {
      ebpfProbeStats: this.ebpfProbeService.getStats(),
      ledgerStats: this.clickhouseLedger.getLedgerStats(),
      timestamp: new Date().toISOString(),
    };
  }
}
