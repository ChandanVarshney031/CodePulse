import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsController } from './analytics.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ScyllaDbTelemetryService,
  type IScyllaDriverAdapter,
} from './scylladb-telemetry.service';

describe('AnalyticsController Telemetry REST Endpoints', () => {
  let service: ScyllaDbTelemetryService;
  let controller: AnalyticsController;

  const mockAdapter: IScyllaDriverAdapter = {
    connect: jest.fn().mockResolvedValue(undefined),
    execute: jest.fn().mockResolvedValue({ rows: [] }),
    batch: jest.fn().mockResolvedValue(undefined),
    shutdown: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    service = new ScyllaDbTelemetryService(
      {
        keyspace: 'codepulse_test_telemetry',
        table: 'keystroke_events_test',
        defaultTtlSeconds: 7776000,
        batchFlushIntervalMs: 50,
        maxBatchSize: 100,
        writeConsistency: 'LOCAL_QUORUM',
        twcsWindowDays: 1,
      },
      mockAdapter,
    );

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [{ provide: ScyllaDbTelemetryService, useValue: service }],
    }).compile();

    controller = module.get<AnalyticsController>(AnalyticsController);
    await service.onModuleInit();
  });

  afterEach(async () => {
    await service.onModuleDestroy();
  });

  it('GET telemetry/stats returns ScyllaDB engine stats', () => {
    const stats = controller.getTelemetryStats();
    expect(stats).toBeDefined();
    expect(stats?.keyspace).toBe('codepulse_test_telemetry');
    expect(stats?.compactionStrategy).toContain('TWCS');
  });

  it('POST telemetry/keystrokes/batch ingests batch and flushes to storage', async () => {
    const res = await controller.ingestTelemetryBatch([
      {
        battleId: 'ctrl-battle',
        playerId: 'p1',
        timestamp: new Date(),
        charDelta: 'z',
      },
    ]);
    expect(res.ack).toBe(true);
    expect(res.ingestedCount).toBe(1);
  });

  it('GET telemetry/keystrokes/:battleId retrieves persisted battle timeline', async () => {
    service.recordTelemetryEvent({
      battleId: 'ctrl-battle-get',
      playerId: 'p1',
      timestamp: new Date(),
      charDelta: 'retrieved-char',
    });
    await service.flushUnloggedBatch();

    const events = await controller.getBattleTelemetry('ctrl-battle-get');
    expect(events).toHaveLength(1);
    expect(events[0].charDelta).toBe('retrieved-char');
  });

  it('mounts under analytics without duplicate api/v1 prefix and enforces JwtAuthGuard', () => {
    const path: unknown = Reflect.getMetadata(PATH_METADATA, AnalyticsController);
    expect(path).toBe('analytics');
    const guards: unknown = Reflect.getMetadata(GUARDS_METADATA, AnalyticsController);
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard]));
  });

  it('GET telemetry/benchmark executes throughput benchmark', async () => {
    const bench = await controller.runTelemetryBenchmark('1000');
    expect(bench?.sub5msAckMet).toBe(true);
    expect(bench?.throughputEventsPerSecond).toBeGreaterThan(0);
  });
});
