import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ROLES_KEY, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import { CgroupTelemetryExporterController } from './cgroup-telemetry-exporter/cgroup-telemetry-exporter.controller';
import { ContainerMatrixManagerController } from './container-matrix-manager/container-matrix-manager.controller';
import { CoredumpDisassemblerController } from './coredump-disassembler/coredump-disassembler.controller';
import { DeterministicRunnerController } from './deterministic-runner/deterministic-runner.controller';
import { HardenedFlagInjectorController } from './hardened-flag-injector/hardened-flag-injector.controller';
import { NetnsEbpfGuardController } from './netns-ebpf-guard/netns-ebpf-guard.controller';
import { NumaAffinitySchedulerController } from './numa-affinity-scheduler/numa-affinity-scheduler.controller';
import { OomWatchdogController } from './oom-watchdog/oom-watchdog.controller';
import { PosixIntervalTimerController } from './posix-interval-timer/posix-interval-timer.controller';
import { PtyMultiplexerController } from './pty-multiplexer/pty-multiplexer.controller';
import { SandboxAutoscalerController } from './sandbox-autoscaler/sandbox-autoscaler.controller';
import { VirtualFileSystemController } from './virtual-file-system/virtual-file-system.controller';
import { ZombieProcessHarvesterController } from './zombie-process-harvester/zombie-process-harvester.controller';

describe('Execution Sandbox Admin Controllers Routing & Guards (#8010)', () => {
  it.each([
    [CgroupTelemetryExporterController, 'execution/cgroup-telemetry-exporter'],
    [ContainerMatrixManagerController, 'execution/container-matrix-manager'],
    [CoredumpDisassemblerController, 'execution/coredump-disassembler'],
    [DeterministicRunnerController, 'execution/deterministic-runner'],
    [HardenedFlagInjectorController, 'execution/hardened-flag-injector'],
    [NetnsEbpfGuardController, 'execution/netns-ebpf-guard'],
    [NumaAffinitySchedulerController, 'execution/numa-affinity-scheduler'],
    [OomWatchdogController, 'execution/oom-watchdog'],
    [PosixIntervalTimerController, 'execution/posix-interval-timer'],
    [PtyMultiplexerController, 'execution/pty-multiplexer'],
    [SandboxAutoscalerController, 'execution/sandbox-autoscaler'],
    [VirtualFileSystemController, 'execution/virtual-file-system'],
    [ZombieProcessHarvesterController, 'execution/zombie-process-harvester'],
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
