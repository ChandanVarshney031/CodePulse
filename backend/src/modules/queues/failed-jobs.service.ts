import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import { ALL_QUEUES, QueueShard } from './queue-policy';
import { QueueManagerService } from './queue-manager.service';

export type QueueName = (typeof ALL_QUEUES)[number];
export type JobCategory = 'sync' | 'notifications' | 'calculations';

export interface FailedJobSummary {
  id: string;
  queue: QueueName;
  category: JobCategory;
  name: string;
  error: string;
  attempts: number;
  maxAttempts: number;
  failedAt: string | null;
  idempotencyKey: string;
  payloadSummary: string;
  payloadTruncated: boolean;
}

export interface ListFailedJobsResult {
  queues: QueueName[];
  total: number;
  jobs: FailedJobSummary[];
}

export interface RetryFailedJobResult {
  status: 'retried' | 'already_retried';
  queue: QueueName;
  jobId: string;
  category: JobCategory;
  idempotencyKey: string;
}

export interface RemoveFailedJobResult {
  removed: boolean;
  queue: QueueName;
  jobId: string;
}

const DEFAULT_MAX_PAYLOAD_BYTES = 1024;
const MAX_PAYLOAD_BYTES_CAP = 2048;
const MAX_ERROR_LENGTH = 500;
const RETRY_COOLDOWN_MS = 10 * 60 * 1000;

const SENSITIVE_KEY_PATTERN =
  /(?:token|secret|password|passwd|auth|credential|api[-_]?key|private[-_]?key|cookie|session|jwt|signature|webhook|email|code)/i;

const INLINE_SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /\bgh[pousr]_[A-Za-z0-9]{16,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /https?:\/\/[^/\s:@]+:[^/\s@]+@/gi,
];

function scrubSensitiveString(value: string): string {
  let scrubbed = value;
  for (const pattern of INLINE_SECRET_PATTERNS) {
    scrubbed = scrubbed.replace(pattern, '[REDACTED]');
  }
  return scrubbed;
}

function redactValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (depth >= 5) {
    return '[TRUNCATED_DEPTH]';
  }
  if (typeof value === 'string') {
    const scrubbed = scrubSensitiveString(value);
    return scrubbed.length > 200
      ? `${scrubbed.slice(0, 197)}...`
      : scrubbed;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    const slice = value.slice(0, 15).map((item) => redactValue(item, depth + 1));
    if (value.length > 15) {
      slice.push(`... (+${value.length - 15} more)`);
    }
    return slice;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>);
    for (const [key, val] of entries.slice(0, 30)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactValue(val, depth + 1);
      }
    }
    if (entries.length > 30) {
      out._truncatedKeys = entries.length - 30;
    }
    return out;
  }
  return String(value);
}

export function sanitizePayloadSummary(
  payload: unknown,
  maxBytes: number = DEFAULT_MAX_PAYLOAD_BYTES,
): { payloadSummary: string; payloadTruncated: boolean } {
  const safeMax = Math.max(
    128,
    Math.min(MAX_PAYLOAD_BYTES_CAP, Math.floor(maxBytes)),
  );
  if (payload === undefined) {
    return { payloadSummary: '{}', payloadTruncated: false };
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(redactValue(payload)) ?? 'null';
  } catch {
    serialized = '"[UNSERIALIZABLE_PAYLOAD]"';
  }

  if (Buffer.byteLength(serialized, 'utf8') <= safeMax) {
    return { payloadSummary: serialized, payloadTruncated: false };
  }

  const sliced = Buffer.from(serialized, 'utf8')
    .subarray(0, Math.max(1, safeMax - 3))
    .toString('utf8');
  return {
    payloadSummary: `${sliced}...`,
    payloadTruncated: true,
  };
}

export function sanitizeErrorSummary(rawError: unknown): string {
  const message =
    typeof rawError === 'string' && rawError.trim().length > 0
      ? rawError.trim()
      : 'Unknown job error';
  const scrubbed = scrubSensitiveString(message);
  return scrubbed.length > MAX_ERROR_LENGTH
    ? `${scrubbed.slice(0, MAX_ERROR_LENGTH - 3)}...`
    : scrubbed;
}

export function classifyJobCategory(queue: QueueName): JobCategory {
  if (
    queue === QueueShard.NOTIFICATIONS_PUSH
  ) {
    return 'notifications';
  }
  if (
    queue === 'challenges' ||
    queue === QueueShard.BATTLES_EVAL
  ) {
    return 'calculations';
  }
  return 'sync';
}

export function buildJobIdempotencyKey(
  queue: QueueName,
  jobId: string,
  jobName: string,
  data: unknown,
  explicitJobId?: string,
): string {
  if (explicitJobId && explicitJobId.trim().length > 0) {
    return `${queue}:${explicitJobId.trim()}`;
  }
  const category = classifyJobCategory(queue);
  const record =
    data !== null && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};

  let stableScope: string;
  if (category === 'sync') {
    stableScope = String(
      record.userId ?? record.username ?? record.syncId ?? jobId,
    );
  } else if (category === 'notifications') {
    stableScope = String(
      record.outboxId ?? record.notificationId ?? record.digestKey ?? jobId,
    );
  } else {
    stableScope = String(
      record.battleId ?? record.submissionId ?? record.challengeId ?? jobId,
    );
  }

  const hash = createHash('sha256')
    .update(`${category}:${queue}:${jobName}:${stableScope}`)
    .digest('hex')
    .slice(0, 16);

  return `${category}:${queue}:${hash}`;
}

@Injectable()
export class FailedJobsService {
  private readonly queues = new Map<QueueName, Queue>();
  private readonly recentRetries = new Map<string, number>();
  private readonly inFlightRetries = new Set<string>();

  constructor(
    @InjectQueue('challenges') @Optional() challenges?: Queue,
    @InjectQueue('leaderboard-sync') @Optional() leaderboardSync?: Queue,
    @InjectQueue('github-sync') @Optional() githubSync?: Queue,
    @InjectQueue(QueueShard.SYNC_PRIORITY) @Optional() syncPriority?: Queue,
    @InjectQueue(QueueShard.SYNC_BULK) @Optional() syncBulk?: Queue,
    @InjectQueue(QueueShard.BATTLES_EVAL) @Optional() battlesEval?: Queue,
    @InjectQueue(QueueShard.NOTIFICATIONS_PUSH)
    @Optional()
    notificationsPush?: Queue,
    @Optional() private readonly queueManager?: QueueManagerService,
  ) {
    const entries: Array<[QueueName, Queue | undefined]> = [
      ['challenges', challenges],
      ['leaderboard-sync', leaderboardSync],
      ['github-sync', githubSync],
      [QueueShard.SYNC_PRIORITY, syncPriority],
      [QueueShard.SYNC_BULK, syncBulk],
      [QueueShard.BATTLES_EVAL, battlesEval],
      [QueueShard.NOTIFICATIONS_PUSH, notificationsPush],
    ];
    for (const [name, queue] of entries) {
      if (queue) {
        this.queues.set(name, queue);
      }
    }
  }

  private assertValidQueueName(queueName: string): QueueName {
    if (!ALL_QUEUES.includes(queueName as QueueName)) {
      throw new BadRequestException(
        `Unknown queue '${queueName}'. Allowed queues: ${ALL_QUEUES.join(', ')}`,
      );
    }
    return queueName as QueueName;
  }

  private getQueueOrThrow(queueName: string): { name: QueueName; queue: Queue } {
    const name = this.assertValidQueueName(queueName);
    const queue = this.queues.get(name);
    if (!queue) {
      throw new NotFoundException(`Queue '${name}' is not configured`);
    }
    return { name, queue };
  }

  private formatBullJob(queue: QueueName, job: Job): FailedJobSummary {
    const jobId = String(job.id ?? '');
    const { payloadSummary, payloadTruncated } = sanitizePayloadSummary(job.data);
    const failedAtMs = job.finishedOn ?? job.processedOn ?? job.timestamp;

    return {
      id: jobId,
      queue,
      category: classifyJobCategory(queue),
      name: job.name || 'job',
      error: sanitizeErrorSummary(job.failedReason),
      attempts: Number(job.attemptsMade ?? 0),
      maxAttempts: Number(job.opts?.attempts ?? 1),
      failedAt: failedAtMs ? new Date(failedAtMs).toISOString() : null,
      idempotencyKey: buildJobIdempotencyKey(
        queue,
        jobId,
        job.name || 'job',
        job.data,
        typeof job.opts?.jobId === 'string' ? job.opts.jobId : undefined,
      ),
      payloadSummary,
      payloadTruncated,
    };
  }

  private pruneRetryCache(now: number): void {
    for (const [key, expiresAt] of this.recentRetries.entries()) {
      if (expiresAt <= now) {
        this.recentRetries.delete(key);
      }
    }
  }

  async listFailedJobs(params?: {
    queue?: string;
    limit?: number;
    offset?: number;
  }): Promise<ListFailedJobsResult> {
    const limit = Math.max(1, Math.min(100, Math.floor(params?.limit ?? 25)));
    const offset = Math.max(0, Math.floor(params?.offset ?? 0));

    const targetQueues: QueueName[] = params?.queue?.trim()
      ? [this.assertValidQueueName(params.queue.trim())]
      : [...ALL_QUEUES];

    const collected: FailedJobSummary[] = [];
    let total = 0;

    for (const queueName of targetQueues) {
      const queue = this.queues.get(queueName);
      if (!queue) continue;

      const count = await queue.getFailedCount();
      total += count;
      if (count > 0) {
        const failedJobs = await queue.getFailed(0, offset + limit - 1);
        for (const job of failedJobs) {
          if (!job) continue;
          collected.push(this.formatBullJob(queueName, job));
        }
      }
    }

    // Include any in-memory simulated failed jobs when BullMQ has none for a shard
    if (this.queueManager) {
      const seenKeys = new Set(collected.map((item) => `${item.queue}:${item.id}`));
      for (const queueName of targetQueues) {
        const snapshot = this.queueManager.getFailedSnapshot?.(queueName) ?? [];
        for (const memJob of snapshot) {
          if (seenKeys.has(`${queueName}:${memJob.id}`)) continue;
          total += 1;
          const { payloadSummary, payloadTruncated } = sanitizePayloadSummary(
            memJob.data,
          );
          collected.push({
            id: memJob.id,
            queue: queueName,
            category: classifyJobCategory(queueName),
            name: memJob.name,
            error: sanitizeErrorSummary(memJob.error),
            attempts: memJob.attempts ?? 1,
            maxAttempts: memJob.maxAttempts ?? 3,
            failedAt: new Date(memJob.failedAt).toISOString(),
            idempotencyKey: buildJobIdempotencyKey(
              queueName,
              memJob.id,
              memJob.name,
              memJob.data,
            ),
            payloadSummary,
            payloadTruncated,
          });
        }
      }
    }

    collected.sort((a, b) => {
      const aTime = a.failedAt ? Date.parse(a.failedAt) : 0;
      const bTime = b.failedAt ? Date.parse(b.failedAt) : 0;
      return bTime - aTime;
    });

    return {
      queues: [...ALL_QUEUES],
      total,
      jobs: collected.slice(offset, offset + limit),
    };
  }

  async retryFailedJob(
    queueName: string,
    jobId: string,
  ): Promise<RetryFailedJobResult> {
    const trimmedJobId = jobId?.trim();
    if (!trimmedJobId) {
      throw new BadRequestException('Job ID is required');
    }

    const { name, queue } = this.getQueueOrThrow(queueName);
    const job = await queue.getJob(trimmedJobId);
    if (!job) {
      throw new NotFoundException(
        `Job '${trimmedJobId}' not found in queue '${name}'`,
      );
    }

    const category = classifyJobCategory(name);
    const idempotencyKey = buildJobIdempotencyKey(
      name,
      trimmedJobId,
      job.name || 'job',
      job.data,
      typeof job.opts?.jobId === 'string' ? job.opts.jobId : undefined,
    );

    const now = Date.now();
    this.pruneRetryCache(now);

    const state = typeof job.getState === 'function' ? await job.getState() : 'failed';
    if (state !== 'failed') {
      if (state === 'waiting' || state === 'active' || state === 'delayed' || state === 'completed') {
        return {
          status: 'already_retried',
          queue: name,
          jobId: trimmedJobId,
          category,
          idempotencyKey,
        };
      }
      throw new ConflictException(
        `Job '${trimmedJobId}' is in state '${state}' and cannot be retried`,
      );
    }

    const recentExpiry = this.recentRetries.get(idempotencyKey);
    if (
      this.inFlightRetries.has(idempotencyKey) ||
      (recentExpiry !== undefined && recentExpiry > now)
    ) {
      return {
        status: 'already_retried',
        queue: name,
        jobId: trimmedJobId,
        category,
        idempotencyKey,
      };
    }

    this.inFlightRetries.add(idempotencyKey);
    try {
      await job.retry();
      this.recentRetries.set(idempotencyKey, now + RETRY_COOLDOWN_MS);
      return {
        status: 'retried',
        queue: name,
        jobId: trimmedJobId,
        category,
        idempotencyKey,
      };
    } finally {
      this.inFlightRetries.delete(idempotencyKey);
    }
  }

  async removeFailedJob(
    queueName: string,
    jobId: string,
  ): Promise<RemoveFailedJobResult> {
    const trimmedJobId = jobId?.trim();
    if (!trimmedJobId) {
      throw new BadRequestException('Job ID is required');
    }

    const { name, queue } = this.getQueueOrThrow(queueName);
    const job = await queue.getJob(trimmedJobId);
    if (!job) {
      throw new NotFoundException(
        `Job '${trimmedJobId}' not found in queue '${name}'`,
      );
    }

    const state = typeof job.getState === 'function' ? await job.getState() : 'failed';
    if (state !== 'failed') {
      throw new BadRequestException(
        `Only failed jobs can be removed (current state: '${state}')`,
      );
    }

    const idempotencyKey = buildJobIdempotencyKey(
      name,
      trimmedJobId,
      job.name || 'job',
      job.data,
      typeof job.opts?.jobId === 'string' ? job.opts.jobId : undefined,
    );

    await job.remove();
    this.recentRetries.delete(idempotencyKey);
    return {
      removed: true,
      queue: name,
      jobId: trimmedJobId,
    };
  }
}
