import { FirecrackerVmService } from './firecracker-vm.service';

describe('FirecrackerVmService', () => {
  let service: FirecrackerVmService;

  beforeEach(() => {
    service = new FirecrackerVmService();
  });

  it('acquires pre-warmed microVMs, updates pool stats, and releases them', () => {
    const vm = service.acquireVm({ memoryMb: 512 });
    expect(vm.memoryMb).toBe(512);
    expect(vm.isWarm).toBe(false);
    expect(service.getPoolStats()).toEqual({ total: 4, active: 1, warm: 3 });

    expect(service.releaseVm(vm.vmId)).toBe(true);
    expect(service.getPoolStats()).toEqual({ total: 4, active: 0, warm: 4 });
    expect(service.releaseVm('non-existent-vm')).toBe(false);
  });

  it('provisions a dynamic microVM when all pre-warmed instances are busy', () => {
    const warmIds = [1, 2, 3, 4].map(() => service.acquireVm().vmId);
    const dynamicVm = service.acquireVm({ memoryMb: 1024, vcpus: 2 });

    expect(warmIds).not.toContain(dynamicVm.vmId);
    expect(dynamicVm.vmId.startsWith('vm-dyn-')).toBe(true);
    expect(dynamicVm.memoryMb).toBe(1024);
    expect(dynamicVm.vcpus).toBe(2);
    expect(service.getPoolStats()).toEqual({ total: 5, active: 5, warm: 0 });
  });

  it('enforces clamped cgroup v2 limits and executes code inside the VM', async () => {
    const vm = service.acquireVm();
    const limits = service.enforceCgroupV2(vm.vmId, 4 * 1024 * 1024, 150);

    expect(limits).toEqual({
      memoryMaxBytes: 16 * 1024 * 1024,
      cpuMaxPercent: 100,
      pidsMax: 64,
    });

    const result = await service.executeInVm(vm.vmId, 'fn main() {}', limits);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(vm.vmId);
    expect(result.memoryUsageBytes).toBeLessThanOrEqual(limits.memoryMaxBytes);
  });

  it('rejects execution targeting an unknown microVM ID', async () => {
    await expect(
      service.executeInVm('missing-vm', 'fn main() {}'),
    ).rejects.toThrow('MicroVM missing-vm not found in pool');
  });
});
