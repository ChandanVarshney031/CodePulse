export type MigrationPhase = 'expand' | 'dual_write' | 'backfill' | 'contract';

export interface DualWriteStorage<TOld, TNew> {
  writeOld(id: string, record: TOld): Promise<void>;
  writeNew(id: string, record: TNew): Promise<void>;
  readOld(id: string): Promise<TOld | null>;
  readNew(id: string): Promise<TNew | null>;
  listOldIds(): Promise<string[]>;
}

export interface ExpandContractConfig<TOld, TNew> {
  phase: MigrationPhase;
  transformToNew: (oldRecord: TOld) => TNew;
  transformToOld?: (newRecord: TNew) => TOld;
  verifyEquality?: (oldRecord: TOld, newRecord: TNew) => boolean;
}

export interface BackfillResult {
  scanned: number;
  migrated: number;
  mismatches: string[];
}

export class ExpandContractMigrationHelper<TOld, TNew> {
  private phase: MigrationPhase;

  constructor(
    private readonly storage: DualWriteStorage<TOld, TNew>,
    private readonly config: ExpandContractConfig<TOld, TNew>,
  ) {
    this.phase = config.phase;
  }

  getPhase(): MigrationPhase {
    return this.phase;
  }

  setPhase(nextPhase: MigrationPhase): void {
    this.phase = nextPhase;
  }

  async write(id: string, oldRecord: TOld): Promise<void> {
    if (!id?.trim()) {
      throw new Error('id is required');
    }

    switch (this.phase) {
      case 'expand':
        await this.storage.writeOld(id, oldRecord);
        return;
      case 'dual_write':
      case 'backfill': {
        const newRecord = this.config.transformToNew(oldRecord);
        await this.storage.writeOld(id, oldRecord);
        await this.storage.writeNew(id, newRecord);
        return;
      }
      case 'contract': {
        const newRecord = this.config.transformToNew(oldRecord);
        await this.storage.writeNew(id, newRecord);
        return;
      }
    }
  }

  async read(id: string): Promise<TNew | null> {
    if (!id?.trim()) {
      throw new Error('id is required');
    }

    if (this.phase === 'contract') {
      return this.storage.readNew(id);
    }

    const oldRecord = await this.storage.readOld(id);
    if (oldRecord !== null) {
      return this.config.transformToNew(oldRecord);
    }

    return this.storage.readNew(id);
  }

  async backfill(): Promise<BackfillResult> {
    const ids = await this.storage.listOldIds();
    let migrated = 0;
    const mismatches: string[] = [];

    for (const id of ids) {
      const oldRecord = await this.storage.readOld(id);
      if (oldRecord === null) {
        continue;
      }
      const expectedNew = this.config.transformToNew(oldRecord);
      const existingNew = await this.storage.readNew(id);

      if (existingNew === null) {
        await this.storage.writeNew(id, expectedNew);
        migrated += 1;
      } else if (
        this.config.verifyEquality &&
        !this.config.verifyEquality(oldRecord, existingNew)
      ) {
        mismatches.push(id);
        await this.storage.writeNew(id, expectedNew);
        migrated += 1;
      }
    }

    return {
      scanned: ids.length,
      migrated,
      mismatches,
    };
  }
}
