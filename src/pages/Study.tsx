import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Compass,
  Eye,
  HelpCircle,
  Quote,
  RefreshCw,
  RotateCcw,
  Search,
  Swords,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { allWords, families } from '../data/families';
import { getFamilyMode } from '../data/packs';
import type { FamilyWord, ReviewRating, WordFamily } from '../types';
import { speak } from '../lib/audioPlayer';
import { formatRimeLabel, segmentCustomStory, splitWordRoot } from '../lib/format';
import { formatNextInterval } from '../lib/srs';
import { getCachedDictionary, loadDictionary, lookup, type Dictionary } from '../lib/dictionary';
import { useProgressCtx } from '../hooks/progressContext';
import { useActivePack } from '../hooks/useActivePack';
import SceneImage from '../components/SceneImage';
import InfoTip from '../components/InfoTip';
import PackSwitcher from '../components/PackSwitcher';

type Step = 'scene' | 'cards' | 'done';

interface StudyItem {
  word: FamilyWord;
  family: WordFamily;
}

const familyById = new Map(families.map((f) => [f.id, f]));

export default function Study() {
  const [params, setParams] = useSearchParams();
  const modeParam = params.get('mode');
  const familyParam = params.get('family');
  const { progress, dueWords } = useProgressCtx();
  const { activePack, setActivePack, activePackMeta, packFamilies, packWordSet } = useActivePack();

  const packDueWords = useMemo(
    () => (activePack === 'all' ? dueWords : dueWords.filter((w) => packWordSet.has(w.toLowerCase()))),
    [activePack, dueWords, packWordSet],
  );

  // 优先响应直达 URL 的 ?family=，否则在当前选中词包内定位首个未完成词族
  const defaultFamilyId = useMemo(() => {
    if (familyParam && familyById.has(familyParam)) return familyParam;
    if (!packFamilies.length) return null;
    const unfinished = packFamilies.find((f) => !f.words.every((w) => progress[w.word]?.mastered));
    return (unfinished ?? packFamilies[0]).id;
  }, [familyParam, packFamilies, progress]);

  const isReviewMode = modeParam === 'review';

  if (!defaultFamilyId && !isReviewMode) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-6 sm:py-8 space-y-6">
        <PackSwitcher showInfoTip />
        <div className="surface-card rounded-3xl p-10 sm:p-14 text-center space-y-4">
          <span
            className="w-12 h-12 mx-auto rounded-2xl text-white ink-border flex items-center justify-center"
            style={{ backgroundColor: activePackMeta?.color ?? 'var(--brand)' }}
          >
            <Compass className="w-6 h-6" />
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-black">{activePackMeta?.name ?? '当前词包'}</h1>
            <p className="text-xs font-bold text-muted">词包内容即将上线，暂可先学习其他词包</p>
          </div>
          <div className="flex items-center justify-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActivePack('classic')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--brand)] text-white text-sm font-bold ink-border hard-shadow-sm"
            >
              学习经典 378 族
            </button>
            <button
              type="button"
              onClick={() => setActivePack('all')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--surface)] text-sm font-bold ink-border hard-shadow-sm"
            >
              查看全部词包
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sessionKey = isReviewMode
    ? `review-${activePack}-${packDueWords.length > 0 ? 'due' : 'empty'}`
    : `fam-${activePack}-${defaultFamilyId}`;

  return (
    <StudySession
      key={sessionKey}
      isReviewMode={isReviewMode}
      familyId={defaultFamilyId}
      packFamilies={packFamilies}
      packDueWords={packDueWords}
      onSelectFamily={(id) => setParams({ family: id })}
      onSelectReview={() => setParams({ mode: 'review' })}
      onClearFamily={() => setParams({})}
    />
  );
}

function StudySession({
  isReviewMode,
  familyId,
  packFamilies,
  packDueWords,
  onSelectFamily,
  onSelectReview,
  onClearFamily,
}: {
  isReviewMode: boolean;
  familyId: string | null;
  packFamilies: WordFamily[];
  packDueWords: string[];
  onSelectFamily: (id: string) => void;
  onSelectReview: () => void;
  onClearFamily: () => void;
}) {
  const {
    progress,
    stories,
    meta,
    autoPlay,
    setAutoPlay,
    markReview,
    toggleBookmark,
  } = useProgressCtx();
  const { activePack, setActivePack, packWords } = useActivePack();

  const family = (familyId ? familyById.get(familyId) : undefined) ?? packFamilies[0] ?? families[0];
  const unitLabel = getFamilyMode(family) === 'scene' ? '幕' : '族';

  // 构建学习队列：复习模式取当前词包到期词（连带所属词族插画与故事），词族模式取本族全词
  const initialQueue = useMemo<StudyItem[]>(() => {
    if (isReviewMode) {
      const targetWords = packDueWords.slice(0, 20);
      const sourceWords = activePack === 'all' ? allWords : packWords;
      const items: StudyItem[] = [];
      for (const wKey of targetWords) {
        const hit = sourceWords.find((x) => x.word === wKey) ?? allWords.find((x) => x.word === wKey);
        if (!hit) continue;
        const fam = familyById.get(hit.familyId);
        if (!fam) continue;
        items.push({ word: hit, family: fam });
      }
      return items;
    }
    return family ? family.words.map((w) => ({ word: w, family })) : [];
  }, [isReviewMode, packDueWords, activePack, packWords, family]);

  const [queue, setQueue] = useState<StudyItem[]>(initialQueue);
  const [step, setStep] = useState<Step>(() => (isReviewMode ? 'cards' : 'scene'));
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [peekScene, setPeekScene] = useState(false);
  const [results, setResults] = useState<Record<string, ReviewRating>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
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

  const current = queue[idx];
  const entry = current ? lookup(dict, current.word.word) : undefined;
  const currentWp = current ? progress[current.word.word] : undefined;

  const customStory = stories[family.id] ?? '';
  const activeStorySegs = useMemo(
    () => (customStory.trim() ? segmentCustomStory(customStory, family) : family.story),
    [customStory, family],
  );

  // 下一族未完成（优先当前词包内推进）
  const nextUnfinished = useMemo(() => {
    const scopeList = packFamilies.length ? packFamilies : families;
    const curIdx = scopeList.findIndex((f) => f.id === family.id);
    if (curIdx < 0) {
      return scopeList.find((f) => !f.words.every((w) => progress[w.word]?.mastered));
    }
    return scopeList
      .slice(curIdx + 1)
      .concat(scopeList.slice(0, curIdx))
      .find((f) => !f.words.every((w) => progress[w.word]?.mastered));
  }, [packFamilies, family.id, progress]);

  const flipCard = useCallback(() => {
    setFlipped((prev) => {
      const next = !prev;
      if (next && autoPlay && current) {
        speak(current.word.word);
      }
      return next;
    });
  }, [autoPlay, current]);

  const rate = useCallback(
    (rating: ReviewRating) => {
      if (!current) return;
      markReview(current.word.word, rating);
      setResults((r) => ({ ...r, [current.word.word]: rating }));
      setPeekScene(false);
      if (idx + 1 < queue.length) {
        setIdx((i) => i + 1);
        setFlipped(false);
      } else {
        setStep('done');
      }
    },
    [current, idx, queue.length, markReview],
  );

  // PC 端全键盘快捷操作：Space 翻面，1/2/3 评级，R 重听发音，I 瞄一眼画面
  useEffect(() => {
    if (step !== 'cards' || pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        flipCard();
      } else if (e.key === '1') {
        rate('again');
      } else if (e.key === '2') {
        rate('hard');
      } else if (e.key === '3') {
        rate('good');
      } else if (e.key.toLowerCase() === 'r' && current) {
        speak(current.word.word);
      } else if (e.key.toLowerCase() === 'i') {
        setPeekScene((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, pickerOpen, flipCard, rate, current]);

  const filteredFamilies = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return packFamilies.slice(0, 30);
    return packFamilies
      .filter(
        (f) =>
          f.title.toLowerCase().includes(q) ||
          f.rime.toLowerCase().includes(q) ||
          (f.chapter && f.chapter.toLowerCase().includes(q)) ||
          f.words.some((w) => w.word.toLowerCase().includes(q) || w.cn.toLowerCase().includes(q)),
      )
      .slice(0, 30);
  }, [packFamilies, pickerQuery]);

  const missedItems = useMemo(
    () => queue.filter((item) => results[item.word.word] === 'again' || results[item.word.word] === 'hard'),
    [queue, results],
  );
  const goodCount = queue.filter((item) => results[item.word.word] === 'good').length;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-8 space-y-5">
      {/* 全站词包切换条 */}
      <PackSwitcher
        onChange={(nextPack) => {
          setActivePack(nextPack);
          if (!isReviewMode) onClearFamily();
        }}
      />

      {/* 顶部模式栏（取代原本 378 个横向滚动按钮） */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[var(--surface)] ink-border hard-shadow-sm font-bold text-sm"
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: isReviewMode ? 'var(--brand)' : family.color }}
            />
            <span className="truncate max-w-[170px] sm:max-w-[260px]">
              {isReviewMode ? `SRS 到期复习（${queue.length} 词）` : `${formatRimeLabel(family)} · ${family.title}`}
            </span>
            <ChevronDown className="w-4 h-4 text-muted shrink-0" />
          </button>

          {!isReviewMode && packDueWords.length > 0 && (
            <button
              type="button"
              onClick={onSelectReview}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl surface-soft text-xs font-black text-[var(--brand)] hover:opacity-85 tabular-nums"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              去复习 {packDueWords.length} 词
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoPlay(!autoPlay)}
            className="min-h-[40px] px-3 rounded-xl bg-[var(--surface)] ink-border-subtle inline-flex items-center gap-1.5 text-xs font-bold text-muted"
            aria-label="翻卡自动发音开关"
          >
            {autoPlay ? <Volume2 className="w-3.5 h-3.5 text-[var(--ok)]" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{autoPlay ? '翻面自动读' : '静音翻面'}</span>
          </button>
          <InfoTip
            align="right"
            text="先看插画与故事 10 秒成像，再翻卡回忆英文并按真实记忆度选择「没想起 / 模糊 / 想起来了」，系统将按艾宾浩斯节奏自动安排下次复习。PC 快捷键：Space 翻面、1/2/3 评级、R 重听、I 看画面。"
          />
        </div>
      </div>

      {/* 复习模式空状态 */}
      {isReviewMode && queue.length === 0 && (
        <div className="surface-card rounded-3xl p-10 text-center space-y-4">
          <div className="text-4xl">✨</div>
          <h2 className="text-xl font-black">今日到期词已全部清空</h2>
          {packFamilies.length > 0 ? (
            <button
              type="button"
              onClick={() => onSelectFamily((packFamilies[0] ?? family).id)}
              className="min-h-[46px] inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm"
            >
              继续学：{(packFamilies[0] ?? family).title} <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setActivePack('classic');
                onClearFamily();
              }}
              className="min-h-[46px] inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm"
            >
              学习经典 378 族 <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* 第一步：场景成像 */}
      {step === 'scene' && !isReviewMode && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          <div className="md:col-span-6 min-w-0 aspect-[3/2] rounded-3xl overflow-hidden surface-card">
            <SceneImage src={family.scene} alt={family.title} className="w-full h-full object-cover block" zoomable />
          </div>
          <div className="md:col-span-6 min-w-0 space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="text-xs font-black px-3 py-1 rounded-full text-white ink-border"
                style={{ backgroundColor: family.color }}
              >
                第 1 步 · 画面成像
              </span>
              {family.chapter && (
                <span className="text-xs font-bold px-2.5 py-1 rounded-full surface-soft text-muted">
                  {family.chapter}
                </span>
              )}
              {customStory.trim() && (
                <span className="text-xs font-bold px-2.5 py-1 rounded-full surface-soft text-[var(--ok)]">
                  正使用你的自编故事
                </span>
              )}
            </div>

            <h1 className="text-2xl font-black">{family.title}</h1>

            <div className="surface-card-sm rounded-2xl p-5">
              <p className="story-font text-lg sm:text-xl leading-loose">
                {activeStorySegs.map((seg, i) =>
                  seg.word ? (
                    <button
                      key={i}
                      type="button"
                      onClick={() => speak(seg.word!)}
                      className="px-1 mx-0.5 rounded font-bold hover:opacity-80"
                      style={{ backgroundColor: `${family.color}22`, color: family.color }}
                    >
                      {seg.text}
                    </button>
                  ) : (
                    <span key={i}>{seg.text}</span>
                  ),
                )}
              </p>
            </div>

            <p className="text-xs text-muted flex items-start gap-2">
              <Quote className="w-4 h-4 mt-0.5 shrink-0" style={{ color: family.color }} />
              盯着插画在脑中演一遍剧情（点击彩字可提前听音），准备好就开始翻卡回忆。
            </p>

            <button
              type="button"
              onClick={() => setStep('cards')}
              className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl text-white font-bold ink-border hard-shadow hard-shadow-none-hover"
              style={{ backgroundColor: family.color }}
            >
              画面记住了，开始翻卡（{family.words.length} 词） <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 第二步：SRS 记忆翻卡 */}
      {step === 'cards' && current && (
        <div className="space-y-5">
          {/* 进度条 */}
          <div className="flex items-center gap-3">
            <span className="text-xs sm:text-sm font-black text-muted tabular-nums shrink-0">
              {idx + 1} / {queue.length}
            </span>
            <div className="flex-1 h-2.5 rounded-full surface-soft overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${((idx + (flipped ? 0.5 : 0)) / queue.length) * 100}%`,
                  backgroundColor: current.family.color,
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => setPeekScene((v) => !v)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ink-border-subtle transition-colors ${
                peekScene ? 'bg-[var(--ink)] text-[var(--paper)]' : 'bg-[var(--surface)] text-muted'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              {peekScene ? '收起画面' : '瞄一眼画面'}
            </button>
          </div>

          {/* 可选场景画面锚点（强化图像回忆） */}
          {peekScene && (
            <div className="max-w-xl mx-auto surface-card-sm rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-5 items-center">
              <div className="sm:col-span-2 min-w-0 aspect-[3/2] sm:aspect-auto sm:h-full overflow-hidden">
                <SceneImage
                  src={current.family.scene}
                  alt={current.family.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="sm:col-span-3 min-w-0 p-3.5 space-y-1">
                <p className="text-xs font-black" style={{ color: current.family.color }}>
                  {formatRimeLabel(current.family)} · {current.family.title}
                </p>
                <p className="story-font text-sm leading-relaxed text-muted">
                  {(stories[current.family.id]?.trim()
                    ? stories[current.family.id]
                    : current.family.story.map((s) => s.text).join(''))}
                </p>
              </div>
            </div>
          )}

          {/* 3D 翻卡主体 */}
          <div
            className="flip-card max-w-xl mx-auto cursor-pointer select-none"
            onClick={flipCard}
            role="button"
            tabIndex={0}
            aria-label={flipped ? '翻回正面' : '翻转查看英文'}
          >
            <div className={`flip-inner min-h-[290px] sm:min-h-[330px] ${flipped ? 'flipped' : ''}`}>
              {/* 正面：中文提示 */}
              <div className="flip-face surface-card rounded-3xl flex flex-col items-center justify-center p-6 sm:p-8 text-center">
                <span className="text-xs font-black tracking-widest text-subtle mb-3">
                  {isReviewMode ? 'SRS 到期复习 · 回忆英文' : '看中文 · 回忆英文'}
                </span>
                <p className="text-3xl sm:text-4xl font-black mb-3 leading-snug">{current.word.cn}</p>
                {(() => {
                  const curMode = getFamilyMode(current.family);
                  if (curMode === 'scene') {
                    return (
                      <p className="text-xs sm:text-sm text-muted mb-6 flex items-center justify-center gap-1.5 flex-wrap">
                        <span>来自「{current.family.title}」</span>
                        <span className="font-mono font-black px-2 py-0.5 rounded surface-soft">
                          {current.family.chapter ?? formatRimeLabel(current.family)}
                        </span>
                      </p>
                    );
                  }
                  return (
                    <p className="text-xs sm:text-sm text-muted mb-6">
                      来自「{current.family.title}」 · {curMode === 'root' ? '词根' : '共同词根'}{' '}
                      <span className="font-mono font-black px-1.5 py-0.5 rounded surface-soft">
                        {current.family.rime}
                      </span>
                    </p>
                  );
                })()}
                <span className="text-xs px-3.5 py-1.5 rounded-full surface-soft font-bold text-muted">
                  点击卡片翻面
                </span>
              </div>

              {/* 背面：英文 + 音标 + 例句 + 收藏 */}
              <div
                className="flip-face flip-back rounded-3xl ink-border hard-shadow flex flex-col items-center justify-center p-6 sm:p-8 text-white text-center relative"
                style={{ backgroundColor: current.family.color }}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleBookmark(current.word.word);
                  }}
                  aria-label="收藏单词"
                  className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                >
                  <Bookmark
                    className={`w-4 h-4 ${
                      meta.bookmarks.includes(current.word.word.toLowerCase()) ? 'fill-current text-amber-200' : ''
                    }`}
                  />
                </button>

                <p className="font-mono font-black text-3xl sm:text-5xl tracking-wide mb-2 break-all max-w-full">
                  {(() => {
                    if (getFamilyMode(current.family) === 'root') {
                      const rp = splitWordRoot(current.word, current.family);
                      if (rp.matched) {
                        return (
                          <>
                            <span className="opacity-80">{rp.before}</span>
                            <span className="underline decoration-2 underline-offset-4">{rp.match}</span>
                            <span className="opacity-80">{rp.after}</span>
                          </>
                        );
                      }
                    }
                    return current.word.display;
                  })()}
                </p>

                <div className="flex items-center justify-center gap-3 text-white/90 text-sm font-mono mb-1.5 flex-wrap">
                  {entry?.us && <span>美 /{entry.us}/</span>}
                  {entry?.uk && entry.uk !== entry.us && <span>英 /{entry.uk}/</span>}
                </div>

                <p className="text-white/90 font-bold text-base mb-1">{current.word.cn}</p>

                {current.word.note && (
                  <p className="text-white/90 text-xs mb-2 bg-black/15 px-3 py-1 rounded-xl max-w-md">
                    {current.word.note}
                  </p>
                )}

                {entry?.ex?.[0] && (
                  <p className="text-white/85 text-xs leading-relaxed max-w-md line-clamp-2 mt-1 mb-3 bg-black/15 px-3 py-1.5 rounded-xl">
                    {entry.ex[0].en}
                  </p>
                )}

                <div className="flex items-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speak(current.word.word, 'us');
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/20 hover:bg-white/30 font-bold text-xs"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> 美音
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speak(current.word.word, 'uk');
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/20 hover:bg-white/30 font-bold text-xs"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> 英音
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SRS 三档评级按钮（带真实下次复习间隔提示） */}
          <div className="max-w-xl mx-auto grid grid-cols-3 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => rate('again')}
              className="min-h-[58px] flex flex-col items-center justify-center gap-0.5 px-2 py-2.5 rounded-2xl bg-[var(--surface)] ink-border hard-shadow-sm hard-shadow-none-hover text-[var(--danger)]"
            >
              <span className="inline-flex items-center gap-1 font-black text-sm">
                <X className="w-4 h-4" /> 没想起
              </span>
              <span className="text-[11px] font-bold opacity-75 tabular-nums">
                {formatNextInterval('again', currentWp)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => rate('hard')}
              className="min-h-[58px] flex flex-col items-center justify-center gap-0.5 px-2 py-2.5 rounded-2xl bg-[var(--surface)] ink-border hard-shadow-sm hard-shadow-none-hover text-[var(--warn)]"
            >
              <span className="inline-flex items-center gap-1 font-black text-sm">
                <HelpCircle className="w-4 h-4" /> 模糊
              </span>
              <span className="text-[11px] font-bold opacity-80 tabular-nums">
                {formatNextInterval('hard', currentWp)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => rate('good')}
              className="min-h-[58px] flex flex-col items-center justify-center gap-0.5 px-2 py-2.5 rounded-2xl bg-[var(--ok)] text-white ink-border hard-shadow-sm hard-shadow-none-hover"
            >
              <span className="inline-flex items-center gap-1 font-black text-sm">
                <Check className="w-4 h-4" /> 想起来了
              </span>
              <span className="text-[11px] font-bold text-white/85 tabular-nums">
                {formatNextInterval('good', currentWp)}
              </span>
            </button>
          </div>

          <p className="hidden sm:block text-center text-xs text-subtle">
            快捷键：Space 翻面 · 1 没想起 · 2 模糊 · 3 想起来了 · R 重听 · I 瞄画面
          </p>
        </div>
      )}

      {/* 第三步：本轮结算 */}
      {step === 'done' && (
        <div className="max-w-xl mx-auto text-center surface-card rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="text-5xl">{goodCount === queue.length ? '🎉' : '💪'}</div>
          <div>
            <h2 className="text-2xl font-black">{isReviewMode ? '本轮复习完成' : `本${unitLabel}翻卡完成`}</h2>
            <p className="text-sm text-muted mt-1 tabular-nums">
              共 {queue.length} 词，清晰回忆 {goodCount} 词
              {missedItems.length > 0 ? `，需加强 ${missedItems.length} 词` : ''}
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {queue.map(({ word }) => {
              const r = results[word.word];
              const cls =
                r === 'good'
                  ? 'bg-[var(--ok)]/15 text-[var(--ok)]'
                  : r === 'hard'
                    ? 'bg-[var(--warn)]/15 text-[var(--warn)]'
                    : 'bg-[var(--danger)]/15 text-[var(--danger)]';
              return (
                <button
                  key={word.word}
                  type="button"
                  onClick={() => speak(word.word)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-black ink-border-subtle ${cls}`}
                >
                  {word.display}
                </button>
              );
            })}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            {missedItems.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setQueue(missedItems);
                  setIdx(0);
                  setFlipped(false);
                  setResults({});
                  setStep('cards');
                }}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
              >
                <RotateCcw className="w-4 h-4" /> 只重刷这 {missedItems.length} 个弱词
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIdx(0);
                  setFlipped(false);
                  setResults({});
                  setStep(isReviewMode ? 'cards' : 'scene');
                }}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--surface)] font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
              >
                <RotateCcw className="w-4 h-4" /> 再来一遍
              </button>
            )}

            {!isReviewMode ? (
              <Link
                to={`/quiz?family=${family.id}`}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
                style={{ backgroundColor: family.color }}
              >
                <Swords className="w-4 h-4" /> 立即测这{unitLabel}
              </Link>
            ) : (
              <Link
                to="/families"
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--ok)] text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
              >
                去学新词族 <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>

          {!isReviewMode && nextUnfinished && (
            <button
              type="button"
              onClick={() => onSelectFamily(nextUnfinished.id)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl surface-soft font-bold text-sm hover:opacity-85"
            >
              直接学下一{getFamilyMode(nextUnfinished) === 'scene' ? '幕' : '族'}未学：{nextUnfinished.title}{' '}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* 词族速选弹窗（替代 378 横向滚动墙） */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl surface-card overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[var(--ink-line)] flex items-center gap-2">
              <Search className="w-4 h-4 text-subtle shrink-0" />
              <input
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="搜词族、单词或中文快速切换…"
                autoFocus
                className="flex-1 bg-transparent text-sm font-medium outline-none"
              />
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[var(--surface-soft)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-3 space-y-1.5">
              {packDueWords.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    onSelectReview();
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--brand)]/10 text-[var(--brand)] font-black text-sm"
                >
                  <span className="inline-flex items-center gap-2">
                    <RefreshCw className="w-4 h-4" /> SRS 到期复习队列
                  </span>
                  <span className="tabular-nums">{packDueWords.length} 词</span>
                </button>
              )}
              {filteredFamilies.length === 0 ? (
                <p className="py-6 text-center text-xs font-bold text-muted">当前词包下没有匹配的条目</p>
              ) : (
                filteredFamilies.map((f) => {
                  const m = f.words.filter((w) => progress[w.word]?.mastered).length;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        onSelectFamily(f.id);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-left transition-colors ${
                        !isReviewMode && f.id === family.id ? 'surface-soft font-black' : 'hover:bg-[var(--surface-soft)]'
                      }`}
                    >
                      <span className="min-w-0 flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                        <span className="text-xs font-mono font-black text-muted shrink-0">{formatRimeLabel(f)}</span>
                        <span className="text-sm font-bold truncate">{f.title}</span>
                      </span>
                      <span className="text-xs text-subtle tabular-nums shrink-0">
                        {m}/{f.words.length}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
