import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  PartyPopper,
  Play,
  Search,
  SlidersHorizontal,
  Sprout,
  X,
} from 'lucide-react';
import { useProgressCtx } from '../hooks/progressContext';
import { useActivePack } from '../hooks/useActivePack';
import { formatFamilyBadge } from '../lib/format';
import {
  EXAM_FILTER_ORDER,
  getCachedDictionary,
  getFamilyExamTags,
  loadDictionary,
  type Dictionary,
} from '../lib/dictionary';
import SceneImage from '../components/SceneImage';
import InfoTip from '../components/InfoTip';
import PackSwitcher from '../components/PackSwitcher';

type FilterKey = 'all' | 'active' | 'due' | 'todo' | 'done';
type SortKey = 'default' | 'progress' | 'shortest' | 'due';

const PAGE_SIZE = 24;

export default function Families() {
  const { progress, dueWords } = useProgressCtx();
  const { setActivePack, activePackMeta, packFamilies, packWordSet } = useActivePack();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [examFilter, setExamFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('default');
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [dict, setDict] = useState<Dictionary | null>(() => getCachedDictionary());

  useEffect(() => {
    if (dict) return;
    let alive = true;
    loadDictionary().then((d) => {
      if (alive) setDict(d);
    });
    return () => {
      alive = false;
    };
  }, [dict]);

  const enriched = useMemo(() => {
    const dueSet = new Set(dueWords);
    return packFamilies.map((f, index) => {
      let mastered = 0;
      let started = false;
      let dueCount = 0;
      for (const w of f.words) {
        const wp = progress[w.word];
        if (wp) {
          started = true;
          if (wp.mastered) mastered++;
        }
        if (dueSet.has(w.word)) dueCount++;
      }
      const done = f.words.length > 0 && mastered === f.words.length;
      const examTags = getFamilyExamTags(dict, f);
      return { family: f, index, mastered, started, dueCount, done, examTags };
    });
  }, [packFamilies, progress, dueWords, dict]);

  const packMasteredCount = useMemo(() => {
    let count = 0;
    for (const w of packWordSet) {
      if (progress[w]?.mastered) count++;
    }
    return count;
  }, [packWordSet, progress]);

  const counts = useMemo(() => {
    let done = 0;
    let active = 0;
    let due = 0;
    let todo = 0;
    for (const x of enriched) {
      if (x.done) done++;
      else todo++;
      if (x.started && !x.done) active++;
      if (x.dueCount > 0) due++;
    }
    return { all: enriched.length, active, due, todo, done };
  }, [enriched]);

  const nextItem = useMemo(
    () => enriched.find((x) => x.started && !x.done) ?? enriched.find((x) => !x.done),
    [enriched],
  );
  const allDone = enriched.length > 0 && counts.done === enriched.length;
  const packUniqueCount = packWordSet.size;
  const overallPct = packUniqueCount ? Math.round((packMasteredCount / packUniqueCount) * 100) : 0;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = enriched.filter((x) => {
      if (filter === 'active' && !(x.started && !x.done)) return false;
      if (filter === 'due' && x.dueCount === 0) return false;
      if (filter === 'todo' && x.done) return false;
      if (filter === 'done' && !x.done) return false;
      if (examFilter !== 'all' && !x.examTags.includes(examFilter)) return false;
      if (q) {
        const hitMeta =
          x.family.rime.toLowerCase().includes(q) ||
          x.family.title.toLowerCase().includes(q) ||
          x.family.subtitle.toLowerCase().includes(q) ||
          (x.family.chapter && x.family.chapter.toLowerCase().includes(q));
        const hitWord = x.family.words.some(
          (w) =>
            w.word.toLowerCase().includes(q) ||
            w.cn.toLowerCase().includes(q) ||
            (w.note && w.note.toLowerCase().includes(q)),
        );
        if (!hitMeta && !hitWord) return false;
      }
      return true;
    });

    list = [...list];
    if (sortBy === 'default') {
      list.sort((a, b) => Number(a.done) - Number(b.done) || a.index - b.index);
    } else if (sortBy === 'due') {
      list.sort((a, b) => b.dueCount - a.dueCount || Number(a.done) - Number(b.done) || a.index - b.index);
    } else if (sortBy === 'shortest') {
      list.sort((a, b) => a.family.words.length - b.family.words.length || a.index - b.index);
    } else if (sortBy === 'progress') {
      list.sort((a, b) => b.mastered / b.family.words.length - a.mastered / a.family.words.length);
    }
    return list;
  }, [enriched, filter, examFilter, query, sortBy]);

  const visibleList = filtered.slice(0, visibleCount);

  const tabs: { key: FilterKey; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: counts.all },
    { key: 'active', label: '学习中', count: counts.active },
    { key: 'due', label: '待复习', count: counts.due },
    { key: 'todo', label: '未完成', count: counts.todo },
    { key: 'done', label: '已完成', count: counts.done },
  ];

  const resetPaging = () => setVisibleCount(PAGE_SIZE);

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-9 space-y-6">
      {/* 标题行 */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl sm:text-3xl font-black">词族广场</h1>
          <InfoTip text="支持按词包切换学习内容：押韵词族沿 X/Y 轴成串记，剧情词包按章节场景成组记。支持英文、中文、词根与考试学段秒级检索。" />
        </div>
        <span className="text-xs font-bold text-muted tabular-nums">
          已掌握 {packMasteredCount}/{packUniqueCount} · 完成 {counts.done}/{packFamilies.length} 组
        </span>
      </div>

      {/* 词包切换器 */}
      <PackSwitcher showInfoTip />

      {/* 空词包优雅占位 */}
      {packFamilies.length === 0 ? (
        <div className="surface-card rounded-3xl p-10 sm:p-14 text-center space-y-4">
          <span
            className="w-12 h-12 mx-auto rounded-2xl text-white ink-border flex items-center justify-center"
            style={{ backgroundColor: activePackMeta?.color ?? 'var(--brand)' }}
          >
            <Compass className="w-6 h-6" />
          </span>
          <div className="space-y-1">
            <p className="font-black text-xl">{activePackMeta?.name ?? '该词包'}</p>
            <p className="text-xs font-bold text-muted">内容正在制作中，上线后即可在此按幕解锁</p>
          </div>
          <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
            <button
              type="button"
              onClick={() => setActivePack('classic')}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[var(--brand)] text-white text-sm font-bold ink-border hard-shadow-sm"
            >
              学习经典 378 族
            </button>
            <button
              type="button"
              onClick={() => setActivePack('all')}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[var(--surface)] text-sm font-bold ink-border hard-shadow-sm"
            >
              查看全部词包
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 继续学习横幅 */}
          {allDone ? (
            <div className="flex items-center gap-4 surface-card rounded-3xl p-4 sm:p-5">
              <div className="w-11 h-11 rounded-2xl bg-[var(--ok)] text-white flex items-center justify-center ink-border shrink-0">
                <PartyPopper className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-black text-base sm:text-lg">当前词包已全部学完</p>
                <p className="text-xs text-muted tabular-nums">已掌握 {packMasteredCount}/{packUniqueCount} 个词</p>
              </div>
              <Link
                to="/quiz"
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ok)] text-white text-sm font-bold ink-border hard-shadow-sm"
              >
                去巩固 <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            nextItem && (
              <Link
                to={`/family/${nextItem.family.id}`}
                className="block surface-card rounded-3xl p-4 sm:p-5 hover:-translate-y-0.5 transition-transform group"
              >
                <div className="flex items-center gap-3.5 sm:gap-4">
                  <div
                    className="w-11 h-11 rounded-2xl text-white flex items-center justify-center ink-border shrink-0"
                    style={{ backgroundColor: nextItem.family.color }}
                  >
                    <Play className="w-5 h-5 fill-current" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-muted tabular-nums">
                      {nextItem.started ? '继续学习' : '下一站'} · 第 {nextItem.index + 1} 组 · 进度 {overallPct}%
                    </p>
                    <p className="font-black text-base sm:text-lg truncate group-hover:underline">
                      {nextItem.family.title}
                    </p>
                    <div className="mt-2 h-2 rounded-full surface-soft overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${overallPct}%`, backgroundColor: nextItem.family.color }}
                      />
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-subtle shrink-0 group-hover:translate-x-1 transition-transform" />
                </div>
              </Link>
            )
          )}

      {/* 搜索 + 筛选栏 */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 min-h-[44px] px-3.5 rounded-2xl bg-[var(--surface)] ink-border">
            <Search className="w-4 h-4 text-subtle shrink-0" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                resetPaging();
              }}
              placeholder="搜词族、英文单词或中文释义…"
              className="flex-1 bg-transparent text-sm font-medium outline-none placeholder:text-subtle"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  resetPaging();
                }}
                aria-label="清除搜索"
                className="w-7 h-7 rounded-lg inline-flex items-center justify-center hover:bg-[var(--surface-soft)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`min-h-[44px] px-3.5 rounded-2xl ink-border text-sm font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
              showFilters || examFilter !== 'all' || sortBy !== 'default'
                ? 'bg-[var(--ink)] text-[var(--paper)]'
                : 'bg-[var(--surface)]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">学段与排序</span>
          </button>
        </div>

        {/* 状态 Tab 条（移动端横向滑动不折行） */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setFilter(t.key);
                resetPaging();
              }}
              className={`min-h-[40px] shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold ink-border transition-colors ${
                filter === t.key
                  ? 'bg-[var(--ink)] text-[var(--paper)]'
                  : 'bg-[var(--surface)] text-muted hover:text-[var(--ink)]'
              }`}
            >
              {t.label}
              <span
                className={`text-xs px-1.5 py-0.2 rounded-full font-black tabular-nums ${
                  filter === t.key ? 'bg-white/20' : 'surface-soft'
                }`}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>

        {/* 展开：学段 + 排序 */}
        {showFilters && (
          <div className="surface-card-sm rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-subtle mr-1">学段：</span>
              <button
                type="button"
                onClick={() => {
                  setExamFilter('all');
                  resetPaging();
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  examFilter === 'all' ? 'bg-[var(--brand)] text-white' : 'surface-soft text-muted'
                }`}
              >
                全部
              </button>
              {EXAM_FILTER_ORDER.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setExamFilter(tag);
                    resetPaging();
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    examFilter === tag ? 'bg-[var(--brand)] text-white' : 'surface-soft text-muted'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-subtle mr-1">排序：</span>
              {(
                [
                  ['default', '未完成优先'],
                  ['due', '待复习优先'],
                  ['shortest', '短词族优先'],
                  ['progress', '掌握度优先'],
                ] as [SortKey, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSortBy(k)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    sortBy === k ? 'bg-[var(--ink)] text-[var(--paper)]' : 'surface-soft text-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 卡片网格 */}
      {filtered.length === 0 ? (
        <div className="surface-card rounded-3xl p-12 text-center space-y-2">
          <Sprout className="w-10 h-10 mx-auto text-subtle" />
          <p className="font-black text-lg">没有匹配的词族</p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setExamFilter('all');
              setQuery('');
              resetPaging();
            }}
            className="mt-2 inline-flex px-4 py-2 rounded-xl bg-[var(--brand)] text-white text-xs font-bold"
          >
            重置筛选条件
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {visibleList.map(({ family: f, mastered, done, started, dueCount }) => {
              const pct = Math.round((mastered / f.words.length) * 100);
              return (
                <Link
                  key={f.id}
                  to={`/family/${f.id}`}
                  className={`min-w-0 group surface-card rounded-3xl overflow-hidden hover:-translate-y-1 transition-transform ${
                    done ? 'opacity-80' : ''
                  }`}
                >
                  <div className="aspect-[3/2] overflow-hidden border-b-2 border-[var(--ink-border)] relative">
                    <SceneImage
                      src={f.scene}
                      alt={f.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                    <span
                      className="absolute top-3 left-3 text-xs font-black px-2.5 py-0.5 rounded-full text-white ink-border"
                      style={{ backgroundColor: f.color }}
                    >
                      {formatFamilyBadge(f)}
                    </span>
                    {dueCount > 0 ? (
                      <span className="absolute top-3 right-3 inline-flex items-center gap-1 text-xs font-black px-2.5 py-0.5 rounded-full bg-[var(--brand)] text-white ink-border tabular-nums">
                        <Clock className="w-3 h-3" /> {dueCount} 词待复
                      </span>
                    ) : done ? (
                      <span className="absolute top-3 right-3 inline-flex items-center gap-1 text-xs font-black px-2.5 py-0.5 rounded-full bg-[var(--ok)] text-white ink-border">
                        <CheckCircle2 className="w-3.5 h-3.5" /> 已掌握
                      </span>
                    ) : started ? (
                      <span className="absolute top-3 right-3 text-xs font-black px-2.5 py-0.5 rounded-full bg-[var(--warn)] text-white ink-border">
                        学习中
                      </span>
                    ) : null}
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-black text-base sm:text-lg leading-snug truncate">{f.title}</h3>
                      {f.chapter && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full surface-soft text-subtle shrink-0 max-w-[110px] truncate">
                          {f.chapter}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted mt-0.5 mb-3 truncate">{f.subtitle}</p>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full surface-soft overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: f.color }}
                        />
                      </div>
                      <span className="text-xs font-bold text-muted tabular-nums">
                        {mastered}/{f.words.length}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {f.words.slice(0, 5).map((w) => (
                        <span
                          key={w.word}
                          className="text-xs px-1.5 py-0.5 rounded surface-soft font-mono font-bold text-muted"
                        >
                          {w.display}
                        </span>
                      ))}
                      {f.words.length > 5 && (
                        <span className="text-xs px-1.5 py-0.5 rounded surface-soft font-bold text-subtle tabular-nums">
                          +{f.words.length - 5}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          {visibleCount < filtered.length && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                className="min-h-[44px] px-6 py-2.5 rounded-2xl bg-[var(--surface)] ink-border hard-shadow-sm hard-shadow-none-hover font-bold text-sm tabular-nums"
              >
                加载更多（已显示 {visibleList.length} / {filtered.length}）
              </button>
            </div>
          )}
        </>
      )}
        </>
      )}
    </div>
  );
}
