import { useEffect, useState, useCallback, type ReactNode } from 'react';
import { authApi, getToken, isCloudEnabled, type CloudUser } from '../lib/api';
import { AuthContext } from './authContext';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CloudUser | null>(null);
  const [loading, setLoading] = useState<boolean>(() => isCloudEnabled && Boolean(getToken()));

  useEffect(() => {
    if (!isCloudEnabled || !getToken()) return;
    let active = true;
    authApi
      .me()
      .then((u) => {
        if (active) setUser(u);
      })
      .catch(() => {
        // 网络不通或服务异常：保持未登录状态，不阻塞离线使用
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

  const changePassword = useCallback(async (oldPassword: string, newPassword: string) => {
    if (!isCloudEnabled) return { error: '云端同步未配置' };
    try {
      await authApi.changePassword(oldPassword, newPassword);
      return {};
    } catch (e) {
      return { error: e instanceof Error ? e.message : '修改密码失败' };
    }
  }, []);

  const signOut = useCallback(async () => {
    authApi.signOut();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, cloudReady: isCloudEnabled, signIn, signUp, changePassword, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
