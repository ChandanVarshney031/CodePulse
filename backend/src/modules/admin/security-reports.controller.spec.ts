import 'reflect-metadata';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { SecurityReportsController } from './security-reports.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ROLES_KEY,
  RolesGuard,
  UserRole,
} from '../../common/guards/roles.guard';

describe('SecurityReportsController Guards & RBAC', () => {
  it('mounts under security without duplicate api/v1 prefix', () => {
    const path: unknown = Reflect.getMetadata(
      PATH_METADATA,
      SecurityReportsController,
    );
    expect(path).toBe('security');
  });

  it('enforces JwtAuthGuard and RolesGuard at controller class level with ADMIN/SUPER_ADMIN roles', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, SecurityReportsController);
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));

    const roles: UserRole[] = Reflect.getMetadata(ROLES_KEY, SecurityReportsController);
    expect(roles).toEqual(expect.arrayContaining([UserRole.ADMIN, UserRole.SUPER_ADMIN]));
    expect(roles).not.toContain(UserRole.USER);

    const rolesGuard = new RolesGuard(new Reflector());
    const userCtx = {
      getHandler: () => SecurityReportsController.prototype.listCspReports,
      getClass: () => SecurityReportsController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'u1', role: UserRole.USER } }),
      }),
    } as unknown as ExecutionContext;
    expect(() => rolesGuard.canActivate(userCtx)).toThrow(ForbiddenException);

    const adminCtx = {
      getHandler: () => SecurityReportsController.prototype.listCspReports,
      getClass: () => SecurityReportsController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'a1', role: UserRole.ADMIN } }),
      }),
    } as unknown as ExecutionContext;
    expect(rolesGuard.canActivate(adminCtx)).toBe(true);
  });

  it('ingests and lists CSP security reports cleanly', async () => {
    const controller = new SecurityReportsController();
    const record = await controller.ingestCspReport({
      documentUri: 'https://codepulse.local/app',
      violatedDirective: 'script-src',
      blockedUri: 'javascript:alert(1)',
      scriptSample: '<script>alert(1)</script>',
    });

    expect(record.xssProbingDetected).toBe(true);
    expect(record.severity).toBe('critical');
    expect(controller.listCspReports()).toHaveLength(1);
  });
});
