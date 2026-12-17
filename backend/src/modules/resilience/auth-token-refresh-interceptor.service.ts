import { randomUUID } from 'node:crypto';

export interface QueuedRequest {
  id: string;
  retry: (newToken: string) => Promise<any>;
  onFailure?: (error: string) => void | Promise<any>;
}

export class AuthTokenRefreshInterceptorService {
  private isRefreshing = false;
  private queue: QueuedRequest[] = [];

  public isRefreshInProgress(): boolean {
    return this.isRefreshing;
  }

  public enqueueRequest(request: QueuedRequest): void {
    this.queue.push(request);
  }

  public async handle401Error(
    refreshTokenFn: () => Promise<string | null>
  ): Promise<{ refreshed: boolean; newToken?: string; error?: string }> {
    if (this.isRefreshing) {
      return new Promise(resolve => {
        this.enqueueRequest({
          id: randomUUID(),
          retry: async (token) => {
            resolve({ refreshed: true, newToken: token });
          },
          onFailure: (error) => {
            resolve({ refreshed: false, error });
          },
        });
      });
    }

    this.isRefreshing = true;

    try {
      const newToken = await refreshTokenFn();
      if (!newToken) {
        const error = 'Token refresh returned null or invalid token';
        const pending = [...this.queue];
        this.queue = [];
        await Promise.all(
          pending.map(async (req) => {
            try {
              await req.onFailure?.(error);
            } catch {
              // ignore callback error
            }
          }),
        );
        return { refreshed: false, error };
      }

      // Drain queued requests
      const pending = [...this.queue];
      this.queue = [];
      await Promise.all(
        pending.map(async (req) => {
          try {
            await req.retry(newToken);
          } catch {
            // ignore retry error to allow all pending requests to complete
          }
        }),
      );

      return { refreshed: true, newToken };
    } catch (err: any) {
      const error = err?.message || String(err);
      const pending = [...this.queue];
      this.queue = [];
      await Promise.all(
        pending.map(async (req) => {
          try {
            await req.onFailure?.(error);
          } catch {
            // ignore callback error
          }
        }),
      );
      return { refreshed: false, error };
    } finally {
      this.isRefreshing = false;
    }
  }

  public getQueueLength(): number {
    return this.queue.length;
  }
}
