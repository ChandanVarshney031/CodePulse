import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WebRtcBattleMesh } from './webrtc-battle-mesh';

// Mock WebRTC browser primitives
class MockRTCDataChannel {
  public label: string;
  public ordered: boolean;
  public maxRetransmits: number;
  public readyState: 'connecting' | 'open' | 'closing' | 'closed' = 'connecting';
  public onopen: (() => void) | null = null;
  public onclose: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  public onmessage: ((event: { data: string | ArrayBuffer | ArrayBufferView }) => void) | null = null;
  public sentData: Array<string | ArrayBuffer | ArrayBufferView> = [];

  constructor(label: string, options: { ordered?: boolean; maxRetransmits?: number }) {
    this.label = label;
    this.ordered = options.ordered ?? true;
    this.maxRetransmits = options.maxRetransmits ?? 0;
  }

  send(data: string | ArrayBuffer | ArrayBufferView) {
    this.sentData.push(data);
  }

  close() {
    this.readyState = 'closed';
    this.onclose?.();
  }

  simulateOpen() {
    this.readyState = 'open';
    this.onopen?.();
  }

  simulateMessage(msg: string | ArrayBuffer | ArrayBufferView | Record<string, unknown>) {
    const isArrayBuf =
      msg instanceof ArrayBuffer ||
      Object.prototype.toString.call(msg) === '[object ArrayBuffer]';
    const data =
      typeof msg === 'string' || isArrayBuf || ArrayBuffer.isView(msg)
        ? msg
        : JSON.stringify(msg);
    this.onmessage?.({ data });
  }
}

function decodeChannelPayload(frame: string | ArrayBuffer | ArrayBufferView): Record<string, unknown> {
  if (typeof frame === 'string') {
    return JSON.parse(frame);
  }
  const isArrayBuf =
    frame instanceof ArrayBuffer ||
    Object.prototype.toString.call(frame) === '[object ArrayBuffer]';
  const bytes = isArrayBuf
    ? new Uint8Array(frame as ArrayBuffer)
    : new Uint8Array(
        (frame as ArrayBufferView).buffer,
        (frame as ArrayBufferView).byteOffset,
        (frame as ArrayBufferView).byteLength,
      );
  // Raw JSON starts with '{' (0x7b) or '[' (0x5b); otherwise skip 18-byte FEC header
  const jsonBytes = bytes[0] === 0x7b || bytes[0] === 0x5b ? bytes : bytes.subarray(18);
  return JSON.parse(new TextDecoder().decode(jsonBytes));
}

class MockRTCPeerConnection {
  public iceConnectionState: RTCIceConnectionState = 'new';
  public onicecandidate: ((event: { candidate: RTCIceCandidateInit | null }) => void) | null = null;
  public oniceconnectionstatechange: (() => void) | null = null;
  public ondatachannel: ((event: { channel: MockRTCDataChannel }) => void) | null = null;
  public localDescription: RTCSessionDescriptionInit | null = null;
  public remoteDescription: RTCSessionDescriptionInit | null = null;
  public dataChannels: MockRTCDataChannel[] = [];

  createDataChannel(label: string, options: { ordered?: boolean; maxRetransmits?: number }) {
    const channel = new MockRTCDataChannel(label, options);
    this.dataChannels.push(channel);
    return channel;
  }

  async createOffer() {
    return { type: 'offer', sdp: 'v=0\r\no=mock 1 1 IN IP4 127.0.0.1\r\n' };
  }

  async createAnswer() {
    return { type: 'answer', sdp: 'v=0\r\no=mock 2 2 IN IP4 127.0.0.1\r\n' };
  }

  async setLocalDescription(desc: RTCSessionDescriptionInit) {
    this.localDescription = desc;
  }

  async setRemoteDescription(desc: RTCSessionDescriptionInit) {
    this.remoteDescription = desc;
  }

  async addIceCandidate() {}

  close() {
    this.iceConnectionState = 'closed';
  }
}

describe('WebRtcBattleMesh (#529)', () => {
  let originalRTCPeerConnection: typeof RTCPeerConnection | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    const globalRtc = globalThis as unknown as {
      RTCPeerConnection?: typeof RTCPeerConnection;
      RTCSessionDescription?: unknown;
      RTCIceCandidate?: unknown;
    };
    originalRTCPeerConnection = globalRtc.RTCPeerConnection;
    globalRtc.RTCPeerConnection = MockRTCPeerConnection as unknown as typeof RTCPeerConnection;
    globalRtc.RTCSessionDescription = function (desc: RTCSessionDescriptionInit) {
      return desc;
    };
    globalRtc.RTCIceCandidate = function (cand: RTCIceCandidateInit) {
      return cand;
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    (globalThis as unknown as { RTCPeerConnection?: typeof RTCPeerConnection }).RTCPeerConnection =
      originalRTCPeerConnection;
  });

  describe('1. Signaling & RTCDataChannel Configuration', () => {
    it('initiator establishes RTCDataChannel with ordered: false and maxRetransmits: 0', async () => {
      const signalingSend = vi.fn();
      const mesh = new WebRtcBattleMesh({
        battleId: 'battle-p2p-101',
        userId: 'user-initiator',
        isInitiator: true,
        signalingSend,
      });

      await mesh.initialize();

      // Verified signaling sent SDP Offer
      expect(signalingSend).toHaveBeenCalledWith(
        'webrtc:p2p_offer',
        expect.objectContaining({
          battleId: 'battle-p2p-101',
          userId: 'user-initiator',
          sdp: expect.objectContaining({ type: 'offer' }),
        }),
      );

      // Access mock peer connection
      const pc = (mesh as unknown as { peerConnection: MockRTCPeerConnection }).peerConnection;
      expect(pc.dataChannels).toHaveLength(1);
      const dc = pc.dataChannels[0];

      // Acceptance Criteria: ordered: false, maxRetransmits: 0 for minimal latency
      expect(dc.label).toBe('battle-keystrokes');
      expect(dc.ordered).toBe(false);
      expect(dc.maxRetransmits).toBe(0);

      mesh.destroy();
    });

    it('responder handles SDP offer and emits SDP answer', async () => {
      const signalingSend = vi.fn();
      const mesh = new WebRtcBattleMesh({
        battleId: 'battle-p2p-102',
        userId: 'user-responder',
        isInitiator: false,
        signalingSend,
      });

      await mesh.initialize();

      // Simulate incoming offer from initiator
      await mesh.handleSignal('webrtc:p2p_offer', {
        battleId: 'battle-p2p-102',
        sdp: { type: 'offer', sdp: 'mock-offer' },
      });

      expect(signalingSend).toHaveBeenCalledWith(
        'webrtc:p2p_answer',
        expect.objectContaining({
          battleId: 'battle-p2p-102',
          userId: 'user-responder',
          sdp: expect.objectContaining({ type: 'answer' }),
        }),
      );

      mesh.destroy();
    });
  });

  describe('2. Sub-15ms Keystroke Synchronization', () => {
    it('delivers keystrokes directly over RTCDataChannel when open', async () => {
      const signalingSend = vi.fn();
      const onKeystroke = vi.fn();

      const mesh = new WebRtcBattleMesh({
        battleId: 'battle-p2p-103',
        userId: 'user-p2p-1',
        isInitiator: true,
        signalingSend,
        onKeystroke,
      });

      await mesh.initialize();
      const pc = (mesh as unknown as { peerConnection: MockRTCPeerConnection }).peerConnection;
      const dc = pc.dataChannels[0];
      dc.simulateOpen();

      expect(mesh.getMode()).toBe('p2p');

      const keystroke = { delta: 'const x = 10;', cursorPosition: 14 };
      const sentDirect = mesh.sendKeystroke(keystroke);

      expect(sentDirect).toBe(true);
      expect(dc.sentData).toHaveLength(1);
      const parsed = decodeChannelPayload(dc.sentData[0]);
      expect(parsed.delta).toBe('const x = 10;');
      expect(parsed.cursorPosition).toBe(14);
      expect(parsed.p2pTimestamp).toBeDefined();

      // Verify onmessage decodes binary FEC frames as well as UTF-8 ArrayBuffer JSON payloads
      dc.simulateMessage(dc.sentData[0]);
      expect(onKeystroke).toHaveBeenCalledWith(
        expect.objectContaining({ delta: 'const x = 10;', cursorPosition: 14 }),
      );

      const rawBinaryJson = new TextEncoder().encode(
        JSON.stringify({ delta: 'let y = 2;', cursorPosition: 10 }),
      ).buffer;
      dc.simulateMessage(rawBinaryJson);
      expect(onKeystroke).toHaveBeenCalledWith(
        expect.objectContaining({ delta: 'let y = 2;', cursorPosition: 10 }),
      );

      // WebSocket relay should NOT have been invoked
      expect(signalingSend).not.toHaveBeenCalledWith('keystroke', expect.anything());

      mesh.destroy();
    });

    it('measures sub-15ms RTT round-trip ping latency', async () => {
      const mesh = new WebRtcBattleMesh({
        battleId: 'battle-p2p-104',
        userId: 'user-p2p-2',
        isInitiator: true,
        signalingSend: vi.fn(),
      });

      await mesh.initialize();
      const pc = (mesh as unknown as { peerConnection: MockRTCPeerConnection }).peerConnection;
      const dc = pc.dataChannels[0];
      dc.simulateOpen();

      // Trigger ping interval
      vi.advanceTimersByTime(1100);

      // Verify ping message sent over DataChannel
      const pingMsg = dc.sentData.find(
        (d): d is string => typeof d === 'string' && d.includes('__ping__'),
      );
      expect(pingMsg).toBeDefined();

      // Simulate pong return with 12ms latency
      const pingParsed = JSON.parse(pingMsg!);
      const simulatedNow = pingParsed.sentTimestamp + 12;
      vi.setSystemTime(simulatedNow);

      dc.simulateMessage({
        type: '__pong__',
        id: pingParsed.id,
        sentTimestamp: pingParsed.sentTimestamp,
      });

      const diag = mesh.getDiagnostics();
      expect(diag.rttMs).toBeLessThanOrEqual(15);
      expect(diag.isDataChannelOpen).toBe(true);

      mesh.destroy();
    });
  });

  describe('3. Seamless 3-Second Fallback to WebSocket Relay', () => {
    it('seamlessly falls back to WebSocket relay if P2P connection fails within 3 seconds', async () => {
      const onModeChange = vi.fn();
      const signalingSend = vi.fn();

      const mesh = new WebRtcBattleMesh({
        battleId: 'battle-p2p-105',
        userId: 'user-strict-nat',
        isInitiator: true,
        connectionTimeoutMs: 3000,
        signalingSend,
        onModeChange,
      });

      await mesh.initialize();
      expect(mesh.getMode()).toBe('connecting');

      // Advance time by 3 seconds (strict NAT prevents ICE candidate completion)
      vi.advanceTimersByTime(3001);

      expect(mesh.getMode()).toBe('websocket-relay');
      expect(onModeChange).toHaveBeenCalledWith('websocket-relay');
      expect(signalingSend).toHaveBeenCalledWith(
        'webrtc:p2p_fallback_notice',
        expect.objectContaining({
          battleId: 'battle-p2p-105',
          reason: expect.stringContaining('3s SLA'),
        }),
      );

      // Keystrokes during fallback MUST route through WebSocket relay without dropping
      const keystroke = { delta: 'function add() {}' };
      const sentDirect = mesh.sendKeystroke(keystroke);

      expect(sentDirect).toBe(false);
      expect(signalingSend).toHaveBeenCalledWith('keystroke', keystroke);

      mesh.destroy();
    });
  });

  describe('4. Cryptographic SHA-256 State Checkpoints (Zero Desynchronization)', () => {
    it('computes and transmits SHA-256 state hash checkpoints', async () => {
      const signalingSend = vi.fn();
      const mesh = new WebRtcBattleMesh({
        battleId: 'battle-p2p-106',
        userId: 'user-authoritative',
        isInitiator: true,
        signalingSend,
      });

      const code = 'function solve(nums) { return nums.sort(); }';
      const hash = await mesh.sendStateCheckpoint(code, 40);

      expect(hash).toHaveLength(64); // Valid SHA-256 64-char hex
      expect(signalingSend).toHaveBeenCalledWith(
        'webrtc:p2p_state_checkpoint',
        expect.objectContaining({
          battleId: 'battle-p2p-106',
          userId: 'user-authoritative',
          sequence: 40,
          hash,
        }),
      );

      mesh.destroy();
    });

    it('triggers mismatch callback when state desynchronization occurs', async () => {
      const onMismatch = vi.fn();
      const mesh = new WebRtcBattleMesh({
        battleId: 'battle-p2p-107',
        userId: 'user-desync-test',
        isInitiator: true,
        signalingSend: vi.fn(),
        onStateCheckpointMismatch: onMismatch,
      });

      await mesh.initialize();
      await mesh.sendStateCheckpoint('local code', 10);

      // Simulate desync notification from gateway
      await mesh.handleSignal('webrtc:p2p_state_desync', {
        sequence: 10,
        remoteHash: 'remote-divergent-hash-value-123',
      });

      expect(onMismatch).toHaveBeenCalledWith(
        expect.objectContaining({
          sequence: 10,
          remoteHash: 'remote-divergent-hash-value-123',
        }),
      );

      mesh.destroy();
    });
  });
});

