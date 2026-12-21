import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MemoryStage, ProgressMap, ReviewRating, UserMeta, WordProgress } from '../types';
import { isCloudEnabled, progressApi } from '../lib/api';
import {
  getAutoPlayPref,
  getPreferredAccent,
  setAutoPlayPref,
  setPreferredAccent,
  speak,
} from '../lib/audioPlayer';
import type { Accent } from '../lib/audioUrl';
import {
  computeStreak,
  DEFAULT_DAILY_GOAL,
  emptyMeta,
  emptyWord,
  getLocalDateKey,
  isWordDue,
  mergeProgressMaps,
  mergeStoriesWithMeta,
  mergeUserMeta,
  normalizeWordProgress,
  scheduleReview,
} from '../lib/srs';
import { useAuth } from './authContext';

const KEY = 'image-vocab-progress-v1';
const STORY_KEY = 'image-vocab-stories-v1';
const QUIZ_KEY = 'image-vocab-quiz-count';
const DAY_KEY = 'image-vocab-last-day';
const META_KEY = 'image-vocab-meta-v1';
const OWNER_KEY = 'image-vocab-owner-id';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota errors */
  }
}

function normalizeProgressRecord(raw: Record<string, unknown>): ProgressMap {
  const out: ProgressMap = {};
  for (const [word, val] of Object.entries(raw || {})) {
    if (val && typeof val === 'object') {
      out[word] = normalizeWordProgress(val as Partial<WordProgress>);
    }
  }
  return out;
}

/** 从云端 stories 字典中透明解包保留字段 __meta__ */
function unpackCloudStories(rawStories: Record<string, string> | undefined): {
  stories: Record<string, string>;
  meta: UserMeta;
} {
  const stories: Record<string, string> = {};
  let meta = emptyMeta();
  for (const [k, v] of Object.entries(rawStories ?? {})) {
    if (k === '__meta__') {
      try {
        const parsed = JSON.parse(v) as Partial<UserMeta>;
        meta = {
          dailyLog: parsed.dailyLog && typeof parsed.dailyLog === 'object' ? parsed.dailyLog : {},
          bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks.map(String) : [],
          dailyGoal:
            typeof parsed.dailyGoal === 'number' && parsed.dailyGoal >= 5 && parsed.dailyGoal <= 200
              ? parsed.dailyGoal
              : DEFAULT_DAILY_GOAL,
          storyUpdatedAt:
            parsed.storyUpdatedAt && typeof parsed.storyUpdatedAt === 'object' ? parsed.storyUpdatedAt : {},
        };
      } catch {
        /* ignore malformed meta */
      }
    } else if (typeof v === 'string') {
      stories[k] = v;
    }
  }
  return { stories, meta };
}

/** 将用户故事与扩展元数据打包为向后兼容的 stories 字典（无需变更 D1 表结构） */
function packCloudStories(stories: Record<string, string>, meta: UserMeta): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(stories)) {
    if (k !== '__meta__' && typeof v === 'string') out[k] = v;
  }
  out.__meta__ = JSON.stringify(meta);
  return out;
}

export function useProgress() {
  const { user } = useAuth();
  const [progress, setProgress] = useState<ProgressMap>(() => normalizeProgressRecord(load(KEY, {})));
  const [stories, setStories] = useState<Record<string, string>>(() => {
    const raw = load<Record<string, string>>(STORY_KEY, {});
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k !== '__meta__' && typeof v === 'string') clean[k] = v;
    }
    return clean;
  });
  const [quizCount, setQuizCount] = useState<number>(() => {
    const raw = load<number>(QUIZ_KEY, 0);
    return Number.isFinite(raw) ? raw : 0;
  });
  const [lastDay, setLastDay] = useState<string>(() => {
    try {
      return localStorage.getItem(DAY_KEY) || '';
    } catch {
      return '';
    }
  });
  const [meta, setMeta] = useState<UserMeta>(() => {
    const raw = load<Partial<UserMeta>>(META_KEY, {});
    return {
      dailyLog: raw.dailyLog && typeof raw.dailyLog === 'object' ? raw.dailyLog : {},
      bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks.map(String) : [],
      dailyGoal:
        typeof raw.dailyGoal === 'number' && raw.dailyGoal >= 5 && raw.dailyGoal <= 200
          ? raw.dailyGoal
          : DEFAULT_DAILY_GOAL,
      storyUpdatedAt: raw.storyUpdatedAt && typeof raw.storyUpdatedAt === 'object' ? raw.storyUpdatedAt : {},
    };
  });

  const [accent, setAccentState] = useState<Accent>(getPreferredAccent);
  const [autoPlay, setAutoPlayState] = useState<boolean>(getAutoPlayPref);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const storiesRef = useRef(stories);
  storiesRef.current = stories;
  const quizRef = useRef(quizCount);
  quizRef.current = quizCount;
  const dayRef = useRef(lastDay);
  dayRef.current = lastDay;
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const readyRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const setAccent = useCallback((next: Accent) => {
    setAccentState(next);
    setPreferredAccent(next);
  }, []);

  const setAutoPlay = useCallback((next: boolean) => {
    setAutoPlayState(next);
    setAutoPlayPref(next);
  }, []);

  // 0) 退出登录时清理用户态本地缓存，杜绝同一浏览器切换账号造成数据污染
  useEffect(() => {
    const prevId = prevUserIdRef.current;
    const curId = user?.id ?? null;
    prevUserIdRef.current = curId;

    if (prevId && !curId) {
      readyRef.current = false;
      clearTimeout(timerRef.current);
      setProgress({});
      setStories({});
      setQuizCount(0);
      setLastDay('');
      setMeta(emptyMeta());
      setLastSyncedAt(null);
      setSyncError(null);
      try {
        localStorage.removeItem(KEY);
        localStorage.removeItem(STORY_KEY);
        localStorage.removeItem(QUIZ_KEY);
        localStorage.removeItem(DAY_KEY);
        localStorage.removeItem(META_KEY);
        localStorage.removeItem(OWNER_KEY);
      } catch {
        /* ignore */
      }
    }
  }, [user]);

  // 1) 登录后：拉取云端进度并双向合并；修复旧版“用未刷新 ref 覆盖云端”竞态 Bug
  useEffect(() => {
    if (!isCloudEnabled || !user) {
      readyRef.current = false;
      return;
    }
    let cancelled = false;
    setSyncing(true);
    setSyncError(null);

    (async () => {
      try {
        // 如果本地缓存明确属于另一个已登录账号，则先隔离不混入
        let savedOwner: string | null = null;
        try {
          savedOwner = localStorage.getItem(OWNER_KEY);
        } catch {
          savedOwner = null;
        }
        const sameOrGuest = !savedOwner || savedOwner === user.id;
        const baseLocalProgress = sameOrGuest ? progressRef.current : {};
        const baseLocalStories = sameOrGuest ? storiesRef.current : {};
        const baseLocalMeta = sameOrGuest ? metaRef.current : emptyMeta();
        const baseLocalQuiz = sameOrGuest ? quizRef.current : 0;
        const baseLocalDay = sameOrGuest ? dayRef.current : '';

        const cloud = await progressApi.get();
        if (cancelled) return;

        let mergedProgress = baseLocalProgress;
        let mergedStories = baseLocalStories;
        let mergedMeta = baseLocalMeta;
        let mergedQuiz = baseLocalQuiz;
        let mergedDay = baseLocalDay;

        if (cloud) {
          const cloudProgress = normalizeProgressRecord((cloud.progress ?? {}) as Record<string, unknown>);
          const unpacked = unpackCloudStories(cloud.stories);
          mergedProgress = mergeProgressMaps(baseLocalProgress, cloudProgress);
          const storyMerge = mergeStoriesWithMeta(
            baseLocalStories,
            baseLocalMeta.storyUpdatedAt,
            unpacked.stories,
            unpacked.meta.storyUpdatedAt,
          );
          mergedStories = storyMerge.stories;
          mergedMeta = {
            ...mergeUserMeta(baseLocalMeta, unpacked.meta),
            storyUpdatedAt: storyMerge.storyUpdatedAt,
          };
          mergedQuiz = Math.max(baseLocalQuiz, cloud.quizCount ?? 0);
          const recency = [baseLocalDay, cloud.lastDay].filter(Boolean).sort();
          mergedDay = recency[recency.length - 1] ?? '';
        }

        // 先同步更新 refs，再更新 state，并直接使用 merged* 发起上传
        progressRef.current = mergedProgress;
        storiesRef.current = mergedStories;
        metaRef.current = mergedMeta;
        quizRef.current = mergedQuiz;
        dayRef.current = mergedDay;

        setProgress(mergedProgress);
        setStories(mergedStories);
        setMeta(mergedMeta);
        setQuizCount(mergedQuiz);
        setLastDay(mergedDay);
        try {
          localStorage.setItem(OWNER_KEY, user.id);
        } catch {
          /* ignore */
        }

        const res = await progressApi.put({
          progress: mergedProgress,
          stories: packCloudStories(mergedStories, mergedMeta),
          quizCount: mergedQuiz,
          lastDay: mergedDay,
        });
        if (cancelled) return;
        readyRef.current = true;
        setLastSyncedAt(res.updatedAt || new Date().toISOString());
      } catch (e) {
        if (!cancelled) {
          readyRef.current = false;
          setSyncError(e instanceof Error ? e.message : '云端进度同步失败');
        }
      } finally {
        if (!cancelled) setSyncing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // 2) 进度变更：登录且首次合并完成后，防抖 1.5s 上传云端
  useEffect(() => {
    if (!isCloudEnabled || !user || !readyRef.current) return;
    setSyncing(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        const res = await progressApi.put({
          progress: progressRef.current,
          stories: packCloudStories(storiesRef.current, metaRef.current),
          quizCount: quizRef.current,
          lastDay: dayRef.current,
        });
        setLastSyncedAt(res.updatedAt || new Date().toISOString());
        setSyncError(null);
      } catch (e) {
        setSyncError(e instanceof Error ? e.message : '进度同步失败');
      } finally {
        setSyncing(false);
      }
    }, 1500);
    return () => clearTimeout(timerRef.current);
  }, [progress, stories, meta, quizCount, lastDay, user]);

  // 本地持久化（离线优先缓存）
  useEffect(() => {
    saveJson(KEY, progress);
  }, [progress]);
  useEffect(() => {
    saveJson(STORY_KEY, stories);
  }, [stories]);
  useEffect(() => {
    saveJson(META_KEY, meta);
  }, [meta]);
  useEffect(() => {
    try {
      localStorage.setItem(QUIZ_KEY, String(quizCount));
    } catch {
      /* ignore */
    }
  }, [quizCount]);
  useEffect(() => {
    try {
      if (lastDay) localStorage.setItem(DAY_KEY, lastDay);
    } catch {
      /* ignore */
    }
  }, [lastDay]);

  const recordDailyActivity = useCallback((delta: number = 1) => {
    const today = getLocalDateKey();
    setLastDay((prev) => (prev === today ? prev : today));
    setMeta((m) => ({
      ...m,
      dailyLog: {
        ...m.dailyLog,
        [today]: (m.dailyLog[today] ?? 0) + delta,
      },
    }));
  }, []);

  const markSeen = useCallback(
    (word: string) => {
      recordDailyActivity(1);
      const nowIso = new Date().toISOString();
      setProgress((p) => {
        const cur = normalizeWordProgress(p[word] ?? emptyWord());
        return {
          ...p,
          [word]: {
            ...cur,
            seen: cur.seen + 1,
            stage: cur.stage === 'new' ? 'learning' : cur.stage,
            lastReview: nowIso,
            updatedAt: nowIso,
          },
        };
      });
    },
    [recordDailyActivity],
  );

  /** SRS 核心评级记录：again(没想起) / hard(模糊) / good(想起来了) */
  const markReview = useCallback(
    (word: string, rating: ReviewRating) => {
      recordDailyActivity(1);
      setProgress((p) => ({
        ...p,
        [word]: scheduleReview(p[word], rating),
      }));
    },
    [recordDailyActivity],
  );

  /** 向后兼容二元对错接口（测验场使用） */
  const markResult = useCallback(
    (word: string, ok: boolean) => {
      markReview(word, ok ? 'good' : 'again');
    },
    [markReview],
  );

  const addQuiz = useCallback(() => {
    recordDailyActivity(1);
    setQuizCount((c) => c + 1);
  }, [recordDailyActivity]);

  const saveStory = useCallback((familyId: string, text: string) => {
    const nowIso = new Date().toISOString();
    setStories((s) => ({ ...s, [familyId]: text }));
    setMeta((m) => ({
      ...m,
      storyUpdatedAt: { ...m.storyUpdatedAt, [familyId]: nowIso },
    }));
  }, []);

  const toggleBookmark = useCallback((word: string) => {
    const key = word.trim().toLowerCase();
    setMeta((m) => {
      const exists = m.bookmarks.includes(key);
      return {
        ...m,
        bookmarks: exists ? m.bookmarks.filter((w) => w !== key) : [key, ...m.bookmarks],
      };
    });
  }, []);

  const setDailyGoal = useCallback((goal: number) => {
    const safe = Math.max(5, Math.min(200, Math.round(goal)));
    setMeta((m) => ({ ...m, dailyGoal: safe }));
  }, []);

  const resetFamilyProgress = useCallback((words: string[]) => {
    setProgress((p) => {
      const next = { ...p };
      for (const w of words) delete next[w];
      return next;
    });
  }, []);

  const syncNow = useCallback(async () => {
    if (!isCloudEnabled || !user) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await progressApi.put({
        progress: progressRef.current,
        stories: packCloudStories(storiesRef.current, metaRef.current),
        quizCount: quizRef.current,
        lastDay: dayRef.current,
      });
      readyRef.current = true;
      setLastSyncedAt(res.updatedAt || new Date().toISOString());
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : '手动同步失败');
    } finally {
      setSyncing(false);
    }
  }, [user]);

  const exportBackup = useCallback(() => {
    return JSON.stringify(
      {
        version: 2,
        exportedAt: new Date().toISOString(),
        progress: progressRef.current,
        stories: storiesRef.current,
        meta: metaRef.current,
        quizCount: quizRef.current,
        lastDay: dayRef.current,
      },
      null,
      2,
    );
  }, []);

  const importBackup = useCallback((rawJson: string): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(rawJson) as {
        progress?: Record<string, unknown>;
        stories?: Record<string, string>;
        meta?: Partial<UserMeta>;
        quizCount?: number;
        lastDay?: string;
      };
      if (!parsed || typeof parsed !== 'object' || !parsed.progress) {
        return { ok: false, error: '备份文件格式不正确（缺少 progress 字段）' };
      }
      const nextProgress = mergeProgressMaps(progressRef.current, normalizeProgressRecord(parsed.progress));
      const nextStories = { ...storiesRef.current, ...(parsed.stories ?? {}) };
      delete nextStories.__meta__;
      const incomingMeta: UserMeta = {
        dailyLog: parsed.meta?.dailyLog ?? {},
        bookmarks: Array.isArray(parsed.meta?.bookmarks) ? parsed.meta.bookmarks : [],
        dailyGoal: parsed.meta?.dailyGoal ?? DEFAULT_DAILY_GOAL,
        storyUpdatedAt: parsed.meta?.storyUpdatedAt ?? {},
      };
      const nextMeta = mergeUserMeta(metaRef.current, incomingMeta);
      setProgress(nextProgress);
      setStories(nextStories);
      setMeta(nextMeta);
      if (typeof parsed.quizCount === 'number') setQuizCount((c) => Math.max(c, parsed.quizCount!));
      if (parsed.lastDay) setLastDay((d) => (d > parsed.lastDay! ? d : parsed.lastDay!));
      return { ok: true };
    } catch {
      return { ok: false, error: 'JSON 解析失败，请确认导入的是有效的备份文件' };
    }
  }, []);

  // 派生统计指标
  const derived = useMemo(() => {
    const entries = Object.entries(progress);
    const nowMs = Date.now();
    const dueWords: string[] = [];
    const needReviewWords: string[] = [];
    const stageCounts: Record<MemoryStage, number> = { new: 0, learning: 0, review: 0, mastered: 0 };
    let masteredCount = 0;

    for (const [w, wp] of entries) {
      if (wp.mastered) masteredCount++;
      const st = wp.stage ?? (wp.mastered ? 'mastered' : 'learning');
      stageCounts[st]++;
      if (isWordDue(wp, nowMs)) dueWords.push(w);
      if (wp.wrong > 0 && !wp.mastered) needReviewWords.push(w);
    }

    // 到期词按最早过期优先排序
    dueWords.sort((a, b) => {
      const ta = Date.parse(progress[a]?.dueAt ?? '') || 0;
      const tb = Date.parse(progress[b]?.dueAt ?? '') || 0;
      return ta - tb;
    });

    const todayKey = getLocalDateKey();
    const todayCount = meta.dailyLog[todayKey] ?? 0;
    const streak = computeStreak(meta.dailyLog);

    return {
      masteredCount,
      seenCount: entries.length,
      dueWords,
      needReviewWords,
      stageCounts,
      todayCount,
      streak,
    };
  }, [progress, meta.dailyLog]);

  return {
    progress,
    stories,
    meta,
    quizCount,
    lastDay,
    syncing,
    lastSyncedAt,
    syncError,
    accent,
    setAccent,
    autoPlay,
    setAutoPlay,
    markSeen,
    markReview,
    markResult,
    addQuiz,
    saveStory,
    toggleBookmark,
    setDailyGoal,
    resetFamilyProgress,
    syncNow,
    exportBackup,
    importBackup,
    ...derived,
  };
}

export { speak };
