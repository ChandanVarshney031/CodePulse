import { K8sLeaseLeaderElection } from './k8s-lease-election';

describe('K8sLeaseLeaderElection', () => {
  it('allows single leader renewal and takeover only after lease expiration', () => {
    const election = new K8sLeaseLeaderElection();
    expect(election.tryAcquireOrRenew('runner-op', 'pod-a', 5000, 1000).isLeader).toBe(true);
    expect(election.tryAcquireOrRenew('runner-op', 'pod-b', 5000, 3000).isLeader).toBe(false);
    expect(election.tryAcquireOrRenew('runner-op', 'pod-a', 5000, 4000).isLeader).toBe(true);
    expect(election.tryAcquireOrRenew('runner-op', 'pod-b', 5000, 9500).isLeader).toBe(true);
  });
});
