import type { FamilyWord, StorySegment, WordFamily } from '../types';

/** 统一格式化词族韵脚/词根徽章（兼容词首、词尾、混合三类词族） */
export function formatRimeLabel(family: Pick<WordFamily, 'rime' | 'rimePosition'>): string {
  if (family.rimePosition === 'start') return `${family.rime}-`;
  if (family.rimePosition === 'mixed') return family.rime;
  return `-${family.rime}`;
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
  const cleanOnset = word.onset.replace(/ø\+/g, '').replace(/\+ø/g, '').replace(/^ø$/, '—').toUpperCase();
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
