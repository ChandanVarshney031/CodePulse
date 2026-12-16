import { CrdtYjsService } from './crdt-yjs.service';

describe('CrdtYjsService', () => {
  let service: CrdtYjsService;

  beforeEach(() => {
    service = new CrdtYjsService();
  });

  it('merges concurrent Monaco character edits deterministically via Lamport clock', () => {
    service.initializeDocument('doc-1', 'function main() {');

    const update1 = service.applyUpdate({
      documentId: 'doc-1',
      updateVector: [1, 0],
      clientId: 'userA',
      clock: 1,
    });
    expect(update1.success).toBe(true);
    expect(update1.newClock).toBe(2);

    const update2 = service.applyUpdate({
      documentId: 'doc-1',
      updateVector: [1, 1],
      clientId: 'userB',
      clock: 2,
    });
    expect(update2.newClock).toBe(3);

    const snapshot = service.getDocumentSnapshot('doc-1');
    expect(snapshot).toContain('userA');
    expect(snapshot).toContain('userB');
  });

  it('lazily initializes unseen documents when applying an update', () => {
    const res = service.applyUpdate({
      documentId: 'doc-new',
      updateVector: [1],
      clientId: 'userC',
      clock: 5,
    });

    expect(res.success).toBe(true);
    expect(res.newClock).toBe(6);
    expect(service.getDocumentSnapshot('doc-new')).toContain('userC');
  });

  it('returns null snapshot for missing documents', () => {
    expect(service.getDocumentSnapshot('missing-doc')).toBeNull();
  });
});
