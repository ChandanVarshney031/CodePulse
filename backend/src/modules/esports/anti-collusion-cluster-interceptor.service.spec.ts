import { AntiCollusionClusterInterceptorService } from './anti-collusion-cluster-interceptor.service';

describe('AntiCollusionClusterInterceptorService (#7959)', () => {
  const service = new AntiCollusionClusterInterceptorService();

  it('blocks matchups with identical IP address or hardware hash', () => {
    expect(
      service.validateMatchup(
        { playerId: 'p1', ipAddress: '10.0.0.1', hardwareHash: 'hw-1' },
        { playerId: 'p2', ipAddress: '10.0.0.1', hardwareHash: 'hw-2' },
      ),
    ).toEqual({ allowed: false, violationReason: 'SHARED_IP_SUBNET' });

    expect(
      service.validateMatchup(
        { playerId: 'p1', ipAddress: '10.0.0.1', hardwareHash: 'hw-shared' },
        { playerId: 'p2', ipAddress: '10.0.0.2', hardwareHash: 'hw-shared' },
      ),
    ).toEqual({ allowed: false, violationReason: 'SHARED_HARDWARE_FINGERPRINT' });
  });

  it('allows matchups with distinct IP addresses and hardware hashes', () => {
    expect(
      service.validateMatchup(
        { playerId: 'p1', ipAddress: '10.0.0.1', hardwareHash: 'hw-1' },
        { playerId: 'p2', ipAddress: '10.0.0.2', hardwareHash: 'hw-2' },
      ),
    ).toEqual({ allowed: true });
  });
});
