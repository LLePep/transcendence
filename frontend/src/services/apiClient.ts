const TOKEN_KEY = 'transcendence_auth_token';

export interface ApiErrorData {
  error?: string;
  code?: string;
  requiresVerification?: boolean;
  email?: string;
  [key: string]: unknown;
}

export class ApiError extends Error {
  status: number;
  data?: ApiErrorData | string | null;
  constructor(message: string, status: number, data?: ApiErrorData | string | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // LocalStorage might be restricted
  }
}

export function removeStoredToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // LocalStorage might be restricted
  }
}

interface RequestOptions extends RequestInit {
  requiresAuth?: boolean;
}

/**
 * Universal API fetch wrapper communicating with Express backend.
 * Automatically attaches JWT Authorization header and parses JSON errors.
 */
export async function apiClient<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const { requiresAuth = true, headers = {}, ...rest } = options;

  const resolvedHeaders = new Headers(headers);

  // Auto attach JWT bearer token if available
  if (requiresAuth) {
    const token = getStoredToken();
    if (token && !resolvedHeaders.has('Authorization')) {
      resolvedHeaders.set('Authorization', `Bearer ${token}`);
    }
  }

  // Ensure JSON header if body is not FormData
  if (!(rest.body instanceof FormData) && !resolvedHeaders.has('Content-Type')) {
    resolvedHeaders.set('Content-Type', 'application/json');
  }

  const response = await fetch(endpoint, {
    ...rest,
    headers: resolvedHeaders,
  });

  const contentType = response.headers.get('content-type');
  const isJson = contentType && contentType.includes('application/json');

  const data: unknown = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const errorObj =
      data && typeof data === 'object' ? (data as ApiErrorData) : null;
    const errorMessage =
      errorObj && typeof errorObj.error === 'string'
        ? errorObj.error
        : typeof data === 'string' && data
        ? data
        : `Request failed with status ${response.status}`;
    throw new ApiError(
      errorMessage,
      response.status,
      errorObj ?? (typeof data === 'string' ? data : null)
    );
  }

  return data as T;
}
