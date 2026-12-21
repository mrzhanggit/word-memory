import { createContext, useContext } from 'react';
import type { CloudUser } from '../lib/api';

export type AuthState = {
  user: CloudUser | null;
  loading: boolean;
  cloudReady: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string; info?: string }>;
  signUp: (email: string, password: string) => Promise<{ error?: string; info?: string }>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('AuthContext 未提供');
  return ctx;
}
