/**
 * Adaptive Forward Error Correction (FEC) & Dual-Path WebTransport/WebRTC Multiplexer
 *
 * Implements XOR-based adaptive parity block generation to recover lost packets
 * with zero-RTT latency and handles concurrent transmission across WebRTC DataChannels
 * and WebTransport over HTTP/3 with O(1) frame deduplication.
 */

export interface FecPacketHeader {
  seq: number;
  groupId: number;
  isParity: boolean;
  groupSize: number;
  timestampMs: number;
}

export interface FecEncodedBlock {
  header: FecPacketHeader;
  data: Uint8Array;
}

export interface TransportDiagnostics {
  primaryPathActive: boolean;
  secondaryPathActive: boolean;
  dualPathEnabled: boolean;
  packetLossPct: number;
  currentFecRatioPct: number;
  packetsRecoveredByFec: number;
  duplicatePacketsDropped: number;
  averageRttMs: number;
  jitterMs: number;
}

export class AdaptiveFecTransport {
  private seqCounter = 0;
  private groupIdCounter = 0;

  // Active FEC parameters
  private currentPacketLossPct = 1.5;
  private currentRttMs = 24;
  private currentJitterMs = 3.2;
  private fecGroupSize = 4; // 1 parity per 4 packets by default

  // Packet buffering for parity generation & recovery
  private activeGroupData: Uint8Array[] = [];
  private activeGroupHeaders: FecPacketHeader[] = [];

  // Deduplication sliding window (last 1024 sequence numbers)
  private readonly receivedSeqSet = new Set<number>();
  private readonly recoveryBuffer = new Map<number, { dataPackets: Map<number, Uint8Array>; parityPacket?: Uint8Array; groupSize: number }>();

  // Diagnostic counters
  private packetsRecovered = 0;
  private duplicatesDropped = 0;
  private totalSent = 0;
  private totalReceived = 0;

  // Dual-path interfaces
  private webRtcDataChannel: RTCDataChannel | null = null;
  private webTransportStream: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private isDualPathEnabled = true;

  private onPacketReceivedCallback?: (data: Uint8Array) => void;
  private onTransportErrorCallback?: (channel: 'webrtc' | 'webtransport', error: Error) => void;

  constructor(
    onPacketReceived?: (data: Uint8Array) => void,
    onTransportError?: (channel: 'webrtc' | 'webtransport', error: Error) => void,
  ) {
    this.onPacketReceivedCallback = onPacketReceived;
    this.onTransportErrorCallback = onTransportError;
  }

  public setWebRtcChannel(channel: RTCDataChannel | null): void {
    this.webRtcDataChannel = channel;
    if (channel) {
      channel.onmessage = (ev) => this.handleIncomingRaw(new Uint8Array(ev.data));
    }
  }

  public setWebTransportWriter(writer: WritableStreamDefaultWriter<Uint8Array> | null): void {
    this.webTransportStream = writer;
  }

  public setDualPath(enabled: boolean): void {
    this.isDualPathEnabled = enabled;
  }

  /**
   * Updates network telemetry to dynamically adjust FEC redundancy ratio
   */
  public updateNetworkMetrics(packetLossPct: number, rttMs: number, jitterMs: number): void {
    this.currentPacketLossPct = packetLossPct;
    this.currentRttMs = rttMs;
    this.currentJitterMs = jitterMs;

    // Incorporate RTT & jitter instability into effective redundancy pressure
    const latencyPenalty = (rttMs > 250 ? 2.0 : 0) + (jitterMs > 25 ? 2.0 : 0);
    const effectiveLossPct = packetLossPct + latencyPenalty;

    // Dynamically adjust FEC Group Size based on network loss & jitter/RTT
    if (effectiveLossPct < 2.0) {
      this.fecGroupSize = 8; // 12.5% redundancy
    } else if (effectiveLossPct < 6.0) {
      this.fecGroupSize = 4; // 25% redundancy
    } else if (effectiveLossPct < 15.0) {
      this.fecGroupSize = 2; // 50% redundancy
    } else {
      this.fecGroupSize = 1; // 100% duplicate parity for extreme packet loss
    }
  }

  /**
   * Encodes payload and yields transmission frames plus adaptive parity frames
   */
  public transmit(payload: Uint8Array): void {
    this.seqCounter++;
    this.totalSent++;

    const header: FecPacketHeader = {
      seq: this.seqCounter,
      groupId: this.groupIdCounter,
      isParity: false,
      groupSize: this.fecGroupSize,
      timestampMs: Date.now(),
    };

    const encodedFrame = this.serializeFrame(header, payload);

    // Send across active transport paths
    this.dispatchDualPath(encodedFrame);

    this.activeGroupData.push(payload);
    this.activeGroupHeaders.push(header);

    // If group complete, synthesize XOR parity block
    if (this.activeGroupData.length >= this.fecGroupSize) {
      const parityData = this.generateXorParity(this.activeGroupData);
      const parityHeader: FecPacketHeader = {
        seq: ++this.seqCounter,
        groupId: this.groupIdCounter,
        isParity: true,
        groupSize: this.fecGroupSize,
        timestampMs: Date.now(),
      };

      const parityFrame = this.serializeFrame(parityHeader, parityData);
      this.dispatchDualPath(parityFrame);

      // Reset group
      this.activeGroupData = [];
      this.activeGroupHeaders = [];
      this.groupIdCounter++;
    }
  }

  /**
   * Computes byte-wise XOR parity across array of data payloads
   */
  private generateXorParity(packets: Uint8Array[]): Uint8Array {
    let maxLen = 0;
    for (const p of packets) if (p.length > maxLen) maxLen = p.length;

    const parity = new Uint8Array(maxLen);
    for (const packet of packets) {
      for (let i = 0; i < packet.length; i++) {
        parity[i] ^= packet[i];
      }
    }

    return parity;
  }

  private reportTransportError(channel: 'webrtc' | 'webtransport', err: unknown): void {
    const error = err instanceof Error ? err : new Error(String(err));
    console.warn(`[AdaptiveFecTransport] ${channel} send failed:`, error.message);
    this.onTransportErrorCallback?.(channel, error);
  }

  /**
   * Sends packet over both WebRTC and WebTransport concurrently for high reliability
   */
  private dispatchDualPath(frame: Uint8Array): void {
    // Primary: WebRTC DataChannel
    if (this.webRtcDataChannel && this.webRtcDataChannel.readyState === 'open') {
      try {
        this.webRtcDataChannel.send(frame.buffer as ArrayBuffer);
      } catch (err: unknown) {
        this.reportTransportError('webrtc', err);
      }
    }

    // Secondary / Fallback: WebTransport over HTTP/3 QUIC
    if (this.isDualPathEnabled && this.webTransportStream) {
      try {
        void this.webTransportStream.write(frame).catch((err: unknown) => {
          this.reportTransportError('webtransport', err);
        });
      } catch (err: unknown) {
        this.reportTransportError('webtransport', err);
      }
    }
  }

  /**
   * Handles incoming packet frame with O(1) deduplication and instant FEC recovery
   */
  public handleIncomingRaw(frame: Uint8Array): void {
    const parsed = this.deserializeFrame(frame);
    if (!parsed) return;

    const { header, data } = parsed;

    // Deduplication check
    if (this.receivedSeqSet.has(header.seq)) {
      this.duplicatesDropped++;
      return;
    }

    this.receivedSeqSet.add(header.seq);
    if (this.receivedSeqSet.size > 2048) {
      const oldest = this.receivedSeqSet.values().next().value;
      if (oldest !== undefined) this.receivedSeqSet.delete(oldest);
    }

    this.totalReceived++;

    if (!header.isParity) {
      this.onPacketReceivedCallback?.(data);
    }

    // Process FEC recovery group
    this.bufferForFecRecovery(header, data);
  }

  private bufferForFecRecovery(header: FecPacketHeader, data: Uint8Array): void {
    if (!this.recoveryBuffer.has(header.groupId)) {
      this.recoveryBuffer.set(header.groupId, {
        dataPackets: new Map(),
        groupSize: header.groupSize,
      });
    }

    const group = this.recoveryBuffer.get(header.groupId)!;
    if (header.isParity) {
      group.parityPacket = data;
    } else {
      group.dataPackets.set(header.seq, data);
    }

    // Check if recovery is possible (if we have parity + groupSize - 1 packets)
    if (group.parityPacket && group.dataPackets.size === group.groupSize - 1) {
      // Exactly 1 packet was dropped by network! Reconstruct it via XOR parity instantly!
      const reconstructed = this.reconstructLostPacket(group.parityPacket, Array.from(group.dataPackets.values()));
      this.packetsRecovered++;
      this.onPacketReceivedCallback?.(reconstructed);
      this.recoveryBuffer.delete(header.groupId);
    } else if (group.dataPackets.size >= group.groupSize) {
      // Group complete without loss
      this.recoveryBuffer.delete(header.groupId);
    }
  }

  private reconstructLostPacket(parity: Uint8Array, survivingPackets: Uint8Array[]): Uint8Array {
    let maxLen = parity.length;
    for (const p of survivingPackets) if (p.length > maxLen) maxLen = p.length;

    const recovered = new Uint8Array(maxLen);
    recovered.set(parity);

    for (const packet of survivingPackets) {
      for (let i = 0; i < packet.length; i++) {
        recovered[i] ^= packet[i];
      }
    }

    return recovered;
  }

  private serializeFrame(header: FecPacketHeader, payload: Uint8Array): Uint8Array {
    const frame = new Uint8Array(18 + payload.length);
    const view = new DataView(frame.buffer);

    view.setUint32(0, header.seq, true);
    view.setUint32(4, header.groupId, true);
    view.setUint8(8, header.isParity ? 1 : 0);
    view.setUint8(9, header.groupSize);
    view.setFloat64(10, header.timestampMs, true);
    frame.set(payload, 18);

    return frame;
  }

  private deserializeFrame(frame: Uint8Array): FecEncodedBlock | null {
    if (frame.length < 18) return null;
    const view = new DataView(frame.buffer, frame.byteOffset, 18);

    const header: FecPacketHeader = {
      seq: view.getUint32(0, true),
      groupId: view.getUint32(4, true),
      isParity: view.getUint8(8) === 1,
      groupSize: view.getUint8(9),
      timestampMs: view.getFloat64(10, true),
    };

    const data = frame.subarray(18);
    return { header, data };
  }

  public getDiagnostics(): TransportDiagnostics {
    return {
      primaryPathActive: Boolean(this.webRtcDataChannel && this.webRtcDataChannel.readyState === 'open'),
      secondaryPathActive: Boolean(this.webTransportStream),
      dualPathEnabled: this.isDualPathEnabled,
      packetLossPct: Number(this.currentPacketLossPct.toFixed(2)),
      currentFecRatioPct: Number(((1 / this.fecGroupSize) * 100).toFixed(1)),
      packetsRecoveredByFec: this.packetsRecovered,
      duplicatePacketsDropped: this.duplicatesDropped,
      averageRttMs: Math.round(this.currentRttMs),
      jitterMs: Number(this.currentJitterMs.toFixed(1)),
    };
  }
}
