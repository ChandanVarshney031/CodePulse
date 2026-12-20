import {
  ErasureStageAdapters,
  GdprCascadingErasurePipeline,
  InMemoryErasureCheckpointStore,
} from './gdpr-erasure-pipeline';

describe('GdprCascadingErasurePipeline', () => {
  const signingSecret = 'super-secret-gdpr-signing-key-2026';

  function createAdapters(
    overrides: Partial<ErasureStageAdapters> = {},
  ): jest.Mocked<ErasureStageAdapters> {
    return {
      revokeTokens: jest.fn(async () => ({ revokedCount: 4 })),
      deletePii: jest.fn(async () => ({ deletedCount: 12 })),
      anonymizeAuditLogs: jest.fn(async () => ({ anonymizedCount: 37 })),
      preserveAggregateAnalytics: jest.fn(async () => ({
        preservedBuckets: 9,
      })),
      ...overrides,
    } as jest.Mocked<ErasureStageAdapters>;
  }

  it('executes all cascading stages in order and generates a verifiable receipt', async () => {
    const callOrder: string[] = [];
    const adapters = createAdapters({
      revokeTokens: jest.fn(async () => {
        callOrder.push('revoke_tokens');
        return { revokedCount: 3 };
      }),
      deletePii: jest.fn(async () => {
        callOrder.push('delete_pii');
        return { deletedCount: 8 };
      }),
      anonymizeAuditLogs: jest.fn(async () => {
        callOrder.push('anonymize_audit_logs');
        return { anonymizedCount: 15 };
      }),
      preserveAggregateAnalytics: jest.fn(async () => {
        callOrder.push('preserve_aggregate_analytics');
        return { preservedBuckets: 5 };
      }),
    });

    const store = new InMemoryErasureCheckpointStore();
    let tick = 1000;
    const pipeline = new GdprCascadingErasurePipeline(adapters, store, {
      signingSecret,
      now: () => new Date(1_700_000_000_000 + tick++ * 1000),
    });

    const result = await pipeline.execute('user-123', 'req-123');

    expect(result.status).toBe('completed');
    expect(callOrder).toEqual([
      'revoke_tokens',
      'delete_pii',
      'anonymize_audit_logs',
      'preserve_aggregate_analytics',
    ]);
    expect(result.receipt).toBeDefined();
    expect(pipeline.verifyReceipt(result.receipt!)).toBe(true);
    expect(result.receipt!.accountIdHash).toBe(
      pipeline.hashAccountId('user-123'),
    );
    expect(result.receipt!.stages.map((s) => s.affectedRecords)).toEqual([
      3, 8, 15, 5,
    ]);
  });

  it('is idempotent when executed multiple times with the same idempotencyKey', async () => {
    const adapters = createAdapters();
    const store = new InMemoryErasureCheckpointStore();
    const pipeline = new GdprCascadingErasurePipeline(adapters, store, {
      signingSecret,
    });

    const first = await pipeline.execute('user-456', 'idem-456');
    const second = await pipeline.execute('user-456', 'idem-456');

    expect(second.jobId).toBe(first.jobId);
    expect(second.receipt?.receiptId).toBe(first.receipt?.receiptId);
    expect(adapters.revokeTokens).toHaveBeenCalledTimes(1);
    expect(adapters.deletePii).toHaveBeenCalledTimes(1);
    expect(adapters.anonymizeAuditLogs).toHaveBeenCalledTimes(1);
    expect(adapters.preserveAggregateAnalytics).toHaveBeenCalledTimes(1);
  });

  it('resumes from partial failure without re-running completed stages', async () => {
    let failAudit = true;
    const adapters = createAdapters({
      anonymizeAuditLogs: jest.fn(async () => {
        if (failAudit) {
          throw new Error('audit store timeout');
        }
        return { anonymizedCount: 22 };
      }),
    });

    const store = new InMemoryErasureCheckpointStore();
    const pipeline = new GdprCascadingErasurePipeline(adapters, store, {
      signingSecret,
    });

    const partial = await pipeline.execute('user-789', 'idem-789');
    expect(partial.status).toBe('failed_partial');
    expect(partial.stages.revoke_tokens.status).toBe('completed');
    expect(partial.stages.delete_pii.status).toBe('completed');
    expect(partial.stages.anonymize_audit_logs.status).toBe('failed');
    expect(partial.stages.anonymize_audit_logs.lastError).toBe(
      'audit store timeout',
    );
    expect(partial.stages.preserve_aggregate_analytics.status).toBe('pending');
    expect(partial.receipt).toBeUndefined();

    failAudit = false;
    const resumed = await pipeline.resume(partial.jobId);

    expect(resumed.status).toBe('completed');
    expect(resumed.receipt).toBeDefined();
    expect(pipeline.verifyReceipt(resumed.receipt!)).toBe(true);
    expect(adapters.revokeTokens).toHaveBeenCalledTimes(1);
    expect(adapters.deletePii).toHaveBeenCalledTimes(1);
    expect(adapters.anonymizeAuditLogs).toHaveBeenCalledTimes(2);
    expect(adapters.preserveAggregateAnalytics).toHaveBeenCalledTimes(1);
  });

  it('detects tampered receipts', async () => {
    const adapters = createAdapters();
    const store = new InMemoryErasureCheckpointStore();
    const pipeline = new GdprCascadingErasurePipeline(adapters, store, {
      signingSecret,
    });

    const result = await pipeline.execute('user-999', 'idem-999');
    const receipt = structuredClone(result.receipt!);

    expect(pipeline.verifyReceipt(receipt)).toBe(true);

    const tamperedCount = structuredClone(receipt);
    tamperedCount.stages[0].affectedRecords += 1;
    expect(pipeline.verifyReceipt(tamperedCount)).toBe(false);

    const tamperedSig = structuredClone(receipt);
    tamperedSig.signature = '0'.repeat(64);
    expect(pipeline.verifyReceipt(tamperedSig)).toBe(false);
  });

  it('validates constructor options, accountId, and unknown jobId', async () => {
    const adapters = createAdapters();
    const store = new InMemoryErasureCheckpointStore();

    expect(
      () =>
        new GdprCascadingErasurePipeline(adapters, store, {
          signingSecret: 'short',
        }),
    ).toThrow('signingSecret must be at least 8 characters');

    const pipeline = new GdprCascadingErasurePipeline(adapters, store, {
      signingSecret,
    });

    await expect(pipeline.execute('')).rejects.toThrow('accountId is required');
    await expect(pipeline.resume('missing-job')).rejects.toThrow(
      'Erasure job not found: missing-job',
    );
  });
});
