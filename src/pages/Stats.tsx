import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  Award,
  Bookmark,
  BookOpenText,
  Brain,
  Download,
  Flame,
  RefreshCw,
  Swords,
  Target,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { allWords, families, totalWordCount } from '../data/families';
import { useProgressCtx } from '../hooks/progressContext';
import { useAuth } from '../hooks/authContext';
import { speak } from '../lib/audioPlayer';
import { formatRimeLabel } from '../lib/format';
import { getRecentDateKeys } from '../lib/srs';
import InfoTip from '../components/InfoTip';

const wordLookup = new Map(allWords.map((w) => [w.word.toLowerCase(), w]));

export default function Stats() {
  const {
    progress,
    meta,
    quizCount,
    masteredCount,
    seenCount,
    dueWords,
    needReviewWords,
    stageCounts,
    todayCount,
    streak,
    accent,
    setAccent,
    autoPlay,
    setAutoPlay,
    setDailyGoal,
    toggleBookmark,
    exportBackup,
    importBackup,
  } = useProgressCtx();
  const { user } = useAuth();

  const [wordTab, setWordTab] = useState<'wrong' | 'bookmarks'>('wrong');
  const [famTab, setFamTab] = useState<'active' | 'done' | 'all'>('active');
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const entries = Object.entries(progress);
  const totalCorrect = entries.reduce((s, [, w]) => s + w.correct, 0);
  const totalWrong = entries.reduce((s, [, w]) => s + w.wrong, 0);
  const accuracy = totalCorrect + totalWrong > 0 ? Math.round((totalCorrect / (totalCorrect + totalWrong)) * 100) : 0;

  const recent30 = useMemo(() => getRecentDateKeys(30), []);

  const familyStats = useMemo(
    () =>
      families.map((f) => {
        const mastered = f.words.filter((w) => progress[w.word]?.mastered).length;
        const started = f.words.some((w) => progress[w.word]);
        const done = f.words.length > 0 && mastered === f.words.length;
        return { family: f, mastered, started, done };
      }),
    [progress],
  );

  const visibleFamilies = useMemo(() => {
    if (famTab === 'active') return familyStats.filter((x) => x.started && !x.done);
    if (famTab === 'done') return familyStats.filter((x) => x.done);
    return familyStats.slice(0, 40);
  }, [familyStats, famTab]);

  const handleExport = () => {
    const blob = new Blob([exportBackup()], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `word-memory-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importBackup(String(reader.result || ''));
      setImportMsg({ ok: res.ok, text: res.ok ? '备份已合并导入成功' : res.error || '导入失败' });
    };
    reader.readAsText(file);
  };

  const cards = [
    { icon: Award, label: '已掌握', value: `${masteredCount}/${totalWordCount}`, color: '#2f6f5e' },
    { icon: Flame, label: '连续学习', value: `${streak.current} 天`, sub: `最长 ${streak.best} 天`, color: '#e15a3b' },
    { icon: Target, label: '正确率', value: `${accuracy}%`, sub: `测验 ${quizCount} 轮`, color: '#4a6fa5' },
    { icon: BookOpenText, label: '今日已练', value: `${todayCount}/${meta.dailyGoal}`, sub: `到期 ${dueWords.length} 词`, color: '#7a5c9e' },
  ];

  const totalUnique = useMemo(
    () => Math.max(1, new Set(allWords.map((w) => w.word.toLowerCase())).size),
    [],
  );
  const stageBars = [
    { label: '已掌握', count: stageCounts.mastered, color: 'var(--ok)' },
    { label: '复习巩固', count: stageCounts.review, color: '#4a6fa5' },
    { label: '初学印象', count: stageCounts.learning, color: 'var(--warn)' },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 sm:py-10 space-y-8">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl sm:text-3xl font-black">学习统计</h1>
          <InfoTip
            text={
              user
                ? `已开启云同步（${user.email}），所有掌握记录、SRS 复习计划、打卡日历与生词本均自动多端同步。`
                : '当前保存在本机浏览器，点击右上角「登录同步」即可无缝迁移至云端，也支持下方 JSON 备份导入导出。'
            }
          />
        </div>
        <span className="text-xs font-bold text-muted">
          {user ? `云同步 · ${user.email}` : '本地离线模式'}
        </span>
      </div>

      {/* 核心 KPI 四宫格 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {cards.map((c) => (
          <div key={c.label} className="surface-card-sm rounded-2xl p-4">
            <span
              className="w-9 h-9 rounded-xl ink-border flex items-center justify-center mb-2.5"
              style={{ backgroundColor: c.color }}
            >
              <c.icon className="w-4 h-4 text-white" />
            </span>
            <p className="text-xl sm:text-2xl font-black tabular-nums">{c.value}</p>
            <div className="flex items-center justify-between gap-1 mt-0.5">
              <span className="text-xs text-muted font-bold">{c.label}</span>
              {c.sub && <span className="text-[11px] text-subtle tabular-nums">{c.sub}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* SRS 记忆分布 + 30 天打卡热力图 */}
      <div className="grid md:grid-cols-2 gap-5">
        <div className="surface-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-black text-base">SRS 记忆阶梯</h2>
            <span className="text-xs font-bold text-muted tabular-nums">已接触 {seenCount} 词</span>
          </div>
          <div className="h-3.5 rounded-full surface-soft overflow-hidden flex">
            {stageBars.map((b) =>
              b.count > 0 ? (
                <div
                  key={b.label}
                  style={{ width: `${Math.max(2, (b.count / totalUnique) * 100)}%`, backgroundColor: b.color }}
                  title={`${b.label}: ${b.count}`}
                />
              ) : null,
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            {stageBars.map((b) => (
              <div key={b.label} className="rounded-xl surface-soft p-2.5">
                <div className="flex items-center gap-1.5 text-muted font-bold">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: b.color }} />
                  {b.label}
                </div>
                <p className="font-black text-base mt-1 tabular-nums">{b.count}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-black text-base">近 30 天学习活跃</h2>
            <span className="text-xs font-bold text-muted tabular-nums">累计 {streak.totalDays} 天</span>
          </div>
          <div className="grid grid-cols-10 gap-1.5">
            {recent30.map((day) => {
              const cnt = meta.dailyLog[day] ?? 0;
              const opacity = cnt === 0 ? 0.1 : cnt < 5 ? 0.35 : cnt < 15 ? 0.65 : 1;
              return (
                <div
                  key={day}
                  title={`${day}：${cnt} 次记忆动作`}
                  className="aspect-square rounded-md border border-[var(--ink-line)]"
                  style={{
                    backgroundColor: cnt > 0 ? 'var(--ok)' : 'var(--ink)',
                    opacity,
                  }}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-subtle pt-1">
            <span>每日目标（词次）</span>
            <div className="flex gap-1.5">
              {[10, 20, 30, 50].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setDailyGoal(g)}
                  className={`min-h-[36px] min-w-[40px] px-2.5 py-1.5 rounded-xl font-bold tabular-nums transition-colors ${
                    meta.dailyGoal === g ? 'bg-[var(--ink)] text-[var(--paper)]' : 'surface-soft text-muted'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 交互式错词本 & 生词本 */}
      <section className="surface-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex rounded-xl surface-soft p-1 ink-border-subtle text-xs sm:text-sm font-bold">
            <button
              type="button"
              onClick={() => setWordTab('wrong')}
              className={`px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                wordTab === 'wrong' ? 'bg-[var(--surface)] shadow-xs' : 'text-muted'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5 text-[var(--danger)]" />
              错词本（{needReviewWords.length}）
            </button>
            <button
              type="button"
              onClick={() => setWordTab('bookmarks')}
              className={`px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                wordTab === 'bookmarks' ? 'bg-[var(--surface)] shadow-xs' : 'text-muted'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 text-[var(--warn)]" />
              生词本（{meta.bookmarks.length}）
            </button>
          </div>

          {wordTab === 'wrong' && needReviewWords.length > 0 && (
            <Link
              to="/quiz?scope=wrong"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand)] text-white text-xs sm:text-sm font-bold ink-border hard-shadow-sm"
            >
              <Swords className="w-4 h-4" /> 专项测验错词
            </Link>
          )}
          {wordTab === 'bookmarks' && meta.bookmarks.length > 0 && (
            <Link
              to="/quiz?scope=bookmarks"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--warn)] text-white text-xs sm:text-sm font-bold ink-border hard-shadow-sm"
            >
              <Swords className="w-4 h-4" /> 测验生词本
            </Link>
          )}
        </div>

        {wordTab === 'wrong' ? (
          needReviewWords.length > 0 ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {needReviewWords.map((w) => {
                const info = wordLookup.get(w.toLowerCase());
                return (
                  <div
                    key={w}
                    className="flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 surface-soft ink-border-subtle"
                  >
                    <button
                      type="button"
                      onClick={() => speak(w)}
                      className="flex items-center gap-2 min-w-0 text-left"
                    >
                      <Volume2 className="w-4 h-4 text-muted shrink-0" />
                      <span className="min-w-0">
                        <span className="font-mono font-black text-sm block truncate">{w.toUpperCase()}</span>
                        {info && <span className="text-xs text-muted block truncate">{info.cn}</span>}
                      </span>
                    </button>
                    {info && (
                      <Link
                        to={`/family/${info.familyId}`}
                        className="text-xs font-bold text-[var(--brand)] shrink-0 inline-flex items-center gap-0.5 hover:underline"
                      >
                        看画 <ArrowRight className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-muted">
              <Brain className="w-8 h-8 mx-auto mb-2 text-subtle" />
              {seenCount === 0 ? '还没有学习记录，先去词族广场看一出戏吧。' : '当前没有待攻克的错词，保持得很好！'}
            </div>
          )
        ) : meta.bookmarks.length > 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {meta.bookmarks.map((w) => {
              const info = wordLookup.get(w.toLowerCase());
              return (
                <div
                  key={w}
                  className="flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 surface-soft ink-border-subtle"
                >
                  <button
                    type="button"
                    onClick={() => speak(w)}
                    className="flex items-center gap-2 min-w-0 text-left flex-1"
                  >
                    <Volume2 className="w-4 h-4 text-muted shrink-0" />
                    <span className="min-w-0">
                      <span className="font-mono font-black text-sm block truncate">{w.toUpperCase()}</span>
                      {info && <span className="text-xs text-muted block truncate">{info.cn}</span>}
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {info && (
                      <Link
                        to={`/family/${info.familyId}`}
                        className="px-2 py-1 rounded-lg bg-[var(--surface)] text-xs font-bold text-muted hover:text-[var(--ink)]"
                      >
                        词族
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleBookmark(w)}
                      aria-label={`移除收藏 ${w}`}
                      className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-subtle hover:text-[var(--danger)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-muted">
            点击词族详情或翻卡背面的书签图标，即可把难词加入生词本。
          </div>
        )}
      </section>

      {/* 词族掌握度（分 Tab 展示，避免暴力铺 378 行） */}
      <section className="surface-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-black text-base">词族进度明细</h2>
          <div className="flex gap-1.5 text-xs font-bold">
            {(
              [
                ['active', '进行中'],
                ['done', '已掌握'],
                ['all', '总览（前 40）'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFamTab(k)}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  famTab === k ? 'bg-[var(--ink)] text-[var(--paper)]' : 'surface-soft text-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {visibleFamilies.length === 0 ? (
          <p className="text-sm text-muted py-4 text-center">该分类下暂无词族记录</p>
        ) : (
          <div className="space-y-2.5">
            {visibleFamilies.map(({ family: f, mastered }) => {
              const pct = Math.round((mastered / f.words.length) * 100);
              return (
                <Link key={f.id} to={`/family/${f.id}`} className="flex items-center gap-3 group py-0.5">
                  <span className="w-24 sm:w-28 shrink-0 text-xs sm:text-sm font-black truncate group-hover:text-[var(--brand)] transition-colors">
                    {formatRimeLabel(f)}
                  </span>
                  <div className="flex-1 h-3 rounded-full surface-soft overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: f.color }}
                    />
                  </div>
                  <span className="w-14 text-right text-xs font-bold text-muted tabular-nums">
                    {mastered}/{f.words.length}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* 学习偏好与数据备份 */}
      <section className="surface-card-sm rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap pb-4 border-b border-[var(--ink-line)]">
          <div>
            <h2 className="font-black text-base">发音偏好</h2>
            <p className="text-xs text-muted mt-0.5">全局默认口音与翻卡自动朗读</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-xl surface-soft p-1 ink-border-subtle text-xs font-bold">
              <button
                type="button"
                onClick={() => setAccent('us')}
                className={`min-h-[36px] px-3 rounded-lg transition-colors ${
                  accent === 'us' ? 'bg-[var(--surface)] shadow-xs' : 'text-muted'
                }`}
              >
                美式发音
              </button>
              <button
                type="button"
                onClick={() => setAccent('uk')}
                className={`min-h-[36px] px-3 rounded-lg transition-colors ${
                  accent === 'uk' ? 'bg-[var(--surface)] shadow-xs' : 'text-muted'
                }`}
              >
                英式发音
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAutoPlay(!autoPlay)}
              className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold ink-border-subtle transition-colors ${
                autoPlay ? 'bg-[var(--ok)] text-white' : 'surface-soft text-muted'
              }`}
            >
              {autoPlay ? '翻卡自动发音：开' : '翻卡自动发音：关'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-black text-base">学习数据备份</h2>
            <p className="text-xs text-muted mt-0.5">导出 JSON 备份或合并恢复历史记录</p>
            {importMsg && (
              <p className={`text-xs font-bold mt-1.5 ${importMsg.ok ? 'text-[var(--ok)]' : 'text-[var(--danger)]'}`}>
                {importMsg.text}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--surface)] ink-border hard-shadow-sm text-xs sm:text-sm font-bold"
            >
              <Download className="w-4 h-4" /> 导出 JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => handleImport(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl surface-soft ink-border-subtle text-xs sm:text-sm font-bold"
            >
              <Upload className="w-4 h-4" /> 导入恢复
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
