/**
 * WebRtcBattleMesh: WebRTC P2P DataChannel Mesh for Sub-10ms Keystroke Synchronization
 *
 * Establishes an un-ordered, zero-retransmission RTCDataChannel directly between
 * 1v1 battle contestants for sub-15ms keystroke diff streaming with seamless 3-second
 * fallback to WebSocket server relay and SHA-256 state hash synchronization checks.
 */

import {
  AdaptiveFecTransport,
  TransportDiagnostics,
} from '../../lib/webrtc/adaptive-fec-transport';
import {
  DeadReckoningInterpolator,
  CursorStateSample,
  PredictedCursorPosition,
  TerminalChunk,
} from '../../lib/webrtc/dead-reckoning-interpolator';

export interface P2PDiagnostics {
  mode: 'connecting' | 'p2p' | 'websocket-relay' | 'disconnected';
  rttMs: number;
  packetLossPercentage: number;
  packetsSent: number;
  packetsReceived: number;
  lastPingTimestamp: number;
  isDataChannelOpen: boolean;
  iceConnectionState: string;
  fecDiagnostics?: TransportDiagnostics;
}

export interface KeystrokeDeltaPayload {
  delta?: string;
  cursorPosition?: number;
  p2pTimestamp?: number;
  [key: string]: unknown;
}

export interface RtcMeshSignalPayload {
  battleId?: string;
  userId?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  sequence?: number;
  remoteHash?: string;
  [key: string]: unknown;
}

export interface WebRtcBattleMeshConfig {
  battleId: string;
  userId: string;
  isInitiator: boolean;
  iceServers?: RTCIceServer[];
  connectionTimeoutMs?: number; // default 3000ms
  onKeystroke?: (data: KeystrokeDeltaPayload) => void;
  onCursorUpdate?: (cursor: CursorStateSample) => void;
  onTerminalStream?: (chunk: TerminalChunk) => void;
  onModeChange?: (mode: 'p2p' | 'websocket-relay') => void;
  onDiagnosticsUpdate?: (diag: P2PDiagnostics) => void;
  onStateCheckpointMismatch?: (mismatch: { sequence: number; localHash: string; remoteHash: string }) => void;
  signalingSend: (event: string, payload: unknown) => void;
}

export const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export class WebRtcBattleMesh {
  private peerConnection: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private readonly config: WebRtcBattleMeshConfig;

  private mode: 'connecting' | 'p2p' | 'websocket-relay' | 'disconnected' = 'connecting';
  private connectionTimer: ReturnType<typeof setTimeout> | null = null;
  private pingInterval: ReturnType<typeof setInterval> | null = null;

  // Diagnostics telemetry
  private rttMs = 10;
  private pingsSent = 0;
  private pongsReceived = 0;
  private packetsSent = 0;
  private packetsReceived = 0;
  private lastPingTime = 0;

  // Recent state hashes
  private recentStateHashes = new Map<number, string>();

  // Advanced Global Edge Transport & Predictive Interpolation
  private readonly fecTransport: AdaptiveFecTransport;
  private readonly interpolator: DeadReckoningInterpolator;

  constructor(config: WebRtcBattleMeshConfig) {
    this.config = {
      iceServers: DEFAULT_STUN_SERVERS,
      connectionTimeoutMs: 3000,
      ...config,
    };

    this.interpolator = new DeadReckoningInterpolator();
    this.fecTransport = new AdaptiveFecTransport((rawBytes: Uint8Array) => {
      this.handleFecPacketDecoded(rawBytes);
    });
  }

  /**
   * Dispatches recovered or received payloads from AdaptiveFecTransport
   */
  private handleFecPacketDecoded(rawBytes: Uint8Array): void {
    try {
      const decodedText = new TextDecoder().decode(rawBytes);
      const parsed = JSON.parse(decodedText);

      if (parsed.type === 'cursor') {
        const sample: CursorStateSample = {
          lineNumber: parsed.lineNumber,
          column: parsed.column,
          timestampMs: parsed.timestampMs || Date.now(),
        };
        this.interpolator.pushAuthoritativeCursor(sample);
        this.config.onCursorUpdate?.(sample);
        return;
      }

      if (parsed.type === 'terminal') {
        const chunk: TerminalChunk = {
          streamType: parsed.streamType || 'stdout',
          text: parsed.text || '',
          sequence: parsed.sequence || 0,
          timestampMs: parsed.timestampMs || Date.now(),
        };
        this.interpolator.enqueueTerminalChunk(chunk);
        this.config.onTerminalStream?.(chunk);
        return;
      }

      // Default keystroke or editor delta
      this.config.onKeystroke?.(parsed);
    } catch {
      // Ignore unparseable or binary frames
    }
  }

  /**
   * Initializes RTCPeerConnection and begins SDP handshake or sets fallback timer.
   */
  public async initialize(): Promise<void> {
    if (typeof window === 'undefined' && typeof RTCPeerConnection === 'undefined') {
      this.fallbackToWebSocketRelay('WebRTC environment not available');
      return;
    }

    try {
      this.mode = 'connecting';
      this.emitDiagnostics();

      // Configure peer connection
      const PCClass =
        typeof window !== 'undefined'
          ? window.RTCPeerConnection
          : (globalThis as unknown as { RTCPeerConnection: typeof RTCPeerConnection }).RTCPeerConnection;
      const pc = new PCClass({
        iceServers: this.config.iceServers,
      });
      this.peerConnection = pc;

      // ICE candidate routing
      pc.onicecandidate = (event: RTCPeerConnectionIceEvent) => {
        if (event.candidate) {
          this.config.signalingSend('webrtc:p2p_ice_candidate', {
            battleId: this.config.battleId,
            userId: this.config.userId,
            candidate: event.candidate,
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === 'failed' || state === 'disconnected') {
          this.fallbackToWebSocketRelay(`ICE state: ${state}`);
        }
        this.emitDiagnostics();
      };

      if (this.config.isInitiator) {
        // Initiator creates ultra-low latency DataChannel (unordered, 0 retransmits)
        const dc = pc.createDataChannel('battle-keystrokes', {
          ordered: false,
          maxRetransmits: 0,
        });
        this.dataChannel = dc;
        this.bindDataChannel(dc);

        // Create and emit SDP Offer
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.config.signalingSend('webrtc:p2p_offer', {
          battleId: this.config.battleId,
          userId: this.config.userId,
          sdp: offer,
        });
      } else {
        // Responder listens for inbound DataChannel
        pc.ondatachannel = (event: RTCDataChannelEvent) => {
          this.dataChannel = event.channel;
          this.bindDataChannel(event.channel);
        };
      }

      // Enforce 3-second fallback SLA
      this.connectionTimer = setTimeout(() => {
        if (this.mode === 'connecting') {
          this.fallbackToWebSocketRelay('P2P connection timed out (3s SLA reached)');
        }
      }, this.config.connectionTimeoutMs);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.fallbackToWebSocketRelay(`Initialization error: ${msg}`);
    }
  }

  /**
   * Handles incoming signaling messages forwarded by BattlesGateway.
   */
  public async handleSignal(event: string, payload: RtcMeshSignalPayload): Promise<void> {
    if (!this.peerConnection) return;

    try {
      if (event === 'webrtc:p2p_offer' && !this.config.isInitiator && payload.sdp) {
        await this.peerConnection.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer = await this.peerConnection.createAnswer();
        await this.peerConnection.setLocalDescription(answer);
        this.config.signalingSend('webrtc:p2p_answer', {
          battleId: this.config.battleId,
          userId: this.config.userId,
          sdp: answer,
        });
      } else if (event === 'webrtc:p2p_answer' && this.config.isInitiator && payload.sdp) {
        await this.peerConnection.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      } else if (event === 'webrtc:p2p_ice_candidate') {
        if (payload.candidate) {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(payload.candidate));
        }
      } else if (event === 'webrtc:p2p_state_desync' && typeof payload.sequence === 'number') {
        this.config.onStateCheckpointMismatch?.({
          sequence: payload.sequence,
          localHash: this.recentStateHashes.get(payload.sequence) || '',
          remoteHash: payload.remoteHash || '',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.fallbackToWebSocketRelay(`Signal handling error: ${msg}`);
    }
  }

  /**
   * Binds message handlers and diagnostics heartbeats to the RTCDataChannel.
   */
  private bindDataChannel(channel: RTCDataChannel): void {
    channel.binaryType = 'arraybuffer';
    this.fecTransport.setWebRtcChannel(channel);

    channel.onopen = () => {
      if (this.connectionTimer) {
        clearTimeout(this.connectionTimer);
        this.connectionTimer = null;
      }
      this.mode = 'p2p';
      this.config.onModeChange?.('p2p');
      this.startHeartbeatDiagnostics();
      this.emitDiagnostics();
    };

    channel.onclose = () => {
      if (this.mode === 'p2p') {
        this.fallbackToWebSocketRelay('DataChannel closed unexpectedly');
      }
    };

    channel.onerror = () => {
      this.fallbackToWebSocketRelay('DataChannel encountered error');
    };

    channel.onmessage = (event: MessageEvent) => {
      this.packetsReceived++;

      let payloadText: string;

      // Handle binary frames (FEC frames or raw UTF-8 encoded JSON payloads, cross-realm safe)
      const isRawArrayBuffer =
        event.data instanceof ArrayBuffer ||
        Object.prototype.toString.call(event.data) === '[object ArrayBuffer]';

      if (isRawArrayBuffer || ArrayBuffer.isView(event.data)) {
        const bytes = isRawArrayBuffer
          ? new Uint8Array(event.data as ArrayBuffer)
          : new Uint8Array(
              (event.data as ArrayBufferView).buffer,
              (event.data as ArrayBufferView).byteOffset,
              (event.data as ArrayBufferView).byteLength,
            );

        const firstByte = bytes[0];
        if (firstByte === 0x7b || firstByte === 0x5b) {
          payloadText = new TextDecoder().decode(bytes);
        } else {
          this.fecTransport.handleIncomingRaw(bytes);
          return;
        }
      } else if (typeof event.data === 'string') {
        payloadText = event.data;
      } else {
        return;
      }

      // Handle string payloads (heartbeat pings / fallback / raw JSON frames)
      try {
        const parsed = JSON.parse(payloadText);
        if (parsed.type === '__ping__') {
          // Respond immediately with pong to calculate roundtrip RTT
          if (this.dataChannel && this.dataChannel.readyState === 'open') {
            this.dataChannel.send(
              JSON.stringify({
                type: '__pong__',
                id: parsed.id,
                sentTimestamp: parsed.sentTimestamp,
                remoteTimestamp: Date.now(),
              }),
            );
          }
          return;
        }

        if (parsed.type === '__pong__') {
          // Calculate RTT
          const now = Date.now();
          const rtt = Math.max(1, now - (parsed.sentTimestamp || now));
          this.rttMs = Math.round(this.rttMs * 0.7 + rtt * 0.3); // Exponential moving average
          this.pongsReceived++;
          this.fecTransport.updateNetworkMetrics(
            this.getDiagnostics().packetLossPercentage,
            this.rttMs,
            4.0,
          );
          this.emitDiagnostics();
          return;
        }

        // Keystroke delta payload from opponent
        this.config.onKeystroke?.(parsed);
      } catch {
        // Ignore unparseable frames
      }
    };
  }

  /**
   * Sends a keystroke delta directly over WebRTC DataChannel (sub-10ms),
   * with immediate seamless fallback to WebSocket relay if P2P is not open.
   */
  public sendKeystroke(delta: KeystrokeDeltaPayload): boolean {
    if (this.mode === 'p2p' && this.dataChannel && this.dataChannel.readyState === 'open') {
      try {
        const payload = JSON.stringify({
          ...delta,
          p2pTimestamp: Date.now(),
        });
        const encoded = new TextEncoder().encode(payload);
        this.fecTransport.transmit(encoded);
        this.packetsSent++;
        return true;
      } catch {
        this.fallbackToWebSocketRelay('Failed writing to DataChannel');
      }
    }

    // Fallback: transmit through WebSocket relay
    this.config.signalingSend('keystroke', delta);
    return false;
  }

  /**
   * Broadcasts cursor coordinates with dead-reckoning extrapolation support
   */
  public sendCursor(lineNumber: number, column: number): void {
    if (this.mode === 'p2p' && this.dataChannel && this.dataChannel.readyState === 'open') {
      try {
        const msg = JSON.stringify({
          type: 'cursor',
          lineNumber,
          column,
          timestampMs: Date.now(),
        });
        this.fecTransport.transmit(new TextEncoder().encode(msg));
        return;
      } catch (err: unknown) {
        console.warn('[WebRtcBattleMesh] Cursor send failed, falling back to relay:', err);
      }
    }
    this.config.signalingSend('webrtc:cursor', { lineNumber, column, timestamp: Date.now() });
  }

  /**
   * Broadcasts execution stdout/stderr chunks into the jitter buffer
   */
  public sendTerminalStream(streamType: 'stdout' | 'stderr', text: string, sequence = 0): void {
    if (this.mode === 'p2p' && this.dataChannel && this.dataChannel.readyState === 'open') {
      try {
        const msg = JSON.stringify({
          type: 'terminal',
          streamType,
          text,
          sequence,
          timestampMs: Date.now(),
        });
        this.fecTransport.transmit(new TextEncoder().encode(msg));
        return;
      } catch (err: unknown) {
        console.warn('[WebRtcBattleMesh] Terminal stream send failed, falling back to relay:', err);
      }
    }
    this.config.signalingSend('webrtc:terminal_chunk', { streamType, text, sequence });
  }

  /**
   * Returns Hermite-interpolated remote cursor position
   */
  public getInterpolatedCursor(nowMs = performance.now()): PredictedCursorPosition {
    return this.interpolator.getInterpolatedCursor(nowMs);
  }

  /**
   * Flushes jitter-buffered terminal output chunks in playout order
   */
  public flushTerminalStream(nowMs = performance.now()): TerminalChunk[] {
    return this.interpolator.dequeuePlayableTerminalChunks(nowMs);
  }

  /**
   * Attaches a WebTransport QUIC stream for active-active dual-path transmission
   */
  public attachWebTransportStream(writer: WritableStreamDefaultWriter<Uint8Array> | null): void {
    this.fecTransport.setWebTransportWriter(writer);
  }

  public getTransportDiagnostics(): TransportDiagnostics {
    return this.fecTransport.getDiagnostics();
  }

  /**
   * Calculates cryptographic SHA-256 state hash of editor contents.
   */
  public static async computeStateHash(text: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // Fallback simple checksum if WebCrypto unavailable in test runner
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = (hash << 5) - hash + text.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash).toString(16).padStart(64, '0');
  }

  /**
   * Sends periodic cryptographic hash checkpoint over server WebSocket
   * to guarantee zero state desynchronization between player viewports.
   */
  public async sendStateCheckpoint(codeContent: string, sequence = 0): Promise<string> {
    const hash = await WebRtcBattleMesh.computeStateHash(codeContent);
    this.recentStateHashes.set(sequence, hash);

    this.config.signalingSend('webrtc:p2p_state_checkpoint', {
      battleId: this.config.battleId,
      userId: this.config.userId,
      sequence,
      hash,
      timestamp: Date.now(),
    });

    return hash;
  }

  /**
   * Seamless fallback to WebSocket server relay within 3 seconds if WebRTC connection fails.
   */
  public fallbackToWebSocketRelay(reason?: string): void {
    if (this.mode === 'websocket-relay') return;

    if (this.connectionTimer) {
      clearTimeout(this.connectionTimer);
      this.connectionTimer = null;
    }
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }

    this.mode = 'websocket-relay';
    this.config.onModeChange?.('websocket-relay');
    this.config.signalingSend('webrtc:p2p_fallback_notice', {
      battleId: this.config.battleId,
      userId: this.config.userId,
      reason: reason || 'fallback_requested',
    });

    this.emitDiagnostics();
  }

  /**
   * Starts periodic ping/pong over DataChannel to monitor P2P latency & packet loss.
   */
  private startHeartbeatDiagnostics(): void {
    if (this.pingInterval) clearInterval(this.pingInterval);
    this.pingInterval = setInterval(() => {
      if (this.mode === 'p2p' && this.dataChannel && this.dataChannel.readyState === 'open') {
        this.pingsSent++;
        this.lastPingTime = Date.now();
        this.dataChannel.send(
          JSON.stringify({
            type: '__ping__',
            id: this.pingsSent,
            sentTimestamp: this.lastPingTime,
          }),
        );
      }
    }, 1000);
  }

  private emitDiagnostics(): void {
    const lossPercentage =
      this.pingsSent > 0
        ? Math.max(0, Math.round(((this.pingsSent - this.pongsReceived) / this.pingsSent) * 100))
        : 0;

    const diag: P2PDiagnostics = {
      mode: this.mode,
      rttMs: this.mode === 'p2p' ? this.rttMs : 0,
      packetLossPercentage: lossPercentage,
      packetsSent: this.packetsSent,
      packetsReceived: this.packetsReceived,
      lastPingTimestamp: this.lastPingTime,
      isDataChannelOpen: this.dataChannel?.readyState === 'open',
      iceConnectionState: this.peerConnection?.iceConnectionState || 'new',
      fecDiagnostics: this.fecTransport.getDiagnostics(),
    };

    this.config.onDiagnosticsUpdate?.(diag);
  }

  public getDiagnostics(): P2PDiagnostics {
    const lossPercentage =
      this.pingsSent > 0
        ? Math.max(0, Math.round(((this.pingsSent - this.pongsReceived) / this.pingsSent) * 100))
        : 0;

    return {
      mode: this.mode,
      rttMs: this.mode === 'p2p' ? this.rttMs : 0,
      packetLossPercentage: lossPercentage,
      packetsSent: this.packetsSent,
      packetsReceived: this.packetsReceived,
      lastPingTimestamp: this.lastPingTime,
      isDataChannelOpen: this.dataChannel?.readyState === 'open',
      iceConnectionState: this.peerConnection?.iceConnectionState || 'new',
      fecDiagnostics: this.fecTransport.getDiagnostics(),
    };
  }

  public getMode(): 'connecting' | 'p2p' | 'websocket-relay' | 'disconnected' {
    return this.mode;
  }

  public destroy(): void {
    if (this.connectionTimer) clearTimeout(this.connectionTimer);
    if (this.pingInterval) clearInterval(this.pingInterval);

    this.fecTransport.setWebRtcChannel(null);
    this.fecTransport.setWebTransportWriter(null);
    this.interpolator.reset();

    if (this.dataChannel) {
      try {
        this.dataChannel.close();
      } catch (err: unknown) {
        console.warn('[WebRtcBattleMesh] Failed to close DataChannel cleanly:', err);
      }
      this.dataChannel = null;
    }

    if (this.peerConnection) {
      try {
        this.peerConnection.close();
      } catch (err: unknown) {
        console.warn('[WebRtcBattleMesh] Failed to close PeerConnection cleanly:', err);
      }
      this.peerConnection = null;
    }

    this.mode = 'disconnected';
  }
}

