import { randomUUID } from 'node:crypto';

export interface ToastPayload {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  durationMs: number;
}

export class SonnerToastNotificationService {
  createToast(
    type: 'success' | 'error' | 'warning' | 'info',
    message: string,
    durationMs: number = 4000,
  ): ToastPayload {
    return {
      id: `toast-${Date.now()}-${randomUUID()}`,
      type,
      message,
      durationMs,
    };
  }
}
