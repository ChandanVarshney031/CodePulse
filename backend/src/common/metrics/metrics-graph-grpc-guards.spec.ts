import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { MetricsController } from './metrics.controller';
import { GraphController } from '../../modules/graph/graph.controller';
import { GrpcGatewayController } from '../../modules/grpc/grpc.controller';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import {
  RolesGuard,
  UserRole,
  ROLES_KEY,
} from '../guards/roles.guard';

describe('Metrics, Graph & gRPC Controllers Guards (#7996)', () => {
  it('enforces ADMIN guards on MetricsController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      MetricsController,
    ) as unknown[];
    const roles = Reflect.getMetadata(ROLES_KEY, MetricsController) as unknown[];
    expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
    expect(roles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  });

  it('enforces JwtAuthGuard on GraphController and ADMIN guards on syncEvent', () => {
    const classGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      GraphController,
    ) as unknown[];
    expect(classGuards).toEqual([JwtAuthGuard]);

    const descriptor = Object.getOwnPropertyDescriptor(
      GraphController.prototype,
      'syncEvent',
    );
    const syncGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      descriptor?.value as object,
    ) as unknown[];
    const syncRoles = Reflect.getMetadata(
      ROLES_KEY,
      descriptor?.value as object,
    ) as unknown[];
    expect(syncGuards).toEqual([JwtAuthGuard, RolesGuard]);
    expect(syncRoles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  });

  it('enforces ADMIN guards on GrpcGatewayController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      GrpcGatewayController,
    ) as unknown[];
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      GrpcGatewayController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
    expect(roles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  });
});
