import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { authApi, isCloudEnabled, type CloudUser } from '../lib/api';

type AuthState = {
  user: CloudUser | null;
  loading: boolean;
  /** 云端是否可用（是否配置了 Worker 地址） */
  cloudReady: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string; info?: string }>;
  signUp: (email: string, password: string) => Promise<{ error?: string; info?: string }>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CloudUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isCloudEnabled) {
      setLoading(false);
      return;
    }
    let active = true;
    authApi
      .me()
      .then((u) => {
        if (active) setUser(u);
      })
      .catch(() => {
        // 网络不通或服务异常：保持未登录状态，不阻塞页面交互
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!isCloudEnabled) return { error: '云端同步未配置（缺少 VITE_API_BASE）' };
    try {
      const u = await authApi.signIn(email, password);
      setUser(u);
      return {};
    } catch (e) {
      return { error: e instanceof Error ? e.message : '登录失败' };
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    if (!isCloudEnabled) return { error: '云端同步未配置（缺少 VITE_API_BASE）' };
    try {
      const u = await authApi.signUp(email, password);
      setUser(u);
      return {};
    } catch (e) {
      return { error: e instanceof Error ? e.message : '注册失败' };
    }
  }, []);

  const signOut = useCallback(async () => {
    authApi.signOut();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, cloudReady: isCloudEnabled, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('AuthContext 未提供');
  return ctx;
}
