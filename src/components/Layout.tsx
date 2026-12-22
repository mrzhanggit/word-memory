import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import {
  BarChart3,
  BookOpenText,
  Brain,
  Cloud,
  Home,
  Layers,
  LetterText,
  Moon,
  Search,
  Sun,
  Swords,
} from 'lucide-react';
import { ProgressContext } from '../hooks/progressContext';
import { useProgress } from '../hooks/useProgress';
import { PackContext, useActivePackState } from '../hooks/useActivePack';
import { useAuth } from '../hooks/authContext';
import { useTheme } from '../hooks/useTheme';
import { families } from '../data/families';
import { stopAllAudio } from '../lib/audioPlayer';
import AuthModal from './AuthModal';
import CommandSearch from './CommandSearch';

const desktopNav = [
  { to: '/', label: '今日', icon: Home, end: true },
  { to: '/families', label: '词族', icon: Layers },
  { to: '/study', label: '学习', icon: BookOpenText },
  { to: '/quiz', label: '测验', icon: Swords },
  { to: '/letters', label: '象形', icon: LetterText },
  { to: '/stats', label: '统计', icon: BarChart3 },
];

const mobileBottomNav = [
  { to: '/', label: '今日', icon: Home, end: true },
  { to: '/families', label: '词族', icon: Layers },
  { to: '/study', label: '学习', icon: BookOpenText },
  { to: '/quiz', label: '测验', icon: Swords },
  { to: '/stats', label: '统计', icon: BarChart3 },
];

export default function Layout() {
  const progressApi = useProgress();
  const activePackApi = useActivePackState();
  const { user, loading, cloudReady } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [showAuth, setShowAuth] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const location = useLocation();

  // 路由切换自动滚回顶部并停止上一页残留音频
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    stopAllAudio();
  }, [location.pathname]);

  // 全局快捷键：⌘K / Ctrl+K 打开全站搜索
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const dueCount = progressApi.dueWords.length;

  return (
    <ProgressContext.Provider value={progressApi}>
      <PackContext.Provider value={activePackApi}>
      <div className="min-h-screen flex flex-col overflow-x-clip">
        {/* 顶部栏：PC 多功能极简顶栏 + 移动端清爽工具条 */}
        <header className="sticky top-0 z-40 bg-[var(--paper)]/92 backdrop-blur-md border-b-2 border-[var(--ink-border)]">
          <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2">
            <Link to="/" className="flex items-center gap-2 shrink-0 min-h-[44px]">
              <span className="w-9 h-9 rounded-xl bg-[var(--brand)] ink-border hard-shadow-sm flex items-center justify-center">
                <Brain className="w-5 h-5 text-white" />
              </span>
              <span className="font-black text-base sm:text-lg tracking-tight">
                图像记忆<span className="text-[var(--brand)]">单词</span>
              </span>
            </Link>

            {/* PC 端主导航 */}
            <nav className="hidden md:flex items-center gap-1" aria-label="主导航">
              {desktopNav.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    `relative flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
                      isActive
                        ? 'bg-[var(--ink)] text-[var(--paper)]'
                        : 'text-muted hover:bg-[var(--surface-soft)] hover:text-[var(--ink)]'
                    }`
                  }
                >
                  <n.icon className="w-4 h-4" />
                  {n.label}
                  {n.to === '/study' && dueCount > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[11px] font-black bg-[var(--brand)] text-white tabular-nums">
                      {dueCount > 99 ? '99+' : dueCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>

            {/* 右侧工具区 */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowSearch(true)}
                aria-label="搜索单词或词族"
                className="min-h-[40px] min-w-[40px] px-2.5 sm:px-3 rounded-xl bg-[var(--surface)] ink-border-subtle hover:border-[var(--ink-border)] inline-flex items-center justify-center gap-2 text-xs font-bold text-muted transition-colors"
              >
                <Search className="w-4 h-4" />
                <span className="hidden lg:inline">搜索</span>
                <kbd className="hidden lg:inline px-1.5 py-0.5 rounded surface-soft text-[11px] font-mono">⌘K</kbd>
              </button>

              <button
                type="button"
                onClick={() => progressApi.setAccent(progressApi.accent === 'us' ? 'uk' : 'us')}
                aria-label="切换美音/英音"
                className="hidden sm:inline-flex min-h-[40px] px-2.5 rounded-xl bg-[var(--surface)] ink-border-subtle hover:border-[var(--ink-border)] items-center text-xs font-black text-muted transition-colors"
              >
                {progressApi.accent === 'us' ? '美音' : '英音'}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[var(--surface)] ink-border-subtle hover:border-[var(--ink-border)] inline-flex items-center justify-center text-muted hover:text-[var(--ink)] transition-colors"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              {cloudReady && !loading && (
                <button
                  type="button"
                  onClick={() => setShowAuth(true)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-all ${
                    user
                      ? 'bg-[var(--surface)] ink-border hover:bg-[var(--surface-soft)]'
                      : 'bg-[var(--brand)] text-white ink-border hard-shadow-sm hard-shadow-none-hover'
                  }`}
                >
                  {user ? (
                    <>
                      <Cloud
                        className={`w-3.5 h-3.5 ${
                          progressApi.syncing ? 'text-[var(--brand)] animate-pulse' : 'text-[var(--ok)]'
                        }`}
                      />
                      <span className="max-w-[78px] sm:max-w-[110px] truncate">{user.email.split('@')[0]}</span>
                    </>
                  ) : (
                    '登录同步'
                  )}
                </button>
              )}
            </div>
          </div>
        </header>

        {/* 页面主体（移动端为底部 Tab 预留安全高度） */}
        <main className="flex-1 min-w-0 pb-24 md:pb-6">
          <Outlet />
        </main>

        {/* PC 端简洁页脚 */}
        <footer className="hidden md:block border-t border-[var(--ink-line)] py-5 text-center text-xs text-subtle">
          图像是最好的记忆体 · 方法源自《图像英文记忆法》 · {families.length} 词族 × 科学间隔重复
        </footer>

        {/* 移动端专属底部固定导航栏（≥44px 舒适触控热区 + 安全区适配） */}
        <nav
          aria-label="移动端底部导航"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--paper)]/96 backdrop-blur-md border-t-2 border-[var(--ink-border)] pb-safe"
        >
          <div className="grid grid-cols-5 px-1 pt-1">
            {mobileBottomNav.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `relative min-h-[50px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-bold transition-colors ${
                    isActive ? 'text-[var(--brand)]' : 'text-muted'
                  }`
                }
              >
                <span className="relative">
                  <n.icon className="w-5 h-5" />
                  {n.to === '/study' && dueCount > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[var(--brand)] text-white text-[10px] font-black flex items-center justify-center tabular-nums">
                      {dueCount > 9 ? '9+' : dueCount}
                    </span>
                  )}
                </span>
                <span>{n.label}</span>
              </NavLink>
            ))}
          </div>
        </nav>

        <AuthModal open={showAuth} onClose={() => setShowAuth(false)} />
        <CommandSearch open={showSearch} onClose={() => setShowSearch(false)} />
      </div>
      </PackContext.Provider>
    </ProgressContext.Provider>
  );
}
