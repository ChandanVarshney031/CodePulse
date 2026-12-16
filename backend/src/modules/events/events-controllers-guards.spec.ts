import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ROLES_KEY, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import { BullmqShardedDistributedJobController } from './bullmq-sharded-distributed-job/bullmq-sharded-distributed-job.controller';
import { CqrsReadmodelAsynchronousProjectorController } from './cqrs-readmodel-asynchronous-projector/cqrs-readmodel-asynchronous-projector.controller';
import { DeficitRoundRobinDrrController } from './deficit-round-robin-drr/deficit-round-robin-drr.controller';
import { DistributedDeadletterQueueDlqController } from './distributed-deadletter-queue-dlq/distributed-deadletter-queue-dlq.controller';
import { EndtoendExactlyonceProcessingEngineController } from './endtoend-exactlyonce-processing-engine/endtoend-exactlyonce-processing-engine.controller';
import { HighthroughputEventsourcedAuditLedgerController } from './highthroughput-eventsourced-audit-ledger/highthroughput-eventsourced-audit-ledger.controller';

describe('Events & Queue Admin Controllers Routing & Guards (#8009)', () => {
  it.each([
    [
      BullmqShardedDistributedJobController,
      'events/bullmq-sharded-distributed-job',
    ],
    [
      CqrsReadmodelAsynchronousProjectorController,
      'events/cqrs-readmodel-asynchronous-projector',
    ],
    [DeficitRoundRobinDrrController, 'events/deficit-round-robin-drr'],
    [
      DistributedDeadletterQueueDlqController,
      'events/distributed-deadletter-queue-dlq',
    ],
    [
      EndtoendExactlyonceProcessingEngineController,
      'events/endtoend-exactlyonce-processing-engine',
    ],
    [
      HighthroughputEventsourcedAuditLedgerController,
      'events/highthroughput-eventsourced-audit-ledger',
    ],
  ])(
    '%p mounts under %s without duplicate api/v1 prefix and enforces ADMIN JwtAuthGuard + RolesGuard',
    (ControllerClass, expectedPath) => {
      const path: unknown = Reflect.getMetadata(PATH_METADATA, ControllerClass);
      expect(path).toBe(expectedPath);
      const guards: unknown = Reflect.getMetadata(
        GUARDS_METADATA,
        ControllerClass,
      );
      expect(guards).toEqual(
        expect.arrayContaining([JwtAuthGuard, RolesGuard]),
      );
      const roles: unknown = Reflect.getMetadata(ROLES_KEY, ControllerClass);
      expect(roles).toEqual(
        expect.arrayContaining([UserRole.ADMIN, UserRole.SUPER_ADMIN]),
      );
    },
  );
});
