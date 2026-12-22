import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowRight,
  Check,
  Compass,
  Eye,
  Headphones,
  Image as ImageIcon,
  Keyboard,
  Quote,
  RotateCcw,
  Search,
  Swords,
  Volume2,
  X,
} from 'lucide-react';
import { allWords, families } from '../data/families';
import type { WordFamily } from '../types';
import { speak } from '../lib/audioPlayer';
import { formatFamilyBadge, formatRimeLabel, isSpellMatch, segmentCustomStory } from '../lib/format';
import { useProgressCtx } from '../hooks/progressContext';
import { useActivePack } from '../hooks/useActivePack';
import SceneImage from '../components/SceneImage';
import InfoTip from '../components/InfoTip';
import PackSwitcher from '../components/PackSwitcher';

type Mode = 'image' | 'story' | 'spell' | 'listen';
type Scope = 'smart' | 'wrong' | 'bookmarks' | 'all' | 'family';

interface QuizQuestion {
  prompt: string;
  storyContext?: { before: string; after: string };
  hint: string;
  answer: string;
  answerCn: string;
  options?: string[];
  optionLabels?: Record<string, string>;
  familyId: string;
  scene: string;
  familyColor: string;
}

const familyById = new Map(families.map((f) => [f.id, f]));

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickDistractors(targetWord: string, pool: typeof allWords): typeof allWords {
  const seen = new Set<string>([targetWord]);
  const out: typeof allWords = [];
  for (const x of shuffle(pool)) {
    if (!seen.has(x.word)) {
      seen.add(x.word);
      out.push(x);
    }
    if (out.length === 3) break;
  }
  // 若小词族不足 3 个干扰项，从全库补齐
  if (out.length < 3) {
    for (const x of shuffle(allWords)) {
      if (!seen.has(x.word)) {
        seen.add(x.word);
        out.push(x);
      }
      if (out.length === 3) break;
    }
  }
  return out;
}

function buildQuestions(
  mode: Mode,
  poolWords: typeof allWords,
  selectedFamily: WordFamily | null,
  stories: Record<string, string>,
): QuizQuestion[] {
  if (!poolWords.length) return [];

  if (mode === 'story') {
    // 故事填空：优先使用指定词族，否则从候选池中挑一个词族并用完整剧情挖空
    const fam =
      selectedFamily ??
      familyById.get(poolWords[Math.floor(Math.random() * poolWords.length)].familyId) ??
      families[0];
    const segs = stories[fam.id]?.trim() ? segmentCustomStory(stories[fam.id], fam) : fam.story;
    const famPool = allWords.filter((w) => w.familyId === fam.id);
    const qs: QuizQuestion[] = [];

    segs.forEach((seg, idx) => {
      if (!seg.word) return;
      const wObj = fam.words.find((w) => w.word === seg.word);
      if (!wObj) return;
      const before = segs
        .slice(0, idx)
        .map((s) => s.text)
        .join('');
      const after = segs
        .slice(idx + 1)
        .map((s) => s.text)
        .join('');
      const distractors = pickDistractors(seg.word, famPool);
      qs.push({
        prompt: seg.text,
        storyContext: { before, after },
        hint: `${formatFamilyBadge(fam)} · ${fam.title}`,
        answer: seg.word,
        answerCn: wObj.cn,
        options: shuffle([seg.word, ...distractors.map((d) => d.word)]),
        familyId: fam.id,
        scene: fam.scene,
        familyColor: fam.color,
      });
    });
    return qs;
  }

  // 去重后最多抽 10 题
  const deduped: typeof allWords = [];
  const seen = new Set<string>();
  for (const w of shuffle(poolWords)) {
    if (!seen.has(w.word)) {
      seen.add(w.word);
      deduped.push(w);
    }
    if (deduped.length === 10) break;
  }

  return deduped.map((w) => {
    const fam = familyById.get(w.familyId) ?? families[0];
    const sameFamPool = allWords.filter((x) => x.familyId === fam.id);
    const distractorPool = sameFamPool.length >= 4 ? sameFamPool : poolWords;
    const distractors = pickDistractors(w.word, distractorPool);

    if (mode === 'spell') {
      return {
        prompt: w.cn,
        hint: `${formatFamilyBadge(fam)} · 共 ${w.word.length} 字符`,
        answer: w.word,
        answerCn: w.cn,
        familyId: fam.id,
        scene: fam.scene,
        familyColor: fam.color,
      };
    }

    if (mode === 'listen') {
      const optionLabels: Record<string, string> = { [w.word]: w.cn };
      distractors.forEach((d) => {
        optionLabels[d.word] = d.cn;
      });
      return {
        prompt: '听发音，选出对应中文释义',
        hint: formatFamilyBadge(fam),
        answer: w.word,
        answerCn: w.cn,
        options: shuffle([w.word, ...distractors.map((d) => d.word)]),
        optionLabels,
        familyId: fam.id,
        scene: fam.scene,
        familyColor: fam.color,
      };
    }

    // mode === 'image'（看图 + 中文选英文）
    return {
      prompt: w.cn,
      hint: `${formatFamilyBadge(fam)} · ${fam.title}`,
      answer: w.word,
      answerCn: w.cn,
      options: shuffle([w.word, ...distractors.map((d) => d.word)]),
      familyId: fam.id,
      scene: fam.scene,
      familyColor: fam.color,
    };
  });
}

const modeMeta: { id: Mode; name: string; desc: string; icon: typeof ImageIcon }[] = [
  { id: 'image', name: '看图忆词', desc: '看场景插画与中文选英文', icon: ImageIcon },
  { id: 'story', name: '故事填空', desc: '在剧情语境里挖空还原', icon: Quote },
  { id: 'spell', name: '拼写挑战', desc: '顺着画面与提示拼出单词', icon: Keyboard },
  { id: 'listen', name: '听音辨词', desc: '先听真人原声再选词义', icon: Headphones },
];

export default function Quiz() {
  const [params, setParams] = useSearchParams();
  const urlFamily = params.get('family');
  const urlScope = params.get('scope');
  const { progress, stories, meta, dueWords, needReviewWords, markResult, addQuiz } = useProgressCtx();
  const { setActivePack, activePackMeta, packFamilies, packWords } = useActivePack();

  const [mode, setMode] = useState<Mode>('image');
  const [scope, setScope] = useState<Scope>(() => {
    if (urlFamily && familyById.has(urlFamily)) return 'family';
    if (urlScope === 'wrong') return 'wrong';
    if (urlScope === 'bookmarks') return 'bookmarks';
    return dueWords.length > 0 || Object.keys(progress).length > 0 ? 'smart' : 'all';
  });
  const [pickedFamilyId, setPickedFamilyId] = useState<string>(
    urlFamily && familyById.has(urlFamily) ? urlFamily : families[0].id,
  );
  const [familySearch, setFamilySearch] = useState('');
  const [qs, setQs] = useState<QuizQuestion[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [score, setScore] = useState(0);
  const [wrongItems, setWrongItems] = useState<QuizQuestion[]>([]);
  const [showSceneHint, setShowSceneHint] = useState(false);

  // 当前有效指定词族：优先已选词族（URL 直达或位于当前词包），否则回退到当前词包首族
  const familyId = useMemo(() => {
    if (urlFamily && pickedFamilyId === urlFamily && familyById.has(urlFamily)) {
      return urlFamily;
    }
    if (packFamilies.some((f) => f.id === pickedFamilyId)) {
      return pickedFamilyId;
    }
    return packFamilies[0]?.id ?? '';
  }, [urlFamily, pickedFamilyId, packFamilies]);

  // 计算各测验范围词池（联动当前词包）
  const pools = useMemo(() => {
    const learnedSet = new Set(Object.keys(progress));
    const dueSet = new Set([...dueWords, ...needReviewWords]);
    const wrongSet = new Set(needReviewWords);
    const bookmarkSet = new Set(meta.bookmarks);

    const dueInPack = packWords.filter((w) => dueSet.has(w.word));
    const learnedInPack = packWords.filter((w) => learnedSet.has(w.word));

    const smartPool =
      dueInPack.length >= 4
        ? dueInPack
        : learnedInPack.length >= 4
          ? learnedInPack
          : packWords;

    return {
      smart: smartPool,
      wrong: packWords.filter((w) => wrongSet.has(w.word)),
      bookmarks: packWords.filter((w) => bookmarkSet.has(w.word)),
      all: packWords,
      family: familyId ? allWords.filter((w) => w.familyId === familyId) : [],
    };
  }, [packWords, progress, dueWords, needReviewWords, meta.bookmarks, familyId]);

  const activePool = pools[scope];
  const selectedFamily = scope === 'family' && familyId ? (familyById.get(familyId) ?? null) : null;
  const isPackEmpty = packFamilies.length === 0 && !(scope === 'family' && selectedFamily);

  const filteredFamilies = useMemo(() => {
    const q = familySearch.trim().toLowerCase();
    if (!q) return packFamilies.slice(0, 18);
    return packFamilies
      .filter(
        (f) =>
          f.title.toLowerCase().includes(q) ||
          f.rime.toLowerCase().includes(q) ||
          (f.chapter && f.chapter.toLowerCase().includes(q)) ||
          f.words.some((w) => w.word.toLowerCase().includes(q) || w.cn.toLowerCase().includes(q)),
      )
      .slice(0, 24);
  }, [packFamilies, familySearch]);

  const startQuiz = (customPool?: typeof allWords) => {
    const usePool = customPool ?? (activePool.length ? activePool : packWords);
    if (!usePool.length) return;
    const built = buildQuestions(mode, usePool, customPool ? null : selectedFamily, stories);
    if (!built.length) return;
    setQs(built);
    setIdx(0);
    setPicked(null);
    setTyped('');
    setScore(0);
    setWrongItems([]);
    setShowSceneHint(false);
    addQuiz();
  };

  const q = qs?.[idx];

  // 听音模式进入新题自动播报一次
  useEffect(() => {
    if (q && mode === 'listen') {
      speak(q.answer);
    }
  }, [q, mode]);

  const judge = useCallback(
    (ok: boolean, question: QuizQuestion) => {
      markResult(question.answer, ok);
      if (ok) setScore((s) => s + 1);
      else setWrongItems((list) => [...list, question]);
    },
    [markResult],
  );

  const next = useCallback(() => {
    setPicked(null);
    setTyped('');
    setShowSceneHint(false);
    setIdx((i) => i + 1);
  }, []);

  // PC 端选择题快捷键：1–4 选答案，Enter 下一题，R 朗读
  useEffect(() => {
    if (!q || mode === 'spell') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Enter' && picked !== null) {
        e.preventDefault();
        next();
      } else if (e.key.toLowerCase() === 'r') {
        speak(q.answer);
      } else if (picked === null && ['1', '2', '3', '4'].includes(e.key) && q.options) {
        const op = q.options[Number(e.key) - 1];
        if (op) {
          setPicked(op);
          const ok = op === q.answer;
          judge(ok, q);
          if (ok || mode === 'listen') speak(q.answer);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, mode, picked, judge, next]);

  /* ---------- 配置页（紧凑专业，首屏直达开始按钮，彻底消除 379 按钮墙） ---------- */
  if (!qs) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6 sm:py-10 space-y-6">
        <div className="flex items-center gap-2">
          <Swords className="w-6 h-6 text-[var(--brand)]" />
          <h1 className="text-2xl sm:text-3xl font-black">图像测验场</h1>
          <InfoTip text="四种测验模式均围绕「插画场景 → 剧情语境 → 英文输出」设计，按当前所选词包智能抽考待复习词、错词或指定词族。" />
        </div>

        {/* 词包切换 */}
        <PackSwitcher
          showInfoTip
          onChange={(nextPack) => {
            setActivePack(nextPack);
            if (urlFamily) {
              setParams({});
              if (scope === 'family') {
                setScope(dueWords.length > 0 || Object.keys(progress).length > 0 ? 'smart' : 'all');
              }
            }
            setFamilySearch('');
          }}
        />

        {isPackEmpty ? (
          <div className="surface-card rounded-3xl p-10 text-center space-y-4">
            <span
              className="w-12 h-12 mx-auto rounded-2xl text-white ink-border flex items-center justify-center"
              style={{ backgroundColor: activePackMeta?.color ?? 'var(--brand)' }}
            >
              <Compass className="w-6 h-6" />
            </span>
            <div className="space-y-1">
              <p className="font-black text-xl">{activePackMeta?.name ?? '当前词包'}</p>
              <p className="text-xs font-bold text-muted">词包内容即将上线，暂无法抽题</p>
            </div>
            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setActivePack('classic')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--brand)] text-white text-sm font-bold ink-border hard-shadow-sm"
              >
                测验经典 378 族
              </button>
              <button
                type="button"
                onClick={() => setActivePack('all')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--surface)] text-sm font-bold ink-border hard-shadow-sm"
              >
                切换到全部词包
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 四大模式选择 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {modeMeta.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`text-left rounded-2xl p-4 ink-border transition-all ${
                    mode === m.id
                      ? 'bg-[var(--ink)] text-[var(--paper)] hard-shadow'
                      : 'bg-[var(--surface)] hover:-translate-y-0.5 hard-shadow-sm'
                  }`}
                >
                  <m.icon className="w-5 h-5 mb-2" />
                  <p className="font-black text-sm sm:text-base">{m.name}</p>
                  <p className={`text-xs mt-1 leading-snug ${mode === m.id ? 'opacity-75' : 'text-muted'}`}>{m.desc}</p>
                </button>
              ))}
            </div>

            {/* 智能范围选择器 */}
            <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-black text-base">测验范围</h2>
                <span className="text-xs font-bold text-muted tabular-nums">
                  候选 {activePool.length} 词
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['smart', `智能推荐（${pools.smart.length}）`],
                    ['wrong', `错词专项（${pools.wrong.length}）`],
                    ['bookmarks', `生词本（${pools.bookmarks.length}）`],
                    ['all', `当前词包随机`],
                    ['family', `指定词族`],
                  ] as [Scope, string][]
                ).map(([k, label]) => {
                  const disabled =
                    (k === 'wrong' && pools.wrong.length === 0) ||
                    (k === 'bookmarks' && pools.bookmarks.length === 0) ||
                    (k === 'family' && packFamilies.length === 0 && !selectedFamily);
                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={disabled}
                      onClick={() => setScope(k)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold ink-border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        scope === k
                          ? 'bg-[var(--brand)] text-white hard-shadow-sm'
                          : 'bg-[var(--surface)] text-muted hover:text-[var(--ink)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* 仅在选「指定词族」时展示紧凑搜索框 */}
              {scope === 'family' && (
                <div className="space-y-2.5 pt-2 border-t border-[var(--ink-line)]">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl surface-soft ink-border-subtle">
                    <Search className="w-4 h-4 text-subtle shrink-0" />
                    <input
                      value={familySearch}
                      onChange={(e) => setFamilySearch(e.target.value)}
                      placeholder={`搜词族、章节、单词或中文（共 ${packFamilies.length} 组）…`}
                      className="flex-1 bg-transparent text-sm outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
                    {filteredFamilies.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPickedFamilyId(f.id)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold ink-border-subtle transition-colors ${
                          familyId === f.id ? 'text-white' : 'surface-soft text-muted hover:text-[var(--ink)]'
                        }`}
                        style={familyId === f.id ? { backgroundColor: f.color } : undefined}
                      >
                        {formatRimeLabel(f)} · {f.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={activePool.length === 0}
              onClick={() => startQuiz()}
              className="w-full min-h-[54px] py-3.5 rounded-2xl bg-[var(--brand)] text-white text-base sm:text-lg font-black ink-border hard-shadow hard-shadow-none-hover disabled:opacity-45 disabled:cursor-not-allowed"
            >
              开始测验
            </button>
          </>
        )}
      </div>
    );
  }

  /* ---------- 结果页 ---------- */
  if (idx >= qs.length) {
    const pct = qs.length ? Math.round((score / qs.length) * 100) : 0;
    const uniqueWrongs = [...new Map(wrongItems.map((x) => [x.answer, x])).values()];
    return (
      <div className="max-w-xl mx-auto px-4 py-10 text-center">
        <div className="surface-card rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="text-5xl">{pct >= 90 ? '🏆' : pct >= 60 ? '🎉' : '🧠'}</div>
          <div>
            <h2 className="text-2xl font-black tabular-nums">
              本轮得分 {score} / {qs.length}（{pct}%）
            </h2>
            <p className="text-sm text-muted mt-1">
              {pct >= 90 ? '画面已经刻进脑子里了！' : pct >= 60 ? '不错，把错词再回看一遍插画。' : '回到故事里重演一遍画面会记得更牢。'}
            </p>
          </div>

          {uniqueWrongs.length > 0 && (
            <div className="text-left rounded-2xl p-4 bg-[var(--danger)]/8 border-2 border-[var(--danger)]/25 space-y-2.5">
              <p className="font-black text-xs text-[var(--danger)]">本轮需巩固的词（点击听发音或回看画面）</p>
              <div className="space-y-1.5">
                {uniqueWrongs.map((item) => (
                  <div
                    key={item.answer}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface)] px-3 py-2 ink-border-subtle"
                  >
                    <button
                      type="button"
                      onClick={() => speak(item.answer)}
                      className="flex items-center gap-2 min-w-0 text-left"
                    >
                      <Volume2 className="w-4 h-4 text-muted shrink-0" />
                      <span className="font-mono font-black text-sm">{item.answer.toUpperCase()}</span>
                      <span className="text-xs text-muted truncate">{item.answerCn}</span>
                    </button>
                    <Link
                      to={`/family/${item.familyId}`}
                      className="text-xs font-bold text-[var(--brand)] shrink-0 inline-flex items-center gap-0.5 hover:underline"
                    >
                      看插画 <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            {uniqueWrongs.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  const wrongSet = new Set(uniqueWrongs.map((w) => w.answer));
                  startQuiz(allWords.filter((w) => wrongSet.has(w.word)));
                }}
                className="min-h-[48px] py-3 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> 只重测错词（{uniqueWrongs.length}）
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startQuiz()}
                className="min-h-[48px] py-3 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm hard-shadow-none-hover inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> 再来一轮
              </button>
            )}

            <button
              type="button"
              onClick={() => setQs(null)}
              className="min-h-[48px] py-3 rounded-2xl bg-[var(--surface)] font-bold ink-border hard-shadow-sm hard-shadow-none-hover"
            >
              换模式 / 范围
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- 答题页 ---------- */
  const showImageDirect = mode === 'image' || mode === 'story' || showSceneHint || picked !== null;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-8 space-y-5">
      {/* 顶部进度条 */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setQs(null)}
          className="text-xs font-bold text-muted hover:text-[var(--ink)] shrink-0"
        >
          退出
        </button>
        <span className="text-xs sm:text-sm font-black text-muted shrink-0 tabular-nums">
          {idx + 1}/{qs.length}
        </span>
        <div className="flex-1 h-2.5 rounded-full surface-soft overflow-hidden">
          <div
            className="h-full bg-[var(--brand)] rounded-full transition-all"
            style={{ width: `${(idx / qs.length) * 100}%` }}
          />
        </div>
        <span className="text-sm font-black text-[var(--ok)] shrink-0 tabular-nums">✓ {score}</span>
      </div>

      {/* 题干卡片（含场景插画融合） */}
      <div className="surface-card rounded-3xl overflow-hidden">
        {showImageDirect && (
          <div className="aspect-[16/9] max-h-56 w-full overflow-hidden border-b-2 border-[var(--ink-border)]">
            <SceneImage src={q!.scene} alt={q!.hint} className="w-full h-full object-cover" />
          </div>
        )}

        <div className="p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-subtle">{q!.hint}</span>
            {!showImageDirect && (
              <button
                type="button"
                onClick={() => setShowSceneHint(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg surface-soft text-xs font-bold text-muted"
              >
                <Eye className="w-3.5 h-3.5" /> 瞄一眼画面
              </button>
            )}
          </div>

          {mode === 'story' && q!.storyContext ? (
            <p className="story-font text-xl sm:text-2xl leading-loose">
              <span>{q!.storyContext.before}</span>
              <span
                className="inline-block px-2.5 py-0.5 mx-1 rounded-xl font-sans font-black text-base sm:text-lg text-white align-baseline"
                style={{ backgroundColor: q!.familyColor }}
              >
                {picked ? `${q!.prompt} · ${q!.answer.toUpperCase()}` : `【${q!.prompt}】`}
              </span>
              <span>{q!.storyContext.after}</span>
            </p>
          ) : mode === 'listen' ? (
            <div className="flex flex-col items-center py-3 gap-3">
              <button
                type="button"
                onClick={() => speak(q!.answer)}
                className="w-16 h-16 rounded-2xl bg-[var(--brand)] text-white ink-border hard-shadow-sm hard-shadow-none-hover inline-flex items-center justify-center"
                aria-label="播放单词发音"
              >
                <Volume2 className="w-7 h-7" />
              </button>
              <p className="text-sm font-bold text-muted">
                {picked ? `${q!.answer.toUpperCase()} · ${q!.answerCn}` : '点击重听发音，选出对应中文'}
              </p>
            </div>
          ) : (
            <p className="text-2xl sm:text-3xl font-black leading-snug">{q!.prompt}</p>
          )}
        </div>
      </div>

      {/* 作答区 */}
      {mode !== 'spell' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {q!.options!.map((op, opIdx) => {
            const isAns = op === q!.answer;
            const isPicked = op === picked;
            let cls = 'bg-[var(--surface)] hover:-translate-y-0.5';
            if (picked) {
              if (isAns) cls = 'bg-[var(--ok)] text-white';
              else if (isPicked) cls = 'bg-[var(--danger)] text-white';
              else cls = 'bg-[var(--surface)] opacity-45';
            }
            const displayLabel = mode === 'listen' ? q!.optionLabels?.[op] ?? op : op.toUpperCase();
            return (
              <button
                key={op}
                type="button"
                disabled={picked !== null}
                onClick={() => {
                  setPicked(op);
                  judge(isAns, q!);
                  if (isAns || mode === 'listen') speak(q!.answer);
                }}
                className={`min-h-[56px] min-w-0 py-3.5 px-4 rounded-2xl font-bold text-base sm:text-lg ink-border hard-shadow-sm transition-all flex items-center justify-between gap-2 ${
                  mode === 'listen' ? '' : 'font-mono font-black'
                } ${cls}`}
              >
                <span className="text-xs font-mono opacity-55 shrink-0">{opIdx + 1}</span>
                <span className="flex-1 text-center truncate">{displayLabel}</span>
                <span className="w-4 shrink-0" />
              </button>
            );
          })}
        </div>
      ) : (
        <SpellBox
          key={idx}
          answer={q!.answer}
          typed={typed}
          setTyped={setTyped}
          onSubmit={(ok) => judge(ok, q!)}
          onNext={next}
        />
      )}

      {/* 选择题即时反馈 */}
      {picked !== null && (
        <div
          className={`rounded-2xl p-4 ink-border flex items-center justify-between gap-3 flex-wrap ${
            picked === q!.answer
              ? 'bg-[var(--ok)]/12 border-[var(--ok)]'
              : 'bg-[var(--danger)]/12 border-[var(--danger)]'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-sm sm:text-base">
            {picked === q!.answer ? (
              <>
                <Check className="w-5 h-5 text-[var(--ok)] shrink-0" />
                <span>答对了 · {q!.answer.toUpperCase()}</span>
              </>
            ) : (
              <>
                <X className="w-5 h-5 text-[var(--danger)] shrink-0" />
                <span>
                  正确：<span className="font-mono font-black">{q!.answer.toUpperCase()}</span>（{q!.answerCn}）
                </span>
              </>
            )}
            <button
              type="button"
              onClick={() => speak(q!.answer)}
              aria-label="播放发音"
              className="w-8 h-8 rounded-full surface-soft inline-flex items-center justify-center"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={next}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[var(--ink)] text-[var(--paper)] text-sm font-bold"
          >
            {idx + 1 === qs.length ? '看成绩' : '下一题'}
          </button>
        </div>
      )}
    </div>
  );
}

/* 拼写组件：支持含空格/连字符短语（如 weed out），自动播音，支持 Enter 连续操作 */
function SpellBox({
  answer,
  typed,
  setTyped,
  onSubmit,
  onNext,
}: {
  answer: string;
  typed: string;
  setTyped: (v: string) => void;
  onSubmit: (ok: boolean) => void;
  onNext: () => void;
}) {
  const [submitted, setSubmitted] = useState(false);
  const ok = isSpellMatch(typed, answer);

  useEffect(() => {
    if (submitted) speak(answer);
  }, [submitted, answer]);

  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (submitted) {
            onNext();
            return;
          }
          if (typed.trim()) {
            setSubmitted(true);
            onSubmit(isSpellMatch(typed, answer));
          }
        }}
        className="flex gap-2.5"
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value.replace(/[^a-zA-Z\s-]/g, ''))}
          disabled={submitted}
          placeholder="输入英文单词……"
          autoFocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={`flex-1 min-h-[54px] rounded-2xl ink-border px-4 py-3 font-mono font-black text-lg sm:text-xl tracking-widest focus:outline-none bg-[var(--surface)] ${
            submitted
              ? ok
                ? 'border-[var(--ok)] text-[var(--ok)]'
                : 'border-[var(--danger)] text-[var(--danger)]'
              : ''
          }`}
        />
        {!submitted ? (
          <button
            type="submit"
            className="min-h-[54px] px-5 sm:px-6 rounded-2xl bg-[var(--ink)] text-[var(--paper)] font-bold ink-border hard-shadow-sm shrink-0"
          >
            提交
          </button>
        ) : (
          <button
            type="button"
            onClick={onNext}
            className="min-h-[54px] px-5 sm:px-6 rounded-2xl bg-[var(--brand)] text-white font-bold ink-border hard-shadow-sm shrink-0"
          >
            继续
          </button>
        )}
      </form>

      {submitted && (
        <div className="flex items-center justify-between gap-2">
          {ok ? (
            <p className="font-bold text-sm text-[var(--ok)]">拼写正确！</p>
          ) : (
            <p className="font-bold text-sm text-[var(--danger)]">
              正确拼写：<span className="font-mono font-black text-base">{answer.toUpperCase()}</span>
            </p>
          )}
          <button
            type="button"
            onClick={() => speak(answer)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl surface-soft text-xs font-bold"
          >
            <Volume2 className="w-3.5 h-3.5" /> 听发音
          </button>
        </div>
      )}

      {/* 字母格实时提示（兼容空格分隔） */}
      {!submitted && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {answer.split('').map((ch, i) =>
            ch === ' ' ? (
              <span key={i} className="w-4 h-9" />
            ) : (
              <span
                key={i}
                className="w-8 h-9 rounded-lg border-2 border-dashed border-[var(--ink-line)] flex items-center justify-center font-mono font-black text-sm"
              >
                {typed[i] ? typed[i].toUpperCase() : ''}
              </span>
            ),
          )}
        </div>
      )}
    </div>
  );
}
