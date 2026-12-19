import { Module } from '@nestjs/common';
import { EventStoreService } from './event-store.service';
import { BattleReadProjection } from './projections/battle-read.projection';
import { EloReadProjection } from './projections/elo-read.projection';
import { CdcDispatcherService } from './cdc-dispatcher.service';
import { RedisService } from '../../common/redis/redis.service';
import { StickyAssignorService } from './sticky-assignor.service';
import { PartitionRebalanceManagerService } from './partition-rebalance-manager.service';
import { CompensationRunnerService } from './compensation-runner.service';
import { SagaOrchestratorService } from './saga-orchestrator.service';
import { ProtobufCompatibilityService } from './protobuf-compatibility.service';
import { SchemaRegistryService } from './schema-registry.service';
import { OutboxPublisherService } from './outbox-publisher.service';
import { RetryJitterService } from './retry-jitter.service';
import { LogCompactorService } from './log-compactor.service';
import { TombstoneCleanerService } from './tombstone-cleaner.service';
import { CachePreloaderService } from './cache-preloader.service';
import { CacheWarmingSubscriberService } from './cache-warming-subscriber.service';
import { BullmqShardedDistributedJobModule } from './bullmq-sharded-distributed-job/bullmq-sharded-distributed-job.module';
import { CqrsReadmodelAsynchronousProjectorModule } from './cqrs-readmodel-asynchronous-projector/cqrs-readmodel-asynchronous-projector.module';
import { DeficitRoundRobinDrrModule } from './deficit-round-robin-drr/deficit-round-robin-drr.module';
import { DistributedDeadletterQueueDlqModule } from './distributed-deadletter-queue-dlq/distributed-deadletter-queue-dlq.module';
import { EndtoendExactlyonceProcessingEngineModule } from './endtoend-exactlyonce-processing-engine/endtoend-exactlyonce-processing-engine.module';
import { HighthroughputEventsourcedAuditLedgerModule } from './highthroughput-eventsourced-audit-ledger/highthroughput-eventsourced-audit-ledger.module';

@Module({
  imports: [
    BullmqShardedDistributedJobModule,
    CqrsReadmodelAsynchronousProjectorModule,
    DeficitRoundRobinDrrModule,
    DistributedDeadletterQueueDlqModule,
    EndtoendExactlyonceProcessingEngineModule,
    HighthroughputEventsourcedAuditLedgerModule,
  ],
  providers: [
    EventStoreService,
    BattleReadProjection,
    EloReadProjection,
    CdcDispatcherService,
    RedisService,
    StickyAssignorService,
    PartitionRebalanceManagerService,
    CompensationRunnerService,
    SagaOrchestratorService,
    ProtobufCompatibilityService,
    SchemaRegistryService,
    OutboxPublisherService,
    RetryJitterService,
    LogCompactorService,
    TombstoneCleanerService,
    CachePreloaderService,
    CacheWarmingSubscriberService,
  ],
  exports: [
    EventStoreService,
    BattleReadProjection,
    EloReadProjection,
    CdcDispatcherService,
    StickyAssignorService,
    PartitionRebalanceManagerService,
    CompensationRunnerService,
    SagaOrchestratorService,
    ProtobufCompatibilityService,
    SchemaRegistryService,
    OutboxPublisherService,
    RetryJitterService,
    LogCompactorService,
    TombstoneCleanerService,
    CachePreloaderService,
    CacheWarmingSubscriberService,
    BullmqShardedDistributedJobModule,
    CqrsReadmodelAsynchronousProjectorModule,
    DeficitRoundRobinDrrModule,
    DistributedDeadletterQueueDlqModule,
    EndtoendExactlyonceProcessingEngineModule,
    HighthroughputEventsourcedAuditLedgerModule,
  ],
})
export class EventsModule {}
