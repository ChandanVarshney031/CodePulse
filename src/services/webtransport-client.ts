export interface DatagramPacket {
  frameId: number;
  userId: string;
  keystroke: string;
  timestamp: number;
}

export interface WebTransportDatagrams {
  readable?: ReadableStream<Uint8Array>;
  writable?: WritableStream<Uint8Array>;
}

export interface WebTransportSession {
  ready: Promise<void>;
  datagrams?: WebTransportDatagrams;
}

type WebTransportConstructor = new (url: string) => WebTransportSession;

export class WebTransportClient {
  private transport: WebTransportSession | null = null;
  private isConnected: boolean = false;
  private url: string;
  private onDatagramReceived?: (data: DatagramPacket) => void;
  private onError?: (error: Error) => void;

  constructor(
    url: string,
    onDatagramReceived?: (data: DatagramPacket) => void,
    onError?: (error: Error) => void,
  ) {
    this.url = url;
    this.onDatagramReceived = onDatagramReceived;
    this.onError = onError;
  }

  private handleTransportError(context: string, err: unknown): void {
    const error = err instanceof Error ? err : new Error(String(err));
    console.warn(`[WebTransportClient] ${context}:`, error.message);
    this.onError?.(error);
  }

  public async connect(): Promise<boolean> {
    const wtCtor =
      typeof window !== 'undefined'
        ? (window as unknown as { WebTransport?: WebTransportConstructor }).WebTransport
        : undefined;

    if (wtCtor) {
      try {
        this.transport = new wtCtor(this.url);
        await this.transport.ready;
        this.isConnected = true;
        void this.readDatagrams();
        return true;
      } catch (err: unknown) {
        // Fallback to WSS
        this.isConnected = false;
        this.handleTransportError('connect failed', err);
        return false;
      }
    }
    return false;
  }

  private async readDatagrams(): Promise<void> {
    if (!this.transport?.datagrams?.readable) return;
    const reader = this.transport.datagrams.readable.getReader();
    try {
      while (this.isConnected) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && this.onDatagramReceived) {
          const text = new TextDecoder().decode(value);
          this.onDatagramReceived(JSON.parse(text) as DatagramPacket);
        }
      }
    } catch (err: unknown) {
      this.isConnected = false;
      this.handleTransportError('datagram read failed', err);
    } finally {
      reader.releaseLock();
    }
  }

  public async sendDatagram(data: DatagramPacket): Promise<void> {
    if (!this.isConnected || !this.transport?.datagrams?.writable) return;
    const writer = this.transport.datagrams.writable.getWriter();
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    await writer.write(bytes);
    writer.releaseLock();
  }
}
