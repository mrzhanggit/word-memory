import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpenText,
  Check,
  ChevronDown,
  Headphones,
  Lightbulb,
  PartyPopper,
  PenLine,
  Quote,
  RotateCcw,
  Sparkles,
  Square,
  Swords,
  Volume2,
} from 'lucide-react';
import { families } from '../data/families';
import { getFamilyMode, getFamilyPackId, getWordPack } from '../data/packs';
import type { WordFamily } from '../types';
import { playWordSequence, speak, stopAllAudio } from '../lib/audioPlayer';
import {
  formatFamilyBadge,
  segmentCustomStory,
  splitWordMatrix,
  splitWordRoot,
} from '../lib/format';
import { getCachedDictionary, loadDictionary, lookup, type Dictionary } from '../lib/dictionary';
import { useProgressCtx } from '../hooks/progressContext';
import { useAuth } from '../hooks/authContext';
import SceneImage from '../components/SceneImage';
import WordCard from '../components/WordCard';
import InfoTip from '../components/InfoTip';

export default function FamilyDetail() {
  const { id } = useParams();
  const family = useMemo(() => families.find((f) => f.id === id), [id]);

  if (!family) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="font-black text-xl">没有找到这个词族</p>
        <Link
          to="/families"
          className="inline-flex px-5 py-2.5 rounded-xl bg-[var(--brand)] text-white font-bold text-sm"
        >
          返回词族广场
        </Link>
      </div>
    );
  }

  // key={family.id} 彻底杜绝切族时自编故事与选中词串台 Bug
  return <FamilyDetailBody key={family.id} family={family} />;
}

function FamilyDetailBody({ family }: { family: WordFamily }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { progress, stories, meta, saveStory, markSeen, toggleBookmark, resetFamilyProgress } = useProgressCtx();
  const [activeWord, setActiveWord] = useState<string | null>(null);
  const [draftStory, setDraftStory] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [storyTab, setStoryTab] = useState<'book' | 'mine'>('book');
  const [seqPlaying, setSeqPlaying] = useState(false);
  const [expandedCardWord, setExpandedCardWord] = useState<string | null>(null);
  const [dict, setDict] = useState<Dictionary | null>(() => getCachedDictionary());

  const mode = getFamilyMode(family);
  const packId = getFamilyPackId(family);
  const packMeta = getWordPack(packId);

  useEffect(() => {
    if (mode !== 'scene' || dict) return;
    let alive = true;
    loadDictionary().then((d) => {
      if (alive) setDict(d);
    });
    return () => {
      alive = false;
    };
  }, [mode, dict]);

  const storedStory = stories[family.id] ?? '';
  const myStory = draftStory ?? storedStory;
  const hasCustomStory = storedStory.trim().length > 0;

  const wordMap = useMemo(() => new Map(family.words.map((w) => [w.word, w])), [family.words]);
  const masteredCount = family.words.filter((w) => progress[w.word]?.mastered).length;
  const thisDone = family.words.length > 0 && family.words.every((w) => progress[w.word]?.mastered);

  const samePackFamilies = useMemo(
    () => families.filter((f) => getFamilyPackId(f) === packId),
    [packId],
  );
  const idx = samePackFamilies.findIndex((f) => f.id === family.id);
  const safeIdx = idx >= 0 ? idx : 0;
  const nextUnfinished = samePackFamilies
    .slice(safeIdx + 1)
    .concat(samePackFamilies.slice(0, safeIdx + 1))
    .find((f) => !f.words.every((w) => progress[w.word]?.mastered));
  const prevFamily =
    samePackFamilies.length > 1
      ? samePackFamilies[(safeIdx - 1 + samePackFamilies.length) % samePackFamilies.length]
      : null;
  const hasNext = Boolean(nextUnfinished && nextUnfinished.id !== family.id);
  const unitLabel = mode === 'scene' ? '幕' : '族';

  const effectiveStory = useMemo(
    () => (storyTab === 'mine' && hasCustomStory ? segmentCustomStory(storedStory, family) : family.story),
    [storyTab, hasCustomStory, storedStory, family],
  );

  const clickSegment = (word?: string) => {
    if (!word) return;
    setActiveWord((prev) => (prev === word ? null : word));
    setExpandedCardWord(null);
    speak(word);
    markSeen(word);
  };

  const highlightedWord = activeWord ?? expandedCardWord;

  const toggleSequence = () => {
    if (seqPlaying) {
      stopAllAudio();
      setSeqPlaying(false);
      return;
    }
    setSeqPlaying(true);
    playWordSequence(
      family.words.map((w) => w.word),
      (w) => {
        if (w) {
          setActiveWord(w);
          markSeen(w);
        } else {
          setSeqPlaying(false);
        }
      },
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-8 space-y-8">
      {/* 顶部返回与序号 */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" /> 返回
        </button>
        <div className="flex items-center gap-2 text-xs font-bold text-muted tabular-nums">
          <span>
            {packMeta ? `${packMeta.shortName} · ` : ''}第 {safeIdx + 1} / {samePackFamilies.length} {unitLabel}
          </span>
          {masteredCount > 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`确定重置「${family.title}」的本${unitLabel}学习进度吗？`)) {
                  resetFamilyProgress(family.words.map((w) => w.word));
                }
              }}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg surface-soft hover:opacity-80"
              title={`重置本${unitLabel}进度`}
            >
              <RotateCcw className="w-3 h-3" /> 重置
            </button>
          )}
        </div>
      </div>

      {/* 头部：场景插画 + 操作区 */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <div className="md:col-span-7 min-w-0 aspect-[3/2] rounded-3xl overflow-hidden surface-card">
          <SceneImage src={family.scene} alt={family.title} className="w-full h-full object-cover block" zoomable />
        </div>

        <div className="md:col-span-5 min-w-0 space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="inline-block text-xs font-black tracking-wide px-3 py-1 rounded-full text-white ink-border"
              style={{ backgroundColor: family.color }}
            >
              {formatFamilyBadge(family)} · {family.words.length} 词
            </span>
            {family.chapter && (
              <span className="inline-block text-xs font-bold px-2.5 py-1 rounded-full surface-soft text-muted ink-border-subtle">
                {family.chapter}
              </span>
            )}
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-black leading-tight">{family.title}</h1>
            <p className="text-sm text-muted mt-1">{family.subtitle}</p>
          </div>

          <div className="surface-card-sm rounded-2xl p-4 space-y-1.5">
            <div className="flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-[var(--warn)]" />
              <span className="font-black text-sm">记忆诀窍</span>
            </div>
            <p className="text-sm text-muted leading-relaxed">{family.tip}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Link
              to={`/study?family=${family.id}`}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
              style={{ backgroundColor: family.color }}
            >
              <BookOpenText className="w-4 h-4" /> {mode === 'scene' ? '学这幕' : '学这族'}
            </Link>
            <Link
              to={`/quiz?family=${family.id}`}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--surface)] font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
            >
              <Swords className="w-4 h-4" /> {mode === 'scene' ? '测这幕' : '测这族'}
            </Link>
          </div>

          <button
            type="button"
            onClick={toggleSequence}
            className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-bold ink-border transition-colors ${
              seqPlaying ? 'bg-[var(--brand)] text-white' : 'surface-soft hover:opacity-90'
            }`}
          >
            {seqPlaying ? <Square className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
            {seqPlaying ? '停止连播' : `连播本${unitLabel}全部单词（磨耳朵）`}
          </button>

          <p className="text-xs text-subtle text-center tabular-nums">
            本{unitLabel}掌握 {masteredCount}/{family.words.length} 个单词
          </p>
        </div>
      </div>

      {/* 剧情/荒谬故事串联 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Quote className="w-5 h-5" style={{ color: family.color }} />
            <h2 className="text-xl font-black">{mode === 'scene' ? '剧情场景串联' : '荒谬故事串联'}</h2>
            <InfoTip text="点击任意高亮剧情词即可听发音并展开词典卡片；自编故事保存后可在此切换，并自动在学习页与测验页生效。" />
          </div>

          {hasCustomStory && (
            <div className="inline-flex rounded-xl surface-soft p-1 ink-border-subtle text-xs font-bold">
              <button
                type="button"
                onClick={() => setStoryTab('book')}
                className={`px-3 py-1 rounded-lg transition-colors ${
                  storyTab === 'book' ? 'bg-[var(--surface)] shadow-xs' : 'text-muted'
                }`}
              >
                书中故事
              </button>
              <button
                type="button"
                onClick={() => setStoryTab('mine')}
                className={`px-3 py-1 rounded-lg transition-colors ${
                  storyTab === 'mine' ? 'bg-[var(--surface)] shadow-xs' : 'text-muted'
                }`}
              >
                我的故事
              </button>
            </div>
          )}
        </div>

        <div className="surface-card rounded-3xl p-5 sm:p-8 space-y-5">
          <p className="story-font text-xl sm:text-2xl leading-loose">
            {effectiveStory.map((seg, i) =>
              seg.word ? (
                <button
                  key={i}
                  type="button"
                  onClick={() => clickSegment(seg.word)}
                  className={`px-1.5 mx-0.5 rounded-lg font-bold transition-all border-b-2 ${
                    highlightedWord === seg.word
                      ? 'text-white word-glow border-transparent'
                      : 'border-current hover:opacity-75'
                  }`}
                  style={highlightedWord === seg.word ? { backgroundColor: family.color } : { color: family.color }}
                >
                  {seg.text}
                </button>
              ) : (
                <span key={i}>{seg.text}</span>
              ),
            )}
          </p>

          {activeWord && wordMap.get(activeWord) && (
            <div className="space-y-3 pt-2 border-t border-[var(--ink-line)]">
              <div className="inline-flex items-center gap-3 rounded-2xl px-4 py-2.5 ink-border surface-soft">
                <span className="font-mono font-black text-xl sm:text-2xl tracking-wide">
                  {wordMap.get(activeWord)!.display}
                </span>
                <span className="text-sm sm:text-base text-muted font-bold">{wordMap.get(activeWord)!.cn}</span>
                <button
                  type="button"
                  onClick={() => speak(activeWord)}
                  className="w-9 h-9 rounded-full bg-[var(--surface)] flex items-center justify-center hover:opacity-80"
                  aria-label="播放发音"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              <WordCard word={activeWord} color={family.color} />
            </div>
          )}
        </div>
      </section>

      {/* 词族拆词 / 核心词卡区（按 rime / root / scene 三模式自适应） */}
      {mode === 'scene' ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5" style={{ color: family.color }} />
            <h2 className="text-xl font-black">剧情核心词卡</h2>
            <InfoTip text="按剧情出现顺序呈现本幕核心进阶词，含音标、词性释义与词根/联想助记。点击卡片可展开完整例句与原声。" />
          </div>

          <div className="space-y-3">
            {family.words.map((w, wordIdx) => {
              const wp = progress[w.word];
              const mastered = wp?.mastered;
              const bookmarked = meta.bookmarks.includes(w.word.toLowerCase());
              const entry = lookup(dict, w.word);
              const phonetic = entry?.us ? `/${entry.us}/` : entry?.uk ? `/${entry.uk}/` : null;
              const posMatch = entry?.cn?.[0]?.match(/^([a-z]+\.)/i);
              const posTag = posMatch?.[1] ?? entry?.exam?.[0] ?? null;
              const isExpanded = expandedCardWord === w.word;
              const isSelected = isExpanded || activeWord === w.word;

              return (
                <div
                  key={w.word}
                  className={`surface-card-sm rounded-2xl overflow-hidden transition-colors ${
                    isSelected ? 'ring-2 ring-offset-2 ring-offset-[var(--paper)]' : ''
                  }`}
                  style={isSelected ? { ['--tw-ring-color' as string]: family.color } : undefined}
                >
                  <div className="p-3.5 sm:p-4 flex items-start gap-2.5 sm:gap-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        speak(w.word);
                        markSeen(w.word);
                        setActiveWord(null);
                        setExpandedCardWord((prev) => (prev === w.word ? null : w.word));
                      }}
                      className="flex-1 min-w-0 text-left space-y-1.5"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-black text-subtle tabular-nums">
                          {String(wordIdx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-mono font-black text-lg sm:text-xl tracking-wide">
                          {w.display}
                        </span>
                        {phonetic && (
                          <span className="font-mono text-xs text-subtle">{phonetic}</span>
                        )}
                        {posTag && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full surface-soft text-muted">
                            {posTag}
                          </span>
                        )}
                        {mastered && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-black px-2 py-0.5 rounded-full bg-[var(--ok)]/15 text-[var(--ok)]">
                            <Check className="w-3 h-3" /> 已掌握
                          </span>
                        )}
                      </div>

                      <p className="text-sm sm:text-base font-bold text-[var(--ink)]">{w.cn}</p>

                      {w.note && (
                        <p className="text-xs text-muted leading-relaxed surface-soft rounded-xl px-2.5 py-1.5 inline-block max-w-full">
                          {w.note}
                        </p>
                      )}
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          speak(w.word);
                          markSeen(w.word);
                        }}
                        aria-label={`朗读 ${w.word}`}
                        className="w-10 h-10 rounded-xl surface-soft inline-flex items-center justify-center hover:opacity-80"
                      >
                        <Volume2 className="w-4 h-4 text-muted" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleBookmark(w.word)}
                        aria-label={bookmarked ? '取消收藏' : '收藏单词'}
                        className="w-10 h-10 rounded-xl surface-soft inline-flex items-center justify-center hover:opacity-80"
                      >
                        <Bookmark
                          className={`w-4 h-4 ${
                            bookmarked ? 'text-[var(--warn)] fill-current' : 'text-subtle'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveWord(null);
                          setExpandedCardWord((prev) => (prev === w.word ? null : w.word));
                        }}
                        aria-label={isExpanded ? '收起词典详情' : '展开词典详情'}
                        aria-expanded={isExpanded}
                        className="w-10 h-10 rounded-xl inline-flex items-center justify-center hover:bg-[var(--surface-soft)]"
                      >
                        <ChevronDown
                          className={`w-4 h-4 text-subtle transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-2 border-t border-[var(--ink-line)] surface-soft">
                      <WordCard word={w.word} color={family.color} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : mode === 'root' ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-black">词根拆解矩阵</h2>
            <InfoTip text={`高亮共同词根「${family.rime}」，通过前缀与后缀变化派生整组同源词。点击任意行听发音并查看词典。`} />
          </div>

          <div className="surface-card rounded-3xl p-4 sm:p-7">
            <div className="space-y-2">
              {family.words.map((w) => {
                const wp = progress[w.word];
                const mastered = wp?.mastered;
                const bookmarked = meta.bookmarks.includes(w.word.toLowerCase());
                const rootParts = splitWordRoot(w, family);
                const isSelected = activeWord === w.word;
                return (
                  <div
                    key={w.word}
                    className={`flex items-center gap-2 sm:gap-3 rounded-2xl px-2.5 sm:px-3.5 py-2.5 transition-colors ${
                      isSelected ? 'surface-soft ink-border-subtle' : 'hover:bg-[var(--surface-soft)]/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        speak(w.word);
                        markSeen(w.word);
                        setActiveWord(w.word);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2 sm:gap-3 text-left"
                    >
                      <span className="font-mono font-black text-base sm:text-lg px-2.5 py-1 rounded-lg ink-border-subtle bg-[var(--surface)] shrink-0 tracking-wide">
                        {rootParts.matched ? (
                          <>
                            <span className="text-muted">{rootParts.before}</span>
                            <span
                              className="px-0.5 rounded font-black"
                              style={{ backgroundColor: `${family.color}24`, color: family.color }}
                            >
                              {rootParts.match}
                            </span>
                            <span className="text-muted">{rootParts.after}</span>
                          </>
                        ) : (
                          w.display
                        )}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-[var(--ink)] truncate">{w.cn}</span>
                        {w.note && <span className="block text-xs text-subtle truncate">{w.note}</span>}
                      </span>

                      {mastered && <Check className="w-4 h-4 text-[var(--ok)] shrink-0" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleBookmark(w.word)}
                      aria-label={bookmarked ? '取消收藏' : '收藏单词'}
                      className="w-10 h-10 rounded-xl inline-flex items-center justify-center hover:bg-[var(--surface)] shrink-0"
                    >
                      <Bookmark
                        className={`w-4 h-4 ${
                          bookmarked ? 'text-[var(--warn)] fill-current' : 'text-subtle'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        speak(w.word);
                        markSeen(w.word);
                      }}
                      aria-label={`朗读 ${w.word}`}
                      className="w-10 h-10 rounded-xl inline-flex items-center justify-center hover:bg-[var(--surface)] shrink-0"
                    >
                      <Volume2 className="w-4 h-4 text-muted" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-black">X 轴 Y 轴词族矩阵</h2>
            <InfoTip text={`共同词根「${family.rime}」在 X 轴保持不变，沿 Y 轴替换附加字母即可成串记忆。点击任意行听发音并查看词典。`} />
          </div>

          <div className="surface-card rounded-3xl p-4 sm:p-7">
            <div className="space-y-2">
              {family.words.map((w) => {
                const wp = progress[w.word];
                const mastered = wp?.mastered;
                const bookmarked = meta.bookmarks.includes(w.word.toLowerCase());
                const parts = splitWordMatrix(w, family);
                const isSelected = activeWord === w.word;
                return (
                  <div
                    key={w.word}
                    className={`flex items-center gap-2 sm:gap-3 rounded-2xl px-2.5 sm:px-3.5 py-2.5 transition-colors ${
                      isSelected ? 'surface-soft ink-border-subtle' : 'hover:bg-[var(--surface-soft)]/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        speak(w.word);
                        markSeen(w.word);
                        setActiveWord(w.word);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2 sm:gap-3 text-left"
                    >
                      {/* 拆词公式（PC 端完整公式，移动端紧凑公式无横向溢） */}
                      <span className="hidden sm:inline-flex items-center gap-1.5 font-mono font-black text-base shrink-0 min-w-[160px] justify-end">
                        <span style={parts.leftIsRime ? undefined : { color: family.color }}>{parts.left}</span>
                        <span className="text-subtle">+</span>
                        {parts.middle ? (
                          <>
                            <span>{parts.middle}</span>
                            <span className="text-subtle">+</span>
                            <span style={{ color: family.color }}>{parts.right}</span>
                          </>
                        ) : (
                          <span style={parts.rightIsRime ? undefined : { color: family.color }}>{parts.right}</span>
                        )}
                        <span className="text-subtle">=</span>
                      </span>

                      <span className="font-mono font-black text-base sm:text-lg px-2.5 py-0.5 rounded-lg ink-border-subtle bg-[var(--surface)] shrink-0">
                        {w.display}
                      </span>

                      <span className="text-sm font-bold text-muted truncate flex-1">{w.cn}</span>

                      {mastered && <Check className="w-4 h-4 text-[var(--ok)] shrink-0" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleBookmark(w.word)}
                      aria-label={bookmarked ? '取消收藏' : '收藏单词'}
                      className="w-10 h-10 rounded-xl inline-flex items-center justify-center hover:bg-[var(--surface)] shrink-0"
                    >
                      <Bookmark
                        className={`w-4 h-4 ${
                          bookmarked ? 'text-[var(--warn)] fill-current' : 'text-subtle'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        speak(w.word);
                        markSeen(w.word);
                      }}
                      aria-label={`朗读 ${w.word}`}
                      className="w-10 h-10 rounded-xl inline-flex items-center justify-center hover:bg-[var(--surface)] shrink-0"
                    >
                      <Volume2 className="w-4 h-4 text-muted" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 自编故事（保存后同步云端并在学习/测验页生效） */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <PenLine className="w-5 h-5" style={{ color: family.color }} />
          <h2 className="text-xl font-black">我的自编故事</h2>
          <InfoTip text="自己编的荒谬剧情更容易记牢。保存后不仅自动同步，进入「学这族」与「故事填空测验」时也会优先使用你的版本。" />
        </div>

        <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3">
          <textarea
            value={myStory}
            onChange={(e) => {
              setDraftStory(e.target.value);
              setSavedNotice(false);
            }}
            placeholder={`试着用 ${family.words.map((w) => w.cn).join('、')} 编一个荒诞画面……`}
            className="w-full min-h-[104px] rounded-2xl ink-border-subtle p-3.5 story-font text-lg leading-relaxed focus:outline-none focus:border-[var(--ink-border)] surface-soft"
          />
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs text-subtle">
              {user ? `已绑定云同步（${user.email}）` : '暂存本机浏览器，登录后自动云同步'}
            </span>
            <div className="flex items-center gap-2">
              {myStory.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftStory('');
                    saveStory(family.id, '');
                    setStoryTab('book');
                    setSavedNotice(true);
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold surface-soft text-muted"
                >
                  恢复默认
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  saveStory(family.id, myStory);
                  setSavedNotice(true);
                  if (myStory.trim()) setStoryTab('mine');
                }}
                className="min-h-[40px] px-5 py-2 rounded-xl text-white text-sm font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
                style={{ backgroundColor: family.color }}
              >
                {savedNotice ? '已保存 ✓' : '保存并启用'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 词族间导航（移动端居中状态+双列对称按钮，PC端三段横排） */}
      <section className="surface-card rounded-3xl p-4 sm:p-5 space-y-3 sm:space-y-0">
        <div className="text-center sm:hidden">
          {thisDone ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--ok)]">
              <PartyPopper className="w-4 h-4" /> 本{unitLabel}已掌握
            </span>
          ) : (
            <span className="text-xs font-black text-muted tabular-nums">
              本{unitLabel}掌握 {masteredCount}/{family.words.length} 词
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5 sm:gap-3">
          {prevFamily ? (
            <Link
              to={`/family/${prevFamily.id}`}
              className="min-h-[52px] flex items-center gap-2 px-3 sm:px-4 py-2 rounded-2xl bg-[var(--surface)] ink-border hard-shadow-sm hard-shadow-none-hover min-w-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0 text-muted" />
              <span className="min-w-0">
                <span className="block text-[11px] font-bold text-subtle">上一{unitLabel}</span>
                <span className="block text-xs sm:text-sm font-black truncate">
                  {prevFamily.title}
                </span>
              </span>
            </Link>
          ) : (
            <Link
              to="/families"
              className="min-h-[52px] flex items-center gap-2 px-3 sm:px-4 py-2 rounded-2xl bg-[var(--surface)] ink-border hard-shadow-sm hard-shadow-none-hover min-w-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0 text-muted" />
              <span className="text-xs sm:text-sm font-black truncate">词族广场</span>
            </Link>
          )}

          <div className="hidden sm:block text-center shrink-0">
            {thisDone ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-black text-[var(--ok)]">
                <PartyPopper className="w-4 h-4" /> 本{unitLabel}已掌握
              </span>
            ) : (
              <span className="text-sm font-black text-muted tabular-nums">
                {masteredCount}/{family.words.length} 词
              </span>
            )}
          </div>

          {hasNext ? (
            <Link
              to={`/family/${nextUnfinished!.id}`}
              className="min-h-[52px] flex items-center justify-end gap-2 px-3 sm:px-4 py-2 rounded-2xl font-bold text-white ink-border hard-shadow-sm hard-shadow-none-hover min-w-0"
              style={{ backgroundColor: nextUnfinished!.color }}
            >
              <span className="min-w-0 text-right">
                <span className="block text-[11px] font-bold text-white/80">下一{unitLabel}未学</span>
                <span className="block text-xs sm:text-sm font-black truncate">
                  {nextUnfinished!.title}
                </span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          ) : (
            <span className="min-h-[52px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-2xl surface-soft text-xs sm:text-sm font-black text-muted">
              <PartyPopper className="w-4 h-4" /> 全部学完
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
