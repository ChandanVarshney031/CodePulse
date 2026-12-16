import { WasmSandboxService } from './wasm-sandbox.service';

describe('WasmSandboxService', () => {
  let wasm: WasmSandboxService;

  beforeEach(() => {
    wasm = new WasmSandboxService();
  });

  it('compiles Wasm binaries, boots under 5ms, and meters invocation fuel', () => {
    const modId = wasm.compileWasm(new Uint8Array([0x00, 0x61, 0x73, 0x6d]));
    const inst = wasm.instantiateSandbox(modId, { fuelLimit: 5000 });

    expect(inst.bootTimeMs).toBeLessThan(5.0);
    expect(inst.fuelRemaining).toBe(5000);

    const res = wasm.invokeExport(inst.instanceId, 'add', [10, 20]);
    expect(res).toEqual({ result: 30, fuelUsed: 60 });
    expect(inst.fuelRemaining).toBe(4940);
    expect(wasm.getRuntimeMetrics()).toEqual({
      totalModules: 1,
      totalInstances: 1,
      avgBootTimeMs: 3.8,
    });
  });

  it('rejects instantiation for unknown modules and missing instances', () => {
    expect(() => wasm.instantiateSandbox('missing-mod')).toThrow(
      'Wasm module missing-mod not found',
    );
    expect(() => wasm.invokeExport('missing-inst', 'add', [1])).toThrow(
      'Sandbox instance missing-inst not found',
    );
  });

  it('halts execution when remaining fuel cannot cover invocation cost', () => {
    const modId = wasm.compileWasm('mock-wasm-wat');
    const inst = wasm.instantiateSandbox(modId, { fuelLimit: 30 });

    expect(() => wasm.invokeExport(inst.instanceId, 'add', [1, 2])).toThrow(
      'Out of fuel in wasm sandbox',
    );
  });
});
