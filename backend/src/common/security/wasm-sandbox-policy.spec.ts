import {
  WasmFuelExhaustedError,
  WasmSandboxPolicy,
  WasmSyscallDeniedError,
} from './wasm-sandbox-policy';

describe('WasmSandboxPolicy', () => {
  it('enforces fuel limits and syscall allowlist', () => {
    const policy = new WasmSandboxPolicy(100, ['fd_write', 'clock_time_get']);
    expect(policy.consumeFuel(40)).toBe(60);
    expect(() => policy.consumeFuel(70)).toThrow(WasmFuelExhaustedError);

    expect(() => policy.assertSyscallAllowed('fd_write')).not.toThrow();
    expect(() => policy.assertSyscallAllowed('sock_open')).toThrow(WasmSyscallDeniedError);
  });
});
