jest.mock('../mcp/codepulse-mcp.server', () => ({
  CodepulseMcpServer: class CodepulseMcpServer {},
}));

import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ActiveActiveReplicatorController } from './active-active-replicator.controller';
import { McpController } from '../mcp/mcp.controller';
import { PulseController } from '../realtime/pulse.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  RolesGuard,
  UserRole,
  ROLES_KEY,
} from '../../common/guards/roles.guard';

describe('Ops Replication, MCP & Pulse Controllers Guards (#7994)', () => {
  it('enforces ADMIN guards on ActiveActiveReplicatorController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      ActiveActiveReplicatorController,
    ) as unknown[];
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      ActiveActiveReplicatorController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
    expect(roles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  });

  it('enforces JwtAuthGuard on McpController and PulseController', () => {
    for (const ctrl of [McpController, PulseController]) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, ctrl) as unknown[];
      expect(guards).toEqual([JwtAuthGuard]);
    }
  });
});
