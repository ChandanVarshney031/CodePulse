export type MeshTopology = 'p2p-mesh' | 'sfu-star' | 'hybrid';

export interface TopologyMetrics {
  peerCount: number;
  avgRttMs: number;
  packetLossRate: number;
}

export class WebRtcTopologySwitcher {
  selectTopology(metrics: TopologyMetrics, current?: MeshTopology): MeshTopology {
    if (metrics.peerCount <= 4 && metrics.packetLossRate < 0.05 && metrics.avgRttMs < 150) {
      return 'p2p-mesh';
    }
    if (metrics.peerCount > 8 || metrics.packetLossRate >= 0.1 || metrics.avgRttMs >= 250) {
      return 'sfu-star';
    }
    if (current === 'sfu-star' && metrics.peerCount > 6) {
      return 'sfu-star';
    }
    return 'hybrid';
  }
}
