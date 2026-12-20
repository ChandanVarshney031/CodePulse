import { StreamingHeapSnapshotDiffer } from './heap-snapshot-differ';

describe('StreamingHeapSnapshotDiffer', () => {
  it('computes delta bytes and counts sorted descending', () => {
    const differ = new StreamingHeapSnapshotDiffer();
    const diffs = differ.diff(
      [{ type: 'Buffer', count: 10, bytes: 1000 }],
      [
        { type: 'Buffer', count: 15, bytes: 2500 },
        { type: 'Closure', count: 5, bytes: 500 },
      ],
    );

    expect(diffs[0]).toEqual({ type: 'Buffer', deltaCount: 5, deltaBytes: 1500 });
    expect(diffs[1]).toEqual({ type: 'Closure', deltaCount: 5, deltaBytes: 500 });
  });
});
