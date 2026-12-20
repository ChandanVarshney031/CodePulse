import {
  DualWriteStorage,
  ExpandContractMigrationHelper,
} from './expand-contract-migration';

interface OldUser {
  id: string;
  fullName: string;
}

interface NewUser {
  id: string;
  firstName: string;
  lastName: string;
}

function createInMemoryStorage(): DualWriteStorage<OldUser, NewUser> {
  const oldMap = new Map<string, OldUser>();
  const newMap = new Map<string, NewUser>();
  return {
    async writeOld(id, record) {
      oldMap.set(id, record);
    },
    async writeNew(id, record) {
      newMap.set(id, record);
    },
    async readOld(id) {
      return oldMap.get(id) ?? null;
    },
    async readNew(id) {
      return newMap.get(id) ?? null;
    },
    async listOldIds() {
      return Array.from(oldMap.keys());
    },
  };
}

describe('ExpandContractMigrationHelper', () => {
  const toNew = (old: OldUser): NewUser => {
    const [firstName, ...rest] = old.fullName.split(' ');
    return { id: old.id, firstName, lastName: rest.join(' ') };
  };

  it('transitions cleanly through expand -> dual_write -> backfill -> contract', async () => {
    const storage = createInMemoryStorage();
    const helper = new ExpandContractMigrationHelper<OldUser, NewUser>(
      storage,
      {
        phase: 'expand',
        transformToNew: toNew,
        verifyEquality: (o, n) => `${n.firstName} ${n.lastName}`.trim() === o.fullName,
      },
    );

    await helper.write('u1', { id: 'u1', fullName: 'Ada Lovelace' });
    expect(await storage.readNew('u1')).toBeNull();

    helper.setPhase('dual_write');
    await helper.write('u2', { id: 'u2', fullName: 'Grace Hopper' });
    expect(await storage.readNew('u2')).toEqual({
      id: 'u2',
      firstName: 'Grace',
      lastName: 'Hopper',
    });

    helper.setPhase('backfill');
    const backfill = await helper.backfill();
    expect(backfill.scanned).toBe(2);
    expect(backfill.migrated).toBe(1);
    expect(backfill.mismatches).toEqual([]);

    helper.setPhase('contract');
    await helper.write('u3', { id: 'u3', fullName: 'Alan Turing' });
    expect(await storage.readOld('u3')).toBeNull();
    expect(await helper.read('u3')).toEqual({
      id: 'u3',
      firstName: 'Alan',
      lastName: 'Turing',
    });
  });
});
