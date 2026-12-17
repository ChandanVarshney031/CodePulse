import axios, { type AxiosRequestConfig } from 'axios';

// Base URL for the NestJS backend
const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://codepulse-h6ou.onrender.com/api/v1';

const MUTATING_METHODS = new Set(['post', 'put', 'patch', 'delete']);
const AUTH_RETRY_EXEMPT_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/csrf-token',
];

let cachedCsrfToken: string | null = null;
let csrfBootstrapPromise: Promise<string | null> | null = null;
let refreshSessionPromise: Promise<boolean> | null = null;

function readCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) {
    return null;
  }
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function getCsrfTokenFromCookies(): string | null {
  return (
    readCookie('__Host-csrf-token') ||
    readCookie('csrf-token') ||
    cachedCsrfToken
  );
}

export function clearCachedCsrfToken(): void {
  cachedCsrfToken = null;
}

export const apiClient = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCsrfTokenFromCookies();
  if (existing) {
    return existing;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  if (!csrfBootstrapPromise) {
    csrfBootstrapPromise = axios
      .get<ApiResponse<{ csrfToken?: string }>>(`${API_URL}/auth/csrf-token`, {
        withCredentials: true,
      })
      .then((res) => {
        const headerToken = res.headers?.['x-csrf-token'];
        const bodyToken = res.data?.data?.csrfToken;
        const token =
          (typeof headerToken === 'string' && headerToken) ||
          (typeof bodyToken === 'string' && bodyToken) ||
          null;
        if (token) {
          cachedCsrfToken = token;
        }
        return token;
      })
      .catch(() => null)
      .finally(() => {
        csrfBootstrapPromise = null;
      });
  }
  return csrfBootstrapPromise;
}

// Attach CSRF double-submit header on state-changing requests (auth tokens travel via httpOnly cookies)
apiClient.interceptors.request.use(async (config) => {
  const method = (config.method || 'get').toLowerCase();
  if (typeof window !== 'undefined' && MUTATING_METHODS.has(method)) {
    const token = await ensureCsrfToken();
    if (token && config.headers) {
      config.headers['x-csrf-token'] = token;
    }
  }
  return config;
});

type RetryableRequestConfig = AxiosRequestConfig & { _retry?: boolean };

async function attemptCookieRefresh(): Promise<boolean> {
  if (!refreshSessionPromise) {
    refreshSessionPromise = apiClient
      .post('/auth/refresh', {})
      .then(() => true)
      .catch(() => false)
      .finally(() => {
        refreshSessionPromise = null;
      });
  }
  return refreshSessionPromise;
}

apiClient.interceptors.response.use(
  (response) => {
    const nextCsrf = response.headers?.['x-csrf-token'];
    if (typeof nextCsrf === 'string' && nextCsrf) {
      cachedCsrfToken = nextCsrf;
    }
    return response;
  },
  async (error) => {
    const originalRequest = error?.config as RetryableRequestConfig | undefined;
    const status = error?.response?.status;
    const url = originalRequest?.url || '';
    const isExempt = AUTH_RETRY_EXEMPT_PATHS.some((path) => url.includes(path));

    if (
      typeof window !== 'undefined' &&
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isExempt
    ) {
      originalRequest._retry = true;
      const refreshed = await attemptCookieRefresh();
      if (refreshed) {
        return apiClient(originalRequest);
      }
    }

    return Promise.reject(error);
  },
);

// Standard response interface matching the NestJS TransformInterceptor
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: Record<string, unknown>;
  timestamp: string;
}

// Helper to extract data from the standard response
export const extractData = <T>(response: { data: ApiResponse<T> }): T => {
  return response.data.data;
};
