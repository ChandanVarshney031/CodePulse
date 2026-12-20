export class WasmFuelExhaustedError extends Error {
  constructor(used: number, limit: number) {
    super(`WASM fuel exhausted: used ${used} > limit ${limit}`);
    this.name = 'WasmFuelExhaustedError';
  }
}

export class WasmSyscallDeniedError extends Error {
  constructor(syscall: string) {
    super(`WASM syscall denied: ${syscall}`);
    this.name = 'WasmSyscallDeniedError';
  }
}

export class WasmSandboxPolicy {
  private fuelUsed = 0;
  private readonly allowedSyscalls: Set<string>;

  constructor(
    private readonly fuelLimit: number,
    allowedSyscalls: string[],
  ) {
    if (fuelLimit <= 0) throw new Error('fuelLimit must be positive');
    this.allowedSyscalls = new Set(allowedSyscalls);
  }

  consumeFuel(amount: number): number {
    if (amount < 0) throw new Error('fuel amount must be non-negative');
    if (this.fuelUsed + amount > this.fuelLimit) {
      throw new WasmFuelExhaustedError(this.fuelUsed + amount, this.fuelLimit);
    }
    this.fuelUsed += amount;
    return this.fuelLimit - this.fuelUsed;
  }

  assertSyscallAllowed(syscall: string): void {
    if (!this.allowedSyscalls.has(syscall)) {
      throw new WasmSyscallDeniedError(syscall);
    }
  }

  getRemainingFuel(): number {
    return this.fuelLimit - this.fuelUsed;
  }
}
