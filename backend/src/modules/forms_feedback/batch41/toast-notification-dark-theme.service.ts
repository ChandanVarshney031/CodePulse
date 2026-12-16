import { randomUUID } from 'node:crypto';

export interface ToastConfig {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
  backgroundColor: string;
  textColor: string;
  borderColor: string;
  contrastRatio: number;
  durationMs: number;
}

export class ToastNotificationDarkThemeService {
  public dispatchToast(
    type: 'success' | 'error' | 'info' | 'warning',
    message: string,
    isDarkTheme: boolean = true,
    isHighContrast: boolean = false,
  ): ToastConfig {
    const id = `toast-${Date.now()}-${randomUUID()}`;
    let backgroundColor = isDarkTheme ? '#18181b' : '#ffffff';
    let textColor = isDarkTheme ? '#fafafa' : '#09090b';
    let borderColor = isDarkTheme ? '#27272a' : '#e4e4e7';
    let contrastRatio = 8.5;

    if (isHighContrast) {
      backgroundColor = '#000000';
      textColor = '#ffffff';
      contrastRatio = 21.0;

      if (type === 'error') borderColor = '#ff4d4f';
      else if (type === 'success') borderColor = '#52c41a';
      else if (type === 'warning') borderColor = '#faad14';
      else borderColor = '#1890ff';
    } else if (isDarkTheme) {
      if (type === 'error') {
        borderColor = '#ef4444';
        textColor = '#fca5a5';
      } else if (type === 'success') {
        borderColor = '#10b981';
        textColor = '#6ee7b7';
      }
    }

    return {
      id,
      type,
      message,
      backgroundColor,
      textColor,
      borderColor,
      contrastRatio,
      durationMs: type === 'error' ? 5000 : 3000,
    };
  }
}
