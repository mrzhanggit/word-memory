// 云端同步 API 客户端（Cloudflare Worker + D1）
// 未配置 VITE_API_BASE 时自动降级为纯本地（localStorage）模式。

const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '');

export const isCloudEnabled = API_BASE.length > 0;

const TOKEN_KEY = 'image-vocab-cloud-token';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* 隐私模式忽略 */
  }
}

export type CloudUser = { id: string; email: string };

export type CloudProgress = {
  progress: Record<string, unknown>;
  stories: Record<string, string>;
  quizCount: number;
  lastDay: string;
  updatedAt?: string;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const REQUEST_TIMEOUT_MS = 12000;

async function request<T>(path: string, options: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  if (!isCloudEnabled) throw new ApiError('云端同步未配置（缺少 VITE_API_BASE）', 0);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const token = getToken();

  try {
    const res = await fetch(API_BASE + path, {
      ...options,
      signal: ctrl.signal,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {}),
      },
    });

    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!res.ok) {
      const msg =
        (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
          ? (data as { error: string }).error
          : '') || `请求失败（${res.status}）`;
      throw new ApiError(msg, res.status);
    }

    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const aborted = e instanceof DOMException && e.name === 'AbortError';
    throw new ApiError(aborted ? '连接云端超时，请稍后重试' : '无法连接云端服务，请检查网络', 0);
  } finally {
    clearTimeout(timer);
  }
}

export const authApi = {
  async signUp(email: string, password: string): Promise<CloudUser> {
    const res = await request<{ token: string; user: CloudUser }>('/api/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setToken(res.token);
    return res.user;
  },

  async signIn(email: string, password: string): Promise<CloudUser> {
    const res = await request<{ token: string; user: CloudUser }>('/api/signin', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setToken(res.token);
    return res.user;
  },

  async changePassword(oldPassword: string, newPassword: string): Promise<void> {
    await request<{ ok: boolean }>('/api/password', {
      method: 'POST',
      body: JSON.stringify({ oldPassword, newPassword }),
    });
  },

  async me(): Promise<CloudUser | null> {
    if (!getToken()) return null;
    try {
      const res = await request<{ user: CloudUser }>('/api/me', {}, 8000);
      return res.user;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setToken(null);
      throw e;
    }
  },

  signOut() {
    setToken(null);
  },
};

export const progressApi = {
  async get(): Promise<CloudProgress | null> {
    const res = await request<{ data: CloudProgress | null }>('/api/progress');
    return res.data;
  },

  async put(payload: Omit<CloudProgress, 'updatedAt'>): Promise<{ updatedAt: string }> {
    const res = await request<{ ok: boolean; updatedAt: string }>('/api/progress', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return { updatedAt: res.updatedAt };
  },
};
