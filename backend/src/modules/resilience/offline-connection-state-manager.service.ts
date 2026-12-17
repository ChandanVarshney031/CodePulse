import { randomUUID } from 'node:crypto';

export type ConnectionState = 'ONLINE' | 'OFFLINE' | 'RECONNECTING';

export interface BufferedAction {
  id: string;
  type: string;
  payload: any;
  timestamp: number;
}

export class OfflineConnectionStateManagerService {
  public static readonly MAX_BUFFER_SIZE = 100;
  private state: ConnectionState = 'ONLINE';
  private actionBuffer: BufferedAction[] = [];
  private bannerVisible = false;
  private readonly maxBufferSize: number;

  constructor(maxBufferSize: number = OfflineConnectionStateManagerService.MAX_BUFFER_SIZE) {
    this.maxBufferSize =
      Number.isFinite(maxBufferSize) && maxBufferSize > 0
        ? Math.floor(maxBufferSize)
        : OfflineConnectionStateManagerService.MAX_BUFFER_SIZE;
  }

  public setOffline(): void {
    this.state = 'OFFLINE';
    this.bannerVisible = true;
  }

  public setOnline(): BufferedAction[] {
    this.state = 'ONLINE';
    this.bannerVisible = false;
    const actions = this.actionBuffer.map((item) => ({ ...item }));
    this.actionBuffer = [];
    return actions;
  }

  public setReconnecting(): void {
    this.state = 'RECONNECTING';
  }

  public bufferAction(action: Omit<BufferedAction, 'id' | 'timestamp'>): boolean {
    if (this.state !== 'OFFLINE' && this.state !== 'RECONNECTING') {
      return false;
    }

    if (this.actionBuffer.length >= this.maxBufferSize) {
      this.actionBuffer.shift();
    }

    this.actionBuffer.push({
      id: randomUUID(),
      ...action,
      timestamp: Date.now(),
    });
    return true;
  }

  public getState(): ConnectionState {
    return this.state;
  }

  public isBannerVisible(): boolean {
    return this.bannerVisible;
  }

  public getBufferedCount(): number {
    return this.actionBuffer.length;
  }
}
