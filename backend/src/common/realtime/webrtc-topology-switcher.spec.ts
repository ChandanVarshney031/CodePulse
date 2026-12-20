import { WebRtcTopologySwitcher } from './webrtc-topology-switcher';

describe('WebRtcTopologySwitcher', () => {
  const switcher = new WebRtcTopologySwitcher();

  it('switches between p2p-mesh, hybrid, and sfu-star based on mesh metrics', () => {
    expect(switcher.selectTopology({ peerCount: 3, avgRttMs: 40, packetLossRate: 0.01 })).toBe('p2p-mesh');
    expect(switcher.selectTopology({ peerCount: 6, avgRttMs: 120, packetLossRate: 0.03 })).toBe('hybrid');
    expect(switcher.selectTopology({ peerCount: 12, avgRttMs: 90, packetLossRate: 0.02 })).toBe('sfu-star');
  });
});
