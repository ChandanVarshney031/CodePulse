export interface HeapNodeSummary {
  type: string;
  count: number;
  bytes: number;
}

export interface HeapDiffEntry {
  type: string;
  deltaCount: number;
  deltaBytes: number;
}

export class StreamingHeapSnapshotDiffer {
  diff(before: HeapNodeSummary[], after: HeapNodeSummary[]): HeapDiffEntry[] {
    const beforeMap = new Map(before.map((n) => [n.type, n]));
    const afterMap = new Map(after.map((n) => [n.type, n]));
    const allTypes = new Set([...beforeMap.keys(), ...afterMap.keys()]);

    const diffs: HeapDiffEntry[] = [];
    for (const type of allTypes) {
      const b = beforeMap.get(type) ?? { type, count: 0, bytes: 0 };
      const a = afterMap.get(type) ?? { type, count: 0, bytes: 0 };
      const deltaCount = a.count - b.count;
      const deltaBytes = a.bytes - b.bytes;
      if (deltaCount !== 0 || deltaBytes !== 0) {
        diffs.push({ type, deltaCount, deltaBytes });
      }
    }

    return diffs.sort((x, y) => y.deltaBytes - x.deltaBytes);
  }
}
