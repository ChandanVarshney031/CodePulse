import { Module } from '@nestjs/common';
import { SandboxIsolationService } from './sandbox-isolation.service';
import { WasmRuntimeService } from './wasm-runtime.service';
import { WasmRunnerService } from './wasm-runner.service';
import { JailerService } from './jailer.service';
import { ExecutionController } from './execution.controller';
import { SandboxIpcController } from './sandbox-ipc.controller';
import { LlvmJitService } from './llvm-jit.service';
import { ZeroCopyIpcService } from '../../common/concurrency/zero-copy-ipc.service';
import { GrpcExecutionClient } from './grpc-execution.client';
import { MicroVmPoolService } from './microvm-pool.service';
import { EbpfRuntimeSentinelService } from './ebpf-runtime-sentinel.service';
import { MultiplexedGrpcStreamService } from './multiplexed-grpc-stream.service';
import { MicroVmExecutionController } from './microvm-execution.controller';
import { DeterministicRunnerModule } from './deterministic-runner/deterministic-runner.module';
import { CgroupTelemetryExporterModule } from './cgroup-telemetry-exporter/cgroup-telemetry-exporter.module';
import { ContainerMatrixManagerModule } from './container-matrix-manager/container-matrix-manager.module';
import { OomWatchdogModule } from './oom-watchdog/oom-watchdog.module';
import { PtyMultiplexerModule } from './pty-multiplexer/pty-multiplexer.module';
import { SandboxAutoscalerModule } from './sandbox-autoscaler/sandbox-autoscaler.module';
import { ZombieProcessHarvesterModule } from './zombie-process-harvester/zombie-process-harvester.module';

const EXECUTION_SUBMODULES = [
  DeterministicRunnerModule,
  CgroupTelemetryExporterModule,
  ContainerMatrixManagerModule,
  OomWatchdogModule,
  PtyMultiplexerModule,
  SandboxAutoscalerModule,
  ZombieProcessHarvesterModule,
];

@Module({
  imports: [...EXECUTION_SUBMODULES],
  controllers: [ExecutionController, SandboxIpcController, MicroVmExecutionController],
  providers: [
    SandboxIsolationService,
    WasmRuntimeService,
    WasmRunnerService,
    JailerService,
    ZeroCopyIpcService,
    LlvmJitService,
    GrpcExecutionClient,
    MicroVmPoolService,
    EbpfRuntimeSentinelService,
    MultiplexedGrpcStreamService,
  ],
  exports: [
    ...EXECUTION_SUBMODULES,
    SandboxIsolationService,
    WasmRuntimeService,
    WasmRunnerService,
    JailerService,
    ZeroCopyIpcService,
    LlvmJitService,
    GrpcExecutionClient,
    MicroVmPoolService,
    EbpfRuntimeSentinelService,
    MultiplexedGrpcStreamService,
  ],
})
export class ExecutionModule {}

