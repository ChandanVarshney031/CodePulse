import { Test } from '@nestjs/testing';
import { EventsModule } from './events.module';
import { BullmqShardedDistributedJobModule } from './bullmq-sharded-distributed-job/bullmq-sharded-distributed-job.module';
import { CqrsReadmodelAsynchronousProjectorModule } from './cqrs-readmodel-asynchronous-projector/cqrs-readmodel-asynchronous-projector.module';
import { DeficitRoundRobinDrrModule } from './deficit-round-robin-drr/deficit-round-robin-drr.module';
import { DistributedDeadletterQueueDlqModule } from './distributed-deadletter-queue-dlq/distributed-deadletter-queue-dlq.module';
import { EndtoendExactlyonceProcessingEngineModule } from './endtoend-exactlyonce-processing-engine/endtoend-exactlyonce-processing-engine.module';
import { HighthroughputEventsourcedAuditLedgerModule } from './highthroughput-eventsourced-audit-ledger/highthroughput-eventsourced-audit-ledger.module';

describe('EventsModule', () => {
  it('compiles and resolves all event submodules', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [EventsModule],
    }).compile();

    expect(moduleRef.get(EventsModule)).toBeDefined();
    expect(moduleRef.get(BullmqShardedDistributedJobModule)).toBeDefined();
    expect(moduleRef.get(CqrsReadmodelAsynchronousProjectorModule)).toBeDefined();
    expect(moduleRef.get(DeficitRoundRobinDrrModule)).toBeDefined();
    expect(moduleRef.get(DistributedDeadletterQueueDlqModule)).toBeDefined();
    expect(moduleRef.get(EndtoendExactlyonceProcessingEngineModule)).toBeDefined();
    expect(moduleRef.get(HighthroughputEventsourcedAuditLedgerModule)).toBeDefined();
  });
});
