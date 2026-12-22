import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  Axis3d,
  BookOpenText,
  ChevronDown,
  Compass,
  Flame,
  Image as ImageIcon,
  Layers,
  LetterText,
  Lightbulb,
  MessagesSquare,
  RefreshCw,
  Sparkles,
  Swords,
} from 'lucide-react';
import { useProgressCtx } from '../hooks/progressContext';
import { useActivePack } from '../hooks/useActivePack';
import { formatFamilyBadge, formatRimeLabel } from '../lib/format';
import SceneImage from '../components/SceneImage';
import InfoTip from '../components/InfoTip';
import PackSwitcher from '../components/PackSwitcher';

const methods = [
  {
    icon: ImageIcon,
    title: '图像是最好的记忆体',
    color: '#e15a3b',
    body: '把一串字母压缩进一张荒诞场景图，大脑存画面比背字母串快得多。',
  },
  {
    icon: Axis3d,
    title: 'X 轴 Y 轴词族矩阵',
    color: '#4a6fa5',
    body: '共同词根放 X 轴、附加字母放 Y 轴，交叉组合一口气端走一整族词。',
  },
  {
    icon: MessagesSquare,
    title: '荒谬故事串联',
    color: '#2f6f5e',
    body: '把同族词编进离谱剧情，故事越反常越难忘，串起整组词义。',
  },
  {
    icon: LetterText,
    title: '字母也会演戏',
    color: '#c88a22',
    body: 'A 是屋脊、C 是新月、bed 本身是一张床，用字形直觉破解拼写。',
  },
  {
    icon: Lightbulb,
    title: '以熟带新',
    color: '#c25e7e',
    body: '借最熟的 book 带走 look、cook、brook，认识一个词就带走一窝词。',
  },
  {
    icon: BookOpenText,
    title: '看图与看中文忆英文',
    color: '#7a5c9e',
    body: '沿「画面 → 中文 → 英文」主动提取，配合间隔重复长久留存。',
  },
];

export default function Home() {
  const { progress, seenCount, dueWords, todayCount, streak, meta } = useProgressCtx();
  const { activePack, setActivePack, activePackMeta, packFamilies, packWordSlotCount, packWordSet } = useActivePack();
  const [showMethods, setShowMethods] = useState(() => seenCount === 0);

  const packDueWords = useMemo(
    () => (activePack === 'all' ? dueWords : dueWords.filter((w) => packWordSet.has(w.toLowerCase()))),
    [activePack, dueWords, packWordSet],
  );

  const packMasteredCount = useMemo(() => {
    let count = 0;
    for (const w of packWordSet) {
      if (progress[w]?.mastered) count++;
    }
    return count;
  }, [packWordSet, progress]);

  const { nextFamily, nextIndex, previewFamilies } = useMemo(() => {
    if (!packFamilies.length) {
      return { nextFamily: null, nextIndex: 0, previewFamilies: [] as typeof packFamilies };
    }
    const unfinished: { family: (typeof packFamilies)[number]; index: number }[] = [];
    packFamilies.forEach((f, index) => {
      const done = f.words.length > 0 && f.words.every((w) => progress[w.word]?.mastered);
      if (!done) unfinished.push({ family: f, index });
    });
    const first = unfinished[0] ?? { family: packFamilies[0], index: 0 };
    return {
      nextFamily: first.family,
      nextIndex: first.index,
      previewFamilies: (unfinished.length ? unfinished.map((u) => u.family) : packFamilies).slice(0, 6),
    };
  }, [packFamilies, progress]);

  const dailyGoal = meta.dailyGoal || 20;
  const dailyPct = Math.min(100, Math.round((todayCount / dailyGoal) * 100));
  const packUniqueCount = packWordSet.size;
  const totalPct = packUniqueCount ? Math.round((packMasteredCount / packUniqueCount) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-10 space-y-8 sm:space-y-10">
      {/* 全站词包切换条 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="w-full sm:w-auto min-w-0">
          <PackSwitcher showInfoTip />
        </div>
        {activePackMeta && (
          <span
            className="hidden sm:inline-flex text-xs font-black px-2.5 py-1 rounded-full text-white ink-border shrink-0"
            style={{ backgroundColor: activePackMeta.color }}
          >
            {activePackMeta.badge}
          </span>
        )}
      </div>

      {/* Hero + 今日学习指挥台 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 min-w-0 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--ink)] text-[var(--paper)] text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5 text-[#e0a83e]" />
            蔡志忠《图像英文记忆法》互动版
          </div>

          <h1 className="text-3xl sm:text-5xl font-black leading-[1.15] tracking-tight">
            把单词变成<span className="text-[var(--brand)]">画面</span>，
            <br />
            用荒诞故事一窝端
          </h1>

          {/* 今日任务卡 */}
          <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="font-black text-base">今日学习</span>
                <InfoTip text="系统结合间隔重复（SRS）算法，优先提醒即将遗忘的单词，再带你按词族推进新内容。" />
              </div>
              <div className="flex items-center gap-3 text-xs font-bold tabular-nums">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full surface-soft">
                  <Flame className="w-3.5 h-3.5 text-[var(--brand)]" />
                  连续 {streak.current} 天
                </span>
                <span className="text-muted">
                  今日 {todayCount}/{dailyGoal}
                </span>
              </div>
            </div>

            <div className="h-2.5 rounded-full surface-soft overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${dailyPct}%`,
                  backgroundColor: dailyPct >= 100 ? 'var(--ok)' : 'var(--brand)',
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {packDueWords.length > 0 ? (
                <Link
                  to="/study?mode=review"
                  className="min-h-[48px] min-w-0 w-full inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
                >
                  <RefreshCw className="w-4 h-4 shrink-0" />
                  <span className="truncate">复习到期词（{packDueWords.length}）</span>
                </Link>
              ) : nextFamily ? (
                <Link
                  to={`/study?family=${nextFamily.id}`}
                  className="min-h-[48px] min-w-0 w-full inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
                >
                  <BookOpenText className="w-4 h-4 shrink-0" />
                  <span className="truncate">学下一组：{nextFamily.title}</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setActivePack('classic')}
                  className="min-h-[48px] min-w-0 w-full inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
                >
                  <Layers className="w-4 h-4 shrink-0" />
                  前往经典 378 族
                </button>
              )}

              {nextFamily ? (
                <Link
                  to={packDueWords.length > 0 ? `/family/${nextFamily.id}` : '/families'}
                  className="min-h-[48px] min-w-0 w-full inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-2xl bg-[var(--surface)] font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
                >
                  <span className="truncate">
                    {packDueWords.length > 0 ? `新学第 ${nextIndex + 1} 组` : '浏览当前词包'}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setActivePack('all')}
                  className="min-h-[48px] min-w-0 w-full inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-2xl bg-[var(--surface)] font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
                >
                  查看全部词包
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 右侧：当前待学词族实景剧场预览 */}
        <div className="lg:col-span-5 min-w-0">
          {nextFamily ? (
            <Link
              to={`/family/${nextFamily.id}`}
              className="block group surface-card rounded-3xl overflow-hidden hover:-translate-y-1 transition-transform"
            >
              <div className="aspect-[3/2] overflow-hidden border-b-2 border-[var(--ink-border)] relative">
                <SceneImage
                  src={nextFamily.scene}
                  alt={nextFamily.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <span
                  className="absolute top-3 left-3 text-xs font-black px-2.5 py-1 rounded-full text-white ink-border"
                  style={{ backgroundColor: nextFamily.color }}
                >
                  {formatFamilyBadge(nextFamily)} · {nextFamily.words.length} 词
                </span>
                <span className="absolute top-3 right-3 text-xs font-black px-2.5 py-1 rounded-full bg-black/65 text-white tabular-nums">
                  #{nextIndex + 1}
                </span>
              </div>
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-black text-base truncate">{nextFamily.title}</p>
                  <p className="story-font text-sm text-muted truncate mt-0.5">
                    {nextFamily.words.map((w) => w.cn).join(' · ')}
                  </p>
                </div>
                <ArrowRight className="w-5 h-5 text-subtle shrink-0 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          ) : (
            <div className="surface-card rounded-3xl p-7 text-center space-y-4">
              <span
                className="w-12 h-12 mx-auto rounded-2xl text-white ink-border flex items-center justify-center"
                style={{ backgroundColor: activePackMeta?.color ?? 'var(--brand)' }}
              >
                <Compass className="w-6 h-6" />
              </span>
              <div className="space-y-1">
                <p className="font-black text-lg">{activePackMeta?.name ?? '词包'}</p>
                <p className="text-xs font-bold text-muted">词包内容即将上线</p>
              </div>
              <button
                type="button"
                onClick={() => setActivePack('classic')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--ink)] text-[var(--paper)] text-xs font-bold"
              >
                先学经典 378 族
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 四大功能直达卡片 */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Link to="/families" className="surface-card-sm rounded-2xl p-4 hover:-translate-y-0.5 transition-transform">
          <div className="flex items-center justify-between mb-2">
            <span className="w-9 h-9 rounded-xl bg-[#4a6fa5] text-white ink-border flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </span>
            <span className="text-xs font-black text-subtle tabular-nums">{totalPct}%</span>
          </div>
          <p className="font-black text-sm sm:text-base">词族广场</p>
          <p className="text-xs text-muted tabular-nums mt-0.5">
            {packFamilies.length} 组 · {packWordSlotCount} 词位
          </p>
        </Link>

        <Link
          to={packDueWords.length > 0 ? '/study?mode=review' : '/study'}
          className="surface-card-sm rounded-2xl p-4 hover:-translate-y-0.5 transition-transform"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="w-9 h-9 rounded-xl bg-[var(--brand)] text-white ink-border flex items-center justify-center">
              <RefreshCw className="w-4 h-4" />
            </span>
            <span className="text-xs font-black text-[var(--brand)] tabular-nums">{packDueWords.length} 待复</span>
          </div>
          <p className="font-black text-sm sm:text-base">SRS 记忆卡</p>
          <p className="text-xs text-muted tabular-nums mt-0.5">已掌握 {packMasteredCount} 词</p>
        </Link>

        <Link to="/quiz" className="surface-card-sm rounded-2xl p-4 hover:-translate-y-0.5 transition-transform">
          <div className="flex items-center justify-between mb-2">
            <span className="w-9 h-9 rounded-xl bg-[var(--ok)] text-white ink-border flex items-center justify-center">
              <Swords className="w-4 h-4" />
            </span>
            <span className="text-xs font-black text-subtle">4 模式</span>
          </div>
          <p className="font-black text-sm sm:text-base">图像测验场</p>
          <p className="text-xs text-muted mt-0.5">看图 · 拼写 · 故事 · 听音</p>
        </Link>

        <Link to="/letters" className="surface-card-sm rounded-2xl p-4 hover:-translate-y-0.5 transition-transform">
          <div className="flex items-center justify-between mb-2">
            <span className="w-9 h-9 rounded-xl bg-[#c88a22] text-white ink-border flex items-center justify-center">
              <LetterText className="w-4 h-4" />
            </span>
            <span className="text-xs font-black text-subtle">A–Z</span>
          </div>
          <p className="font-black text-sm sm:text-base">字母象形馆</p>
          <p className="text-xs text-muted mt-0.5">26 字母 + 12 象形词</p>
        </Link>
      </section>

      {/* 待学词族速览 */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-black">推荐词族</h2>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full surface-soft text-muted tabular-nums">
              {packFamilies.length} 出好戏
            </span>
          </div>
          <Link to="/families" className="text-sm font-bold text-[var(--brand)] hover:underline shrink-0">
            全部词族 →
          </Link>
        </div>

        {previewFamilies.length === 0 ? (
          <div className="surface-card-sm rounded-3xl p-8 text-center space-y-3">
            <p className="font-black text-base">
              「{activePackMeta?.shortName ?? '当前词包'}」暂无可学内容
            </p>
            <button
              type="button"
              onClick={() => setActivePack('classic')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand)] text-white text-xs font-bold ink-border hard-shadow-sm"
            >
              切换到经典 378 族
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5">
            {previewFamilies.map((f) => {
              const m = f.words.filter((w) => progress[w.word]?.mastered).length;
              return (
                <Link
                  key={f.id}
                  to={`/family/${f.id}`}
                  className="min-w-0 group surface-card-sm rounded-2xl overflow-hidden hover:-translate-y-1 transition-transform"
                >
                  <div className="aspect-[3/2] overflow-hidden border-b-2 border-[var(--ink-border)] relative">
                    <SceneImage
                      src={f.scene}
                      alt={f.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                    <span
                      className="absolute top-2.5 left-2.5 text-[11px] font-black px-2 py-0.5 rounded-full text-white ink-border"
                      style={{ backgroundColor: f.color }}
                    >
                      {formatRimeLabel(f)}
                    </span>
                  </div>
                  <div className="p-3 sm:p-4">
                    <p className="font-black text-sm sm:text-base leading-snug truncate">{f.title}</p>
                    <div className="flex items-center justify-between text-xs text-muted mt-1.5 tabular-nums">
                      <span>{f.words.length} 个单词</span>
                      <span>
                        {m}/{f.words.length} 掌握
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* 方法六式（可折叠：新手默认展开，老用户一键折叠不占屏） */}
      <section className="surface-card rounded-3xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMethods((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-soft)]/60 transition-colors"
          aria-expanded={showMethods}
        >
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--brand)]" />
            <span className="font-black text-base sm:text-lg">图像记忆法 · 方法六式</span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-muted">
            {showMethods ? '收起' : '展开了解'}
            <ChevronDown className={`w-4 h-4 transition-transform ${showMethods ? 'rotate-180' : ''}`} />
          </span>
        </button>

        {showMethods && (
          <div className="px-5 pb-5 pt-1 grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5 border-t border-[var(--ink-line)]">
            {methods.map((m) => (
              <div key={m.title} className="rounded-2xl surface-soft p-4 space-y-2 mt-3">
                <span
                  className="w-9 h-9 rounded-xl ink-border flex items-center justify-center"
                  style={{ backgroundColor: m.color }}
                >
                  <m.icon className="w-4 h-4 text-white" />
                </span>
                <h3 className="font-black text-base">{m.title}</h3>
                <p className="text-xs text-muted leading-relaxed">{m.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
