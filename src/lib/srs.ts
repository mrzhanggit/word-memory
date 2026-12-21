import type { DailyLog, MemoryStage, ProgressMap, ReviewRating, UserMeta, WordProgress } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;

export const DEFAULT_DAILY_GOAL = 20;

export function emptyWord(): WordProgress {
  return {
    seen: 0,
    correct: 0,
    wrong: 0,
    mastered: false,
    stage: 'new',
    intervalDays: 0,
    ease: 2.5,
    reps: 0,
    lapses: 0,
  };
}

export function emptyMeta(): UserMeta {
  return {
    dailyLog: {},
    bookmarks: [],
    dailyGoal: DEFAULT_DAILY_GOAL,
    storyUpdatedAt: {},
  };
}

/** 返回本地时区的 YYYY-MM-DD（修复原 UTC 日期在北京时间 0–8 点算昨天的问题） */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 将历史旧结构或残缺对象平滑升级为完整 SRS 进度结构 */
export function normalizeWordProgress(raw: Partial<WordProgress> | undefined): WordProgress {
  if (!raw) return emptyWord();
  const seen = Math.max(0, Number(raw.seen) || 0);
  const correct = Math.max(0, Number(raw.correct) || 0);
  const wrong = Math.max(0, Number(raw.wrong) || 0);
  const mastered = Boolean(raw.mastered);
  const ease = typeof raw.ease === 'number' && Number.isFinite(raw.ease) ? Math.min(2.8, Math.max(1.3, raw.ease)) : 2.5;
  const reps = typeof raw.reps === 'number' ? Math.max(0, raw.reps) : mastered ? Math.max(2, correct) : correct;
  const lapses = typeof raw.lapses === 'number' ? Math.max(0, raw.lapses) : wrong;
  const intervalDays =
    typeof raw.intervalDays === 'number'
      ? Math.max(0, raw.intervalDays)
      : mastered
        ? 7
        : correct > 0
          ? 1
          : 0;
  const stage: MemoryStage =
    raw.stage ??
    (mastered ? 'mastered' : intervalDays >= 3 ? 'review' : seen > 0 || correct > 0 || wrong > 0 ? 'learning' : 'new');

  return {
    seen,
    correct,
    wrong,
    mastered,
    lastReview: raw.lastReview,
    stage,
    intervalDays,
    ease,
    reps,
    lapses,
    dueAt: raw.dueAt,
    updatedAt: raw.updatedAt ?? raw.lastReview,
  };
}

/** 基于 SM-2 / FSRS 理念的轻量间隔重复调度 */
export function scheduleReview(
  prev: WordProgress | undefined,
  rating: ReviewRating,
  nowMs: number = Date.now(),
): WordProgress {
  const cur = normalizeWordProgress(prev);
  const nowIso = new Date(nowMs).toISOString();
  const prevInterval = cur.intervalDays ?? 0;
  let ease = cur.ease ?? 2.5;
  let reps = cur.reps ?? 0;
  let lapses = cur.lapses ?? 0;
  let intervalDays = prevInterval;
  let stage: MemoryStage = cur.stage ?? 'new';
  let dueMs = nowMs;

  const isCorrect = rating !== 'again';
  const correct = cur.correct + (isCorrect ? 1 : 0);
  const wrong = cur.wrong + (isCorrect ? 0 : 1);
  const seen = cur.seen + 1;

  if (rating === 'again') {
    reps = 0;
    lapses += 1;
    intervalDays = 0;
    ease = Math.max(1.3, +(ease - 0.2).toFixed(2));
    stage = 'learning';
    dueMs = nowMs + TEN_MIN_MS;
  } else if (rating === 'hard') {
    reps = Math.max(1, reps);
    intervalDays = prevInterval > 0 ? Math.max(1, Math.round(prevInterval * 1.2)) : 1;
    ease = Math.max(1.3, +(ease - 0.1).toFixed(2));
    stage = intervalDays >= 3 ? 'review' : 'learning';
    dueMs = nowMs + intervalDays * DAY_MS;
  } else {
    // rating === 'good'
    if (reps === 0) {
      intervalDays = 1;
      stage = 'learning';
    } else if (reps === 1) {
      intervalDays = 3;
      stage = 'review';
    } else if (reps === 2) {
      intervalDays = 7;
      stage = 'review';
    } else {
      intervalDays = Math.min(180, Math.max(intervalDays + 1, Math.round(prevInterval * ease)));
      ease = Math.min(2.8, +(ease + 0.08).toFixed(2));
      stage = intervalDays >= 7 ? 'mastered' : 'review';
    }
    reps += 1;
    dueMs = nowMs + intervalDays * DAY_MS;
  }

  // 兼顾「学完+测完即有正向成就感」与「到期自动回到复习队列」
  const mastered =
    rating !== 'again' &&
    ((reps >= 2 && intervalDays >= 3 && correct > wrong) || (reps >= 3 && intervalDays >= 7));
  if (mastered && stage !== 'mastered') {
    stage = 'mastered';
  }

  return {
    seen,
    correct,
    wrong,
    mastered,
    lastReview: nowIso,
    updatedAt: nowIso,
    stage,
    intervalDays,
    ease,
    reps,
    lapses,
    dueAt: new Date(dueMs).toISOString(),
  };
}

/** 判断单词当前是否已到期需要复习 */
export function isWordDue(wp: WordProgress | undefined, nowMs: number = Date.now()): boolean {
  if (!wp) return false;
  if (wp.dueAt) {
    const t = Date.parse(wp.dueAt);
    if (!Number.isNaN(t)) return t <= nowMs;
  }
  // 兼容旧数据：答错过且未掌握的词视为到期复习
  if (wp.wrong > 0 && !wp.mastered) return true;
  // 兼容旧数据：已掌握但距今超过 7 天未复习，温和唤起巩固
  if (wp.mastered && wp.lastReview) {
    const t = Date.parse(wp.lastReview);
    if (!Number.isNaN(t) && nowMs - t >= 7 * DAY_MS) return true;
  }
  return false;
}

/** 距下次复习的人性化中文文案 */
export function formatNextInterval(rating: ReviewRating, prev: WordProgress | undefined): string {
  const next = scheduleReview(prev, rating, 0);
  const d = next.intervalDays ?? 0;
  if (d <= 0) return '10分钟后';
  if (d === 1) return '1天后';
  return `${d}天后`;
}

/** 词级双向合并：按 updatedAt/lastReview 决定最新掌握状态，避免答错降级被旧云端复活 */
export function mergeWordProgress(a: WordProgress | undefined, b: WordProgress | undefined): WordProgress {
  if (!a) return normalizeWordProgress(b);
  if (!b) return normalizeWordProgress(a);

  const na = normalizeWordProgress(a);
  const nb = normalizeWordProgress(b);
  const ta = Date.parse(na.updatedAt ?? na.lastReview ?? '') || 0;
  const tb = Date.parse(nb.updatedAt ?? nb.lastReview ?? '') || 0;
  const newer = ta >= tb ? na : nb;

  return {
    seen: Math.max(na.seen, nb.seen),
    correct: Math.max(na.correct, nb.correct),
    wrong: Math.max(na.wrong, nb.wrong),
    mastered: newer.mastered,
    stage: newer.stage,
    intervalDays: newer.intervalDays,
    ease: newer.ease,
    reps: newer.reps,
    lapses: Math.max(na.lapses ?? 0, nb.lapses ?? 0),
    dueAt: newer.dueAt,
    lastReview: newer.lastReview,
    updatedAt: newer.updatedAt,
  };
}

export function mergeProgressMaps(local: ProgressMap, cloud: ProgressMap): ProgressMap {
  const out: ProgressMap = {};
  const keys = new Set([...Object.keys(local), ...Object.keys(cloud)]);
  for (const w of keys) {
    out[w] = mergeWordProgress(local[w], cloud[w]);
  }
  return out;
}

/** 按时间戳合并自编故事，保留较新的编辑 */
export function mergeStoriesWithMeta(
  localStories: Record<string, string>,
  localUpdatedAt: Record<string, string>,
  cloudStories: Record<string, string>,
  cloudUpdatedAt: Record<string, string>,
): { stories: Record<string, string>; storyUpdatedAt: Record<string, string> } {
  const stories: Record<string, string> = {};
  const storyUpdatedAt: Record<string, string> = {};
  const keys = new Set([...Object.keys(localStories), ...Object.keys(cloudStories)]);

  for (const k of keys) {
    if (k === '__meta__') continue;
    const hasL = Object.prototype.hasOwnProperty.call(localStories, k);
    const hasC = Object.prototype.hasOwnProperty.call(cloudStories, k);
    if (hasL && !hasC) {
      stories[k] = localStories[k];
      if (localUpdatedAt[k]) storyUpdatedAt[k] = localUpdatedAt[k];
    } else if (!hasL && hasC) {
      stories[k] = cloudStories[k];
      if (cloudUpdatedAt[k]) storyUpdatedAt[k] = cloudUpdatedAt[k];
    } else {
      const tl = Date.parse(localUpdatedAt[k] || '') || 0;
      const tc = Date.parse(cloudUpdatedAt[k] || '') || 0;
      if (tl >= tc) {
        stories[k] = localStories[k];
        if (localUpdatedAt[k]) storyUpdatedAt[k] = localUpdatedAt[k];
      } else {
        stories[k] = cloudStories[k];
        if (cloudUpdatedAt[k]) storyUpdatedAt[k] = cloudUpdatedAt[k];
      }
    }
  }
  return { stories, storyUpdatedAt };
}

export function mergeUserMeta(local: UserMeta, cloud: UserMeta): UserMeta {
  const dailyLog: DailyLog = { ...cloud.dailyLog };
  for (const [day, cnt] of Object.entries(local.dailyLog)) {
    dailyLog[day] = Math.max(dailyLog[day] ?? 0, cnt);
  }
  const bookmarks = [...new Set([...(cloud.bookmarks ?? []), ...(local.bookmarks ?? [])])];
  const dailyGoal = local.dailyGoal || cloud.dailyGoal || DEFAULT_DAILY_GOAL;
  const storyUpdatedAt = { ...(cloud.storyUpdatedAt ?? {}), ...(local.storyUpdatedAt ?? {}) };
  return { dailyLog, bookmarks, dailyGoal, storyUpdatedAt };
}

/** 计算当前连续学习天数与历史最长连续天数（基于本地时区 YYYY-MM-DD） */
export function computeStreak(dailyLog: DailyLog, todayDate: Date = new Date()): { current: number; best: number; totalDays: number } {
  const activeDays = Object.entries(dailyLog)
    .filter(([, count]) => count > 0)
    .map(([day]) => day)
    .sort();
  const activeSet = new Set(activeDays);
  const totalDays = activeDays.length;
  if (totalDays === 0) return { current: 0, best: 0, totalDays: 0 };

  // 计算当前连续：从今天或昨天开始往前数
  let current = 0;
  const cursor = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  if (!activeSet.has(getLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeSet.has(getLocalDateKey(cursor))) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // 计算历史最长连续
  let best = 0;
  let run = 0;
  let prevMs: number | null = null;
  for (const day of activeDays) {
    const [y, m, d] = day.split('-').map(Number);
    const ms = new Date(y, m - 1, d).getTime();
    if (prevMs !== null && Math.round((ms - prevMs) / DAY_MS) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prevMs = ms;
  }

  return { current, best, totalDays };
}

/** 生成最近 N 天的本地日期序列（从早到晚） */
export function getRecentDateKeys(days: number, todayDate: Date = new Date()): string[] {
  const out: string[] = [];
  const base = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    out.push(getLocalDateKey(d));
  }
  return out;
}
