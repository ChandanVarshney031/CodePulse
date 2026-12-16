import { randomUUID } from 'node:crypto';

export interface ToastPayload {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  autoCloseMs: number;
}

export class ToastNotificationService {
  public createToast(
    type: 'success' | 'error' | 'warning' | 'info',
    message: string,
  ): ToastPayload {
    return {
      id: `toast-${Date.now()}-${randomUUID()}`,
      type,
      message,
      autoCloseMs: type === 'error' ? 5000 : 3000,
    };
  }
}
