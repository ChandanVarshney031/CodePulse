import { Test } from '@nestjs/testing';
import { ExecutionModule } from './execution.module';
import { DeterministicRunnerModule } from './deterministic-runner/deterministic-runner.module';
import { CgroupTelemetryExporterModule } from './cgroup-telemetry-exporter/cgroup-telemetry-exporter.module';
import { ContainerMatrixManagerModule } from './container-matrix-manager/container-matrix-manager.module';
import { OomWatchdogModule } from './oom-watchdog/oom-watchdog.module';
import { PtyMultiplexerModule } from './pty-multiplexer/pty-multiplexer.module';
import { SandboxAutoscalerModule } from './sandbox-autoscaler/sandbox-autoscaler.module';
import { ZombieProcessHarvesterModule } from './zombie-process-harvester/zombie-process-harvester.module';

describe('ExecutionModule wiring', () => {
  it('compiles ExecutionModule with all active sandbox and microVM sub-modules', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ExecutionModule],
    }).compile();

    expect(moduleRef.get(DeterministicRunnerModule)).toBeDefined();
    expect(moduleRef.get(CgroupTelemetryExporterModule)).toBeDefined();
    expect(moduleRef.get(ContainerMatrixManagerModule)).toBeDefined();
    expect(moduleRef.get(OomWatchdogModule)).toBeDefined();
    expect(moduleRef.get(PtyMultiplexerModule)).toBeDefined();
    expect(moduleRef.get(SandboxAutoscalerModule)).toBeDefined();
    expect(moduleRef.get(ZombieProcessHarvesterModule)).toBeDefined();
  });
});
