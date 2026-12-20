import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
  Optional,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { QueuesAdminGuard } from './queues-admin.guard';
import { DeadLetterQueueService } from './dlq.service';
import { QueueManagerService } from './queue-manager.service';
import { FailedJobsService } from './failed-jobs.service';

@ApiTags('admin-queues')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, QueuesAdminGuard)
@Controller('admin/queues')
export class QueuesController {
  constructor(
    private readonly dlq: DeadLetterQueueService,
    @Optional() private readonly queueManager?: QueueManagerService,
    @Optional() private readonly failedJobs?: FailedJobsService,
  ) {}

  @Get('failed')
  @ApiOperation({
    summary: 'List failed jobs across background queues with masked payload summaries',
  })
  @ApiQuery({ name: 'queue', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  async listFailedJobs(
    @Query('queue') queue?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    if (!this.failedJobs) {
      return { queues: [], total: 0, jobs: [] };
    }
    return this.failedJobs.listFailedJobs({
      queue,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Post(':queueName/failed/:jobId/retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Idempotently retry a failed background job by queue and job ID',
  })
  @ApiParam({ name: 'queueName', description: 'BullMQ queue name' })
  @ApiParam({ name: 'jobId', description: 'Failed job identifier' })
  async retryFailedJob(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
    if (!this.failedJobs) {
      throw new NotFoundException('FailedJobsService is unavailable');
    }
    return this.failedJobs.retryFailedJob(queueName, jobId);
  }

  @Delete(':queueName/failed/:jobId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Remove a failed background job permanently from a queue',
  })
  @ApiParam({ name: 'queueName', description: 'BullMQ queue name' })
  @ApiParam({ name: 'jobId', description: 'Failed job identifier' })
  async removeFailedJob(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
    if (!this.failedJobs) {
      throw new NotFoundException('FailedJobsService is unavailable');
    }
    return this.failedJobs.removeFailedJob(queueName, jobId);
  }

  @Post('dlq/replay')
  @ApiOperation({ summary: 'Replay dead letter queue messages' })
  replay(@Body() body: { ids?: unknown }) {
    return this.dlq.replay(body?.ids);
  }

  @Get('metrics')
  @ApiOperation({ summary: 'Export queue metrics in Prometheus exposition format' })
  async metrics(@Res() response: Response) {
    // Send directly so the global JSON-envelope interceptor does not wrap metrics.
    const dlqMetrics = await this.dlq.metrics();
    const shardedMetrics = this.queueManager
      ? await this.queueManager.exportPrometheusMetrics()
      : '';
    response
      .type('text/plain; version=0.0.4')
      .send(`${dlqMetrics}\n${shardedMetrics}`.trim());
  }

  @Get('shards/status')
  @ApiOperation({ summary: 'Retrieve health, concurrency, and backlog metrics for all queue shards (#372)' })
  async getShardsStatus() {
    return this.queueManager ? this.queueManager.getAllShardsStatus() : [];
  }

  @Post(':queueName/pause')
  @ApiOperation({ summary: 'Pause a specific queue shard (#372)' })
  @ApiParam({ name: 'queueName', description: 'Queue shard identifier or alias' })
  async pauseQueue(@Param('queueName') queueName: string) {
    if (!this.queueManager) return { paused: false };
    return this.queueManager.pauseQueue(queueName);
  }

  @Post(':queueName/resume')
  @ApiOperation({ summary: 'Resume a specific queue shard (#372)' })
  @ApiParam({ name: 'queueName', description: 'Queue shard identifier or alias' })
  async resumeQueue(@Param('queueName') queueName: string) {
    if (!this.queueManager) return { resumed: false };
    return this.queueManager.resumeQueue(queueName);
  }

  @Post(':queueName/clear')
  @ApiOperation({ summary: 'Clear waiting/delayed jobs in a queue shard (#372)' })
  @ApiParam({ name: 'queueName', description: 'Queue shard identifier or alias' })
  async clearQueue(@Param('queueName') queueName: string) {
    if (!this.queueManager) return { cleared: false };
    return this.queueManager.clearQueue(queueName);
  }

  @Post(':queueName/scale')
  @ApiOperation({ summary: 'Dynamically scale worker concurrency for a queue shard (#372)' })
  @ApiParam({ name: 'queueName', description: 'Queue shard identifier or alias' })
  async scaleQueue(
    @Param('queueName') queueName: string,
    @Body() body: { concurrency: number },
  ) {
    if (!this.queueManager) return { scaled: false };
    return this.queueManager.scaleWorker(queueName, Number(body.concurrency));
  }
}
