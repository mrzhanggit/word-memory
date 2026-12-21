import { useEffect, useState, type FormEvent } from 'react';
import { Cloud, KeyRound, LogOut, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../hooks/authContext';
import { useProgressCtx } from '../hooks/progressContext';

export default function AuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, signIn, signUp, changePassword, signOut } = useAuth();
  const { syncing, lastSyncedAt, syncError, syncNow } = useProgressCtx();
  const [mode, setMode] = useState<'signin' | 'signup' | 'password'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [msg, setMsg] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submitAuth = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res =
      mode === 'signin'
        ? await signIn(email.trim(), password)
        : await signUp(email.trim(), password);
    setBusy(false);
    if (res.error) {
      setMsg({ type: 'error', text: res.error });
      return;
    }
    setPassword('');
    onClose();
  };

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await changePassword(oldPassword, password);
    setBusy(false);
    if (res.error) {
      setMsg({ type: 'error', text: res.error });
      return;
    }
    setOldPassword('');
    setPassword('');
    setMsg({ type: 'ok', text: '密码已更新' });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl surface-card p-6 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭弹窗"
          className="absolute top-4 right-4 w-9 h-9 rounded-xl inline-flex items-center justify-center hover:bg-[var(--surface-soft)]"
        >
          <X className="w-4 h-4" />
        </button>

        {user ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 pr-8">
              <span className="w-11 h-11 rounded-2xl bg-[var(--ok)] text-white ink-border flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="font-black text-base truncate">{user.email}</p>
                <p className="text-xs text-muted">
                  {syncing
                    ? '正在同步云端…'
                    : syncError
                      ? syncError
                      : lastSyncedAt
                        ? `已同步 · ${new Date(lastSyncedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
                        : '云端同步已就绪'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={syncing}
                onClick={() => syncNow()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface)] ink-border hard-shadow-sm text-sm font-bold disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                立即同步
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'password' ? 'signin' : 'password');
                  setMsg(null);
                }}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface)] ink-border hard-shadow-sm text-sm font-bold"
              >
                <KeyRound className="w-4 h-4" />
                改密码
              </button>
            </div>

            {mode === 'password' && (
              <form onSubmit={submitPassword} className="space-y-2.5 pt-2 border-t border-[var(--ink-line)]">
                <input
                  type="password"
                  required
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="当前密码"
                  className="w-full min-h-[44px] rounded-xl ink-border-subtle px-3.5 py-2 bg-[var(--surface-soft)] outline-none focus:border-[var(--ink-border)]"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="新密码（至少 6 位）"
                  className="w-full min-h-[44px] rounded-xl ink-border-subtle px-3.5 py-2 bg-[var(--surface-soft)] outline-none focus:border-[var(--ink-border)]"
                />
                {msg && (
                  <p className={`text-xs font-bold ${msg.type === 'error' ? 'text-[var(--danger)]' : 'text-[var(--ok)]'}`}>
                    {msg.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--brand)] text-white font-bold text-sm disabled:opacity-50"
                >
                  {busy ? '提交中…' : '保存新密码'}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={async () => {
                await signOut();
                onClose();
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl surface-soft text-[var(--danger)] font-bold text-sm hover:opacity-90"
            >
              <LogOut className="w-4 h-4" />
              退出登录（清空本机缓存）
            </button>
          </div>
        ) : (
          <div>
            <h2 className="font-black text-xl mb-1">{mode === 'signin' ? '登录云同步' : '注册账号'}</h2>
            <p className="text-xs text-muted mb-4">多设备自动合并学习进度、自编故事与生词本</p>
            <form onSubmit={submitAuth} className="space-y-3">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="邮箱地址"
                className="w-full min-h-[44px] rounded-xl ink-border px-3.5 py-2 bg-[var(--surface-soft)] outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="密码（至少 6 位）"
                className="w-full min-h-[44px] rounded-xl ink-border px-3.5 py-2 bg-[var(--surface-soft)] outline-none"
              />
              {msg && (
                <p className={`text-xs font-bold ${msg.type === 'error' ? 'text-[var(--danger)]' : 'text-[var(--ok)]'}`}>
                  {msg.text}
                </p>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover disabled:opacity-50"
              >
                {busy ? '处理中…' : mode === 'signin' ? '登录' : '注册并同步'}
              </button>
            </form>
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                setMsg(null);
              }}
              className="mt-4 text-sm text-[var(--brand)] font-bold w-full text-center py-1"
            >
              {mode === 'signin' ? '没有账号？去注册' : '已有账号？去登录'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
