import { createHash, createHmac, randomUUID } from 'node:crypto';

export type ErasureStageName =
  | 'revoke_tokens'
  | 'delete_pii'
  | 'anonymize_audit_logs'
  | 'preserve_aggregate_analytics';

export const ERASURE_STAGE_ORDER: readonly ErasureStageName[] = [
  'revoke_tokens',
  'delete_pii',
  'anonymize_audit_logs',
  'preserve_aggregate_analytics',
] as const;

export type ErasureJobStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'failed_partial';

export interface StageExecutionResult {
  stage: ErasureStageName;
  affectedRecords: number;
  checksum: string;
  completedAt: string;
}

export interface ErasureStageState {
  status: 'pending' | 'completed' | 'failed';
  attempts: number;
  affectedRecords: number;
  checksum?: string;
  completedAt?: string;
  lastError?: string;
}

export interface ErasureCheckpoint {
  jobId: string;
  accountId: string;
  idempotencyKey: string;
  status: ErasureJobStatus;
  createdAt: string;
  updatedAt: string;
  stages: Record<ErasureStageName, ErasureStageState>;
  receipt?: ErasureCompletionReceipt;
}

export interface ErasureCompletionReceipt {
  receiptId: string;
  jobId: string;
  accountIdHash: string;
  completedAt: string;
  stages: StageExecutionResult[];
  merkleRoot: string;
  signature: string;
}

export interface ErasureStageAdapters {
  revokeTokens(accountId: string, jobId: string): Promise<{ revokedCount: number }>;
  deletePii(accountId: string, jobId: string): Promise<{ deletedCount: number }>;
  anonymizeAuditLogs(
    accountId: string,
    accountIdHash: string,
    jobId: string,
  ): Promise<{ anonymizedCount: number }>;
  preserveAggregateAnalytics(
    accountId: string,
    accountIdHash: string,
    jobId: string,
  ): Promise<{ preservedBuckets: number }>;
}

export interface ErasureCheckpointStore {
  getByIdempotencyKey(idempotencyKey: string): Promise<ErasureCheckpoint | null>;
  getByJobId(jobId: string): Promise<ErasureCheckpoint | null>;
  save(checkpoint: ErasureCheckpoint): Promise<void>;
}

export interface GdprErasurePipelineOptions {
  signingSecret: string;
  hashSalt?: string;
  now?: () => Date;
}

export class InMemoryErasureCheckpointStore implements ErasureCheckpointStore {
  private readonly byJobId = new Map<string, ErasureCheckpoint>();
  private readonly byIdempotencyKey = new Map<string, string>();

  async getByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<ErasureCheckpoint | null> {
    const jobId = this.byIdempotencyKey.get(idempotencyKey);
    if (!jobId) {
      return null;
    }
    const found = this.byJobId.get(jobId);
    return found ? structuredClone(found) : null;
  }

  async getByJobId(jobId: string): Promise<ErasureCheckpoint | null> {
    const found = this.byJobId.get(jobId);
    return found ? structuredClone(found) : null;
  }

  async save(checkpoint: ErasureCheckpoint): Promise<void> {
    const cloned = structuredClone(checkpoint);
    this.byJobId.set(cloned.jobId, cloned);
    this.byIdempotencyKey.set(cloned.idempotencyKey, cloned.jobId);
  }
}

export class GdprCascadingErasurePipeline {
  private readonly signingSecret: string;
  private readonly hashSalt: string;
  private readonly now: () => Date;

  constructor(
    private readonly adapters: ErasureStageAdapters,
    private readonly store: ErasureCheckpointStore,
    options: GdprErasurePipelineOptions,
  ) {
    if (!options.signingSecret || options.signingSecret.trim().length < 8) {
      throw new Error('signingSecret must be at least 8 characters');
    }
    this.signingSecret = options.signingSecret;
    this.hashSalt = options.hashSalt ?? 'gdpr-erasure-v1';
    this.now = options.now ?? (() => new Date());
  }

  async execute(
    accountId: string,
    idempotencyKey?: string,
  ): Promise<ErasureCheckpoint> {
    if (!accountId || accountId.trim().length === 0) {
      throw new Error('accountId is required');
    }

    const effectiveKey = idempotencyKey?.trim() || `erasure:${accountId}`;
    let checkpoint = await this.store.getByIdempotencyKey(effectiveKey);

    if (!checkpoint) {
      checkpoint = this.createInitialCheckpoint(accountId, effectiveKey);
      await this.store.save(checkpoint);
    } else if (checkpoint.status === 'completed' && checkpoint.receipt) {
      return checkpoint;
    }

    checkpoint.status = 'in_progress';
    checkpoint.updatedAt = this.now().toISOString();
    await this.store.save(checkpoint);

    const accountIdHash = this.hashAccountId(accountId);

    for (const stageName of ERASURE_STAGE_ORDER) {
      const stageState = checkpoint.stages[stageName];
      if (stageState.status === 'completed') {
        continue;
      }

      stageState.attempts += 1;
      stageState.lastError = undefined;

      try {
        const affectedRecords = await this.runStage(
          stageName,
          accountId,
          accountIdHash,
          checkpoint.jobId,
        );
        const completedAt = this.now().toISOString();
        stageState.status = 'completed';
        stageState.affectedRecords = affectedRecords;
        stageState.completedAt = completedAt;
        stageState.checksum = this.computeStageChecksum(
          checkpoint.jobId,
          accountIdHash,
          stageName,
          affectedRecords,
          completedAt,
        );
        checkpoint.updatedAt = completedAt;
        await this.store.save(checkpoint);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        stageState.status = 'failed';
        stageState.lastError = message;
        checkpoint.status = 'failed_partial';
        checkpoint.updatedAt = this.now().toISOString();
        await this.store.save(checkpoint);
        return checkpoint;
      }
    }

    const completedAt = this.now().toISOString();
    checkpoint.status = 'completed';
    checkpoint.updatedAt = completedAt;
    checkpoint.receipt = this.buildReceipt(checkpoint, accountIdHash, completedAt);
    await this.store.save(checkpoint);
    return checkpoint;
  }

  async resume(jobId: string): Promise<ErasureCheckpoint> {
    const existing = await this.store.getByJobId(jobId);
    if (!existing) {
      throw new Error(`Erasure job not found: ${jobId}`);
    }
    if (existing.status === 'completed' && existing.receipt) {
      return existing;
    }
    return this.execute(existing.accountId, existing.idempotencyKey);
  }

  verifyReceipt(receipt: ErasureCompletionReceipt): boolean {
    if (
      !receipt ||
      !receipt.receiptId ||
      !receipt.jobId ||
      !receipt.accountIdHash ||
      !receipt.merkleRoot ||
      !receipt.signature ||
      !Array.isArray(receipt.stages) ||
      receipt.stages.length !== ERASURE_STAGE_ORDER.length
    ) {
      return false;
    }

    const expectedStageOrder = ERASURE_STAGE_ORDER.every(
      (stageName, idx) => receipt.stages[idx]?.stage === stageName,
    );
    if (!expectedStageOrder) {
      return false;
    }

    for (const stage of receipt.stages) {
      const expectedChecksum = this.computeStageChecksum(
        receipt.jobId,
        receipt.accountIdHash,
        stage.stage,
        stage.affectedRecords,
        stage.completedAt,
      );
      if (stage.checksum !== expectedChecksum) {
        return false;
      }
    }

    const expectedMerkle = this.computeMerkleRoot(
      receipt.stages.map((s) => s.checksum),
    );
    if (receipt.merkleRoot !== expectedMerkle) {
      return false;
    }

    const expectedSignature = this.signReceiptPayload({
      receiptId: receipt.receiptId,
      jobId: receipt.jobId,
      accountIdHash: receipt.accountIdHash,
      completedAt: receipt.completedAt,
      merkleRoot: receipt.merkleRoot,
    });

    return receipt.signature === expectedSignature;
  }

  hashAccountId(accountId: string): string {
    return createHash('sha256')
      .update(`${this.hashSalt}:${accountId}`)
      .digest('hex');
  }

  private createInitialCheckpoint(
    accountId: string,
    idempotencyKey: string,
  ): ErasureCheckpoint {
    const nowIso = this.now().toISOString();
    return {
      jobId: randomUUID(),
      accountId,
      idempotencyKey,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
      stages: {
        revoke_tokens: { status: 'pending', attempts: 0, affectedRecords: 0 },
        delete_pii: { status: 'pending', attempts: 0, affectedRecords: 0 },
        anonymize_audit_logs: {
          status: 'pending',
          attempts: 0,
          affectedRecords: 0,
        },
        preserve_aggregate_analytics: {
          status: 'pending',
          attempts: 0,
          affectedRecords: 0,
        },
      },
    };
  }

  private async runStage(
    stageName: ErasureStageName,
    accountId: string,
    accountIdHash: string,
    jobId: string,
  ): Promise<number> {
    switch (stageName) {
      case 'revoke_tokens': {
        const res = await this.adapters.revokeTokens(accountId, jobId);
        return res.revokedCount;
      }
      case 'delete_pii': {
        const res = await this.adapters.deletePii(accountId, jobId);
        return res.deletedCount;
      }
      case 'anonymize_audit_logs': {
        const res = await this.adapters.anonymizeAuditLogs(
          accountId,
          accountIdHash,
          jobId,
        );
        return res.anonymizedCount;
      }
      case 'preserve_aggregate_analytics': {
        const res = await this.adapters.preserveAggregateAnalytics(
          accountId,
          accountIdHash,
          jobId,
        );
        return res.preservedBuckets;
      }
    }
  }

  private computeStageChecksum(
    jobId: string,
    accountIdHash: string,
    stage: ErasureStageName,
    affectedRecords: number,
    completedAt: string,
  ): string {
    return createHash('sha256')
      .update(`${jobId}|${accountIdHash}|${stage}|${affectedRecords}|${completedAt}`)
      .digest('hex');
  }

  private computeMerkleRoot(hashes: string[]): string {
    if (hashes.length === 0) {
      return createHash('sha256').update('empty').digest('hex');
    }
    let layer = [...hashes];
    while (layer.length > 1) {
      const next: string[] = [];
      for (let i = 0; i < layer.length; i += 2) {
        const left = layer[i];
        const right = layer[i + 1] ?? left;
        next.push(createHash('sha256').update(`${left}:${right}`).digest('hex'));
      }
      layer = next;
    }
    return layer[0];
  }

  private buildReceipt(
    checkpoint: ErasureCheckpoint,
    accountIdHash: string,
    completedAt: string,
  ): ErasureCompletionReceipt {
    const stages: StageExecutionResult[] = ERASURE_STAGE_ORDER.map(
      (stageName) => {
        const state = checkpoint.stages[stageName];
        return {
          stage: stageName,
          affectedRecords: state.affectedRecords,
          checksum: state.checksum!,
          completedAt: state.completedAt!,
        };
      },
    );

    const merkleRoot = this.computeMerkleRoot(stages.map((s) => s.checksum));
    const receiptId = randomUUID();
    const signature = this.signReceiptPayload({
      receiptId,
      jobId: checkpoint.jobId,
      accountIdHash,
      completedAt,
      merkleRoot,
    });

    return {
      receiptId,
      jobId: checkpoint.jobId,
      accountIdHash,
      completedAt,
      stages,
      merkleRoot,
      signature,
    };
  }

  private signReceiptPayload(payload: {
    receiptId: string;
    jobId: string;
    accountIdHash: string;
    completedAt: string;
    merkleRoot: string;
  }): string {
    const canonical = [
      payload.receiptId,
      payload.jobId,
      payload.accountIdHash,
      payload.completedAt,
      payload.merkleRoot,
    ].join('|');
    return createHmac('sha256', this.signingSecret)
      .update(canonical)
      .digest('hex');
  }
}
