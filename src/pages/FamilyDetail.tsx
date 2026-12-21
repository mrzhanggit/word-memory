import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpenText,
  Check,
  Headphones,
  Lightbulb,
  PartyPopper,
  PenLine,
  Quote,
  RotateCcw,
  Square,
  Swords,
  Volume2,
} from 'lucide-react';
import { families } from '../data/families';
import type { WordFamily } from '../types';
import { playWordSequence, speak, stopAllAudio } from '../lib/audioPlayer';
import { formatRimeLabel, segmentCustomStory, splitWordMatrix } from '../lib/format';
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

  const storedStory = stories[family.id] ?? '';
  const myStory = draftStory ?? storedStory;
  const hasCustomStory = storedStory.trim().length > 0;

  const wordMap = useMemo(() => new Map(family.words.map((w) => [w.word, w])), [family.words]);
  const masteredCount = family.words.filter((w) => progress[w.word]?.mastered).length;
  const thisDone = family.words.every((w) => progress[w.word]?.mastered);

  const idx = families.findIndex((f) => f.id === family.id);
  const nextUnfinished = families
    .slice(idx + 1)
    .concat(families.slice(0, idx + 1))
    .find((f) => !f.words.every((w) => progress[w.word]?.mastered));
  const prevFamily = families[(idx - 1 + families.length) % families.length];
  const hasNext = Boolean(nextUnfinished && nextUnfinished.id !== family.id);

  const effectiveStory = useMemo(
    () => (storyTab === 'mine' && hasCustomStory ? segmentCustomStory(storedStory, family) : family.story),
    [storyTab, hasCustomStory, storedStory, family],
  );

  const clickSegment = (word?: string) => {
    if (!word) return;
    setActiveWord((prev) => (prev === word ? null : word));
    speak(word);
    markSeen(word);
  };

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
            第 {idx + 1} / {families.length} 族
          </span>
          {masteredCount > 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`确定重置「${family.title}」的本族学习进度吗？`)) {
                  resetFamilyProgress(family.words.map((w) => w.word));
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg surface-soft hover:opacity-80"
              title="重置本族进度"
            >
              <RotateCcw className="w-3 h-3" /> 重置
            </button>
          )}
        </div>
      </div>

      {/* 头部：场景插画 + 操作区 */}
      <div className="grid md:grid-cols-12 gap-6 items-start">
        <div className="md:col-span-7 rounded-3xl overflow-hidden surface-card">
          <SceneImage src={family.scene} alt={family.title} className="w-full h-auto block" zoomable />
        </div>

        <div className="md:col-span-5 space-y-4">
          <span
            className="inline-block text-xs font-black tracking-wide px-3 py-1 rounded-full text-white ink-border"
            style={{ backgroundColor: family.color }}
          >
            {formatRimeLabel(family)} 家族 · {family.words.length} 词
          </span>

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
              <BookOpenText className="w-4 h-4" /> 学这族
            </Link>
            <Link
              to={`/quiz?family=${family.id}`}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--surface)] font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
            >
              <Swords className="w-4 h-4" /> 测这族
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
            {seqPlaying ? '停止连播' : '连播本族全部单词（磨耳朵）'}
          </button>

          <p className="text-xs text-subtle text-center tabular-nums">
            本族掌握 {masteredCount}/{family.words.length} 个单词
          </p>
        </div>
      </div>

      {/* 荒谬故事串联 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Quote className="w-5 h-5" style={{ color: family.color }} />
            <h2 className="text-xl font-black">荒谬故事串联</h2>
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
                    activeWord === seg.word
                      ? 'text-white word-glow border-transparent'
                      : 'border-current hover:opacity-75'
                  }`}
                  style={activeWord === seg.word ? { backgroundColor: family.color } : { color: family.color }}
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

      {/* X 轴 Y 轴矩阵（全词智能拆解，彻底修正 B+F+BEE 等畸变） */}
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
                    className="w-9 h-9 rounded-xl inline-flex items-center justify-center hover:bg-[var(--surface)] shrink-0"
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
                    className="w-9 h-9 rounded-xl inline-flex items-center justify-center hover:bg-[var(--surface)] shrink-0"
                  >
                    <Volume2 className="w-4 h-4 text-muted" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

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
              <PartyPopper className="w-4 h-4" /> 本族已掌握
            </span>
          ) : (
            <span className="text-xs font-black text-muted tabular-nums">
              本族掌握 {masteredCount}/{family.words.length} 词
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5 sm:gap-3">
          <Link
            to={`/family/${prevFamily.id}`}
            className="min-h-[52px] flex items-center gap-2 px-3 sm:px-4 py-2 rounded-2xl bg-[var(--surface)] ink-border hard-shadow-sm hard-shadow-none-hover min-w-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0 text-muted" />
            <span className="min-w-0">
              <span className="block text-[11px] font-bold text-subtle">上一族</span>
              <span className="block text-xs sm:text-sm font-black truncate">
                {prevFamily.title}
              </span>
            </span>
          </Link>

          <div className="hidden sm:block text-center shrink-0">
            {thisDone ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-black text-[var(--ok)]">
                <PartyPopper className="w-4 h-4" /> 本族已掌握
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
                <span className="block text-[11px] font-bold text-white/80">下一族未学</span>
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
