import type { FamilyWord, StorySegment, WordFamily } from '../types';
import { getFamilyMode } from '../data/packs';

/**
 * 统一格式化词族短标签：
 * - rime 模式：沿用词首/词尾/混合规则（如 `-ARK`、`BEE-`）
 * - root 模式：支持显式前后缀位置或居中词根（如 `SPECT`、`-PORT`、`PRE-`）
 * - scene 模式：直接展示干净章节/剧集编号（如 `EP 01`，不硬加伪韵脚连字符）
 */
export function formatRimeLabel(
  family: Pick<WordFamily, 'rime' | 'rimePosition' | 'mode' | 'packId'>,
): string {
  const mode = getFamilyMode(family);
  const clean = family.rime.trim();
  if (mode === 'scene') return clean;
  if (mode === 'root') {
    if (family.rimePosition === 'start') return `${clean}-`;
    if (family.rimePosition === 'end') return `-${clean}`;
    return clean;
  }
  if (family.rimePosition === 'start') return `${clean}-`;
  if (family.rimePosition === 'mixed') return clean;
  return `-${clean}`;
}

/**
 * 格式化完整徽章文案（适配卡片角标、详情页主徽章与测验提示）：
 * - rime：`-ARK 家族`
 * - root：`SPECT 词根`
 * - scene：`EP 01`（开启 withChapter 且含 chapter 时为 `EP 01 · 第一幕 · 破晓启航`）
 */
export function formatFamilyBadge(
  family: Pick<WordFamily, 'rime' | 'rimePosition' | 'mode' | 'packId' | 'chapter'>,
  options?: { withChapter?: boolean },
): string {
  const mode = getFamilyMode(family);
  const label = formatRimeLabel(family);
  if (mode === 'scene') {
    if (options?.withChapter && family.chapter) {
      return `${label} · ${family.chapter}`;
    }
    return label;
  }
  if (mode === 'root') {
    return `${label} 词根`;
  }
  return `${label} 家族`;
}

export interface WordRootHighlight {
  before: string;
  match: string;
  after: string;
  matched: boolean;
}

/**
 * root 模式下的词根高亮拆解：在单词中精准定位共同词根（不区分大小写）。
 */
export function splitWordRoot(
  word: Pick<FamilyWord, 'display' | 'rimePosition'>,
  family: Pick<WordFamily, 'rime' | 'rimePosition'>,
): WordRootHighlight {
  const full = word.display.toUpperCase();
  const root = family.rime.trim().toUpperCase();
  if (!root) {
    return { before: full, match: '', after: '', matched: false };
  }
  const preferEnd = (word.rimePosition ?? family.rimePosition) === 'end';
  const idx = preferEnd ? full.lastIndexOf(root) : full.indexOf(root);
  if (idx < 0) {
    return { before: full, match: '', after: '', matched: false };
  }
  return {
    before: full.slice(0, idx),
    match: full.slice(idx, idx + root.length),
    after: full.slice(idx + root.length),
    matched: true,
  };
}

export interface WordMatrixParts {
  left: string;
  middle?: string;
  right: string;
  leftIsRime: boolean;
  middleIsRime?: boolean;
  rightIsRime: boolean;
}

/**
 * 智能拆解 X 轴（共同词根）与 Y 轴（附加字母），
 * 彻底修复类似 `B+F + BEE = BEEF`、`ø+MAN + TRU = TRUMAN` 的畸变展示。
 */
export function splitWordMatrix(word: FamilyWord, family: WordFamily): WordMatrixParts {
  const full = word.display.toUpperCase();
  const rime = family.rime.toUpperCase();
  const preferStart = (word.rimePosition ?? family.rimePosition) === 'start';
  const idx = preferStart ? full.indexOf(rime) : full.lastIndexOf(rime);

  if (idx >= 0) {
    const before = full.slice(0, idx);
    const after = full.slice(idx + rime.length);

    if (!before && !after) {
      return { left: '—', right: rime, leftIsRime: false, rightIsRime: true };
    }
    if (!before && after) {
      // 共同部分在词首，例如 BEE + F = BEEF / TRU + MAN = TRUMAN
      return { left: rime, right: after, leftIsRime: true, rightIsRime: false };
    }
    if (before && !after) {
      // 共同部分在词尾，例如 SP + ARK = SPARK / DOWNT + OWN = DOWNTOWN
      return { left: before, right: rime, leftIsRime: false, rightIsRime: true };
    }
    // 共同部分在中间，例如 UN + RIME + ED
    return {
      left: before,
      middle: rime,
      right: after,
      leftIsRime: false,
      middleIsRime: true,
      rightIsRime: false,
    };
  }

  // 少数变体词（如 art 族里的 war、zzz 族里的 doze）按原始位置优雅展示
  const rimeAtStart = (word.rimePosition ?? family.rimePosition) === 'start';
  const cleanOnset = (word.onset ?? '').replace(/ø\+/g, '').replace(/\+ø/g, '').replace(/^ø$/, '—').toUpperCase();
  if (rimeAtStart) {
    return { left: rime, right: cleanOnset || '—', leftIsRime: true, rightIsRime: false };
  }
  return { left: cleanOnset || '—', right: rime, leftIsRime: false, rightIsRime: true };
}

/** 拼写题规范化对比（兼容含空格/连字符的短语，如 weed out、t-bone） */
export function normalizeSpellText(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** 校验拼写输入（支持精准匹配与去空格/连字符容错） */
export function isSpellMatch(typed: string, answer: string): boolean {
  const a = normalizeSpellText(typed);
  const b = normalizeSpellText(answer);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.replace(/[\s-]+/g, '') === b.replace(/[\s-]+/g, '');
}

/**
 * 将用户自编故事自动匹配出高亮剧情词分段，
 * 让用户在学习页、测验页也能真正用上自己编的荒谬故事。
 */
export function segmentCustomStory(customStory: string, family: WordFamily): StorySegment[] {
  const text = customStory.trim();
  if (!text) return family.story;

  // 收集每个单词可用的中文关键词（含原故事中的词形及中文释义拆词）
  const keywords: { kw: string; word: string }[] = [];
  for (const seg of family.story) {
    if (seg.word && seg.text.trim()) {
      keywords.push({ kw: seg.text.trim(), word: seg.word });
    }
  }
  for (const w of family.words) {
    const parts = w.cn
      .split(/[、，,；;（）()\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 1);
    for (const p of parts) {
      keywords.push({ kw: p, word: w.word });
    }
    keywords.push({ kw: w.word, word: w.word });
  }

  // 按长度降序匹配避免短词抢占
  const uniqueKws = [...new Map(keywords.map((k) => [`${k.kw.toLowerCase()}::${k.word}`, k])).values()].sort(
    (a, b) => b.kw.length - a.kw.length,
  );

  const lower = text.toLowerCase();
  const occupied: Array<{ start: number; end: number }> = [];
  const hits: Array<{ start: number; end: number; text: string; word: string }> = [];
  const usedWords = new Set<string>();

  for (const item of uniqueKws) {
    if (usedWords.has(item.word)) continue;
    const needle = item.kw.toLowerCase();
    let from = 0;
    let pos = lower.indexOf(needle, from);
    while (pos >= 0 && occupied.some((r) => pos < r.end && pos + needle.length > r.start)) {
      from = pos + 1;
      pos = lower.indexOf(needle, from);
    }
    if (pos >= 0) {
      occupied.push({ start: pos, end: pos + needle.length });
      hits.push({ start: pos, end: pos + needle.length, text: text.slice(pos, pos + needle.length), word: item.word });
      usedWords.add(item.word);
    }
  }

  hits.sort((a, b) => a.start - b.start);
  const segs: StorySegment[] = [];
  let cursor = 0;
  for (const h of hits) {
    if (h.start > cursor) segs.push({ text: text.slice(cursor, h.start) });
    segs.push({ text: h.text, word: h.word });
    cursor = h.end;
  }
  if (cursor < text.length) segs.push({ text: text.slice(cursor) });
  return segs.length ? segs : [{ text }];
}
