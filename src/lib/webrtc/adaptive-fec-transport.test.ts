import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdaptiveFecTransport } from './adaptive-fec-transport';
import { WebTransportClient } from '@/services/webtransport-client';

describe('AdaptiveFecTransport & WebTransportClient error recovery', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('scales FEC redundancy and diagnostics with rttMs and jitterMs', () => {
    const transport = new AdaptiveFecTransport();
    transport.updateNetworkMetrics(1.0, 20, 2);
    expect(transport.getDiagnostics()).toMatchObject({
      averageRttMs: 20,
      jitterMs: 2,
      currentFecRatioPct: 12.5,
    });

    // High RTT + jitter triggers latency penalty -> fecGroupSize 4 (25% redundancy)
    transport.updateNetworkMetrics(1.0, 300, 40);
    expect(transport.getDiagnostics()).toMatchObject({
      averageRttMs: 300,
      jitterMs: 40,
      currentFecRatioPct: 25,
    });
  });

  it('reports WebRTC and WebTransport send failures without crashing', async () => {
    const onError = vi.fn();
    const transport = new AdaptiveFecTransport(undefined, onError);

    const brokenChannel = {
      readyState: 'open',
      send: vi.fn(() => {
        throw new Error('datachannel buffer full');
      }),
      onmessage: null,
    } as unknown as RTCDataChannel;

    const brokenWriter = {
      write: vi.fn(() => Promise.reject(new Error('quic stream reset'))),
    } as unknown as WritableStreamDefaultWriter<Uint8Array>;

    transport.setWebRtcChannel(brokenChannel);
    transport.setWebTransportWriter(brokenWriter);
    transport.transmit(new Uint8Array([1, 2, 3]));

    await Promise.resolve();
    expect(onError).toHaveBeenCalledWith('webrtc', expect.objectContaining({ message: 'datachannel buffer full' }));
    expect(onError).toHaveBeenCalledWith('webtransport', expect.objectContaining({ message: 'quic stream reset' }));
  });

  it('notifies onError and returns false when WebTransport connect fails', async () => {
    const onError = vi.fn();
    const mockWT = vi.fn(function () {
      return {
        ready: Promise.reject(new Error('QUIC handshake rejected')),
      };
    });
    vi.stubGlobal('window', { WebTransport: mockWT });

    const client = new WebTransportClient('https://localhost:4433/wt', undefined, onError);
    const connected = await client.connect();

    expect(connected).toBe(false);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'QUIC handshake rejected' }));
    vi.unstubAllGlobals();
  });
});
