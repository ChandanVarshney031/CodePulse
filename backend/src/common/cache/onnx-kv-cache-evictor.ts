export interface KvCacheBlock {
  blockId: string;
  sizeBytes: number;
  quantized: boolean;
  lastAccessMs: number;
  hitCount: number;
}

export interface EvictionPlan {
  quantize: string[];
  evict: string[];
  projectedBytes: number;
}

export class OnnxKvCacheEvictor {
  constructor(
    private readonly maxBytes: number,
    private readonly quantizeFactor = 0.5,
  ) {
    if (maxBytes <= 0) {
      throw new Error('maxBytes must be positive');
    }
    if (quantizeFactor <= 0 || quantizeFactor >= 1) {
      throw new Error('quantizeFactor must be between 0 and 1');
    }
  }

  plan(blocks: KvCacheBlock[]): EvictionPlan {
    let totalBytes = blocks.reduce((acc, b) => acc + b.sizeBytes, 0);
    const quantize: string[] = [];
    const evict: string[] = [];

    if (totalBytes <= this.maxBytes) {
      return { quantize, evict, projectedBytes: totalBytes };
    }

    // Score ascending: cold blocks first (older + fewer hits)
    const sorted = [...blocks].sort((a, b) => {
      if (a.hitCount !== b.hitCount) return a.hitCount - b.hitCount;
      return a.lastAccessMs - b.lastAccessMs;
    });

    // Pass 1: quantize cold unquantized blocks before evicting
    for (const block of sorted) {
      if (totalBytes <= this.maxBytes) break;
      if (!block.quantized) {
        const saved = Math.floor(block.sizeBytes * (1 - this.quantizeFactor));
        totalBytes -= saved;
        quantize.push(block.blockId);
      }
    }

    // Pass 2: evict coldest blocks if still over budget
    for (const block of sorted) {
      if (totalBytes <= this.maxBytes) break;
      const effectiveSize =
        !block.quantized && quantize.includes(block.blockId)
          ? Math.ceil(block.sizeBytes * this.quantizeFactor)
          : block.sizeBytes;
      totalBytes -= effectiveSize;
      evict.push(block.blockId);
    }

    return {
      quantize: quantize.filter((id) => !evict.includes(id)),
      evict,
      projectedBytes: Math.max(0, totalBytes),
    };
  }
}
