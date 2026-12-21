// 词典数据层：按需拉取 public/dictionary.json（约 99.7% 词库覆盖）并常驻内存。
// 支持学段标签聚合（供词族广场按 初中/高中/CET4/CET6/考研 筛选）。

import type { WordFamily } from '../types';

export interface DictExample {
  en: string;
  zh?: string;
}

export interface DictAuthSentence {
  en: string;
  src?: string;
}

export interface DictOrigSentence {
  en: string;
  zh?: string;
  src?: string;
  audio?: string;
  cover?: string;
  dur?: number;
  type?: 'video';
}

export interface DictEntry {
  us?: string;
  uk?: string;
  cn?: string[];
  exam?: string[];
  ex?: DictExample[];
  auth?: DictAuthSentence[];
  orig?: DictOrigSentence[];
}

export type Dictionary = Record<string, DictEntry>;

let cache: Dictionary | null = null;
let inflight: Promise<Dictionary> | null = null;

export function getCachedDictionary(): Dictionary | null {
  return cache;
}

/** 按需加载词典（同一会话只请求一次；支持 VITE_DICT_URL 覆盖） */
export function loadDictionary(): Promise<Dictionary> {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;

  const customUrl = (import.meta.env.VITE_DICT_URL as string | undefined)?.trim();
  const base = import.meta.env.BASE_URL || '/';
  const primary = customUrl || `${base}dictionary.json`;

  inflight = fetch(primary)
    .then((r) => (r.ok ? (r.json() as Promise<Dictionary>) : ({} as Dictionary)))
    .then((d) => {
      cache = d;
      return d;
    })
    .catch(() => {
      cache = {};
      return {} as Dictionary;
    });

  return inflight;
}

/** 查询词条（需词典已加载完成） */
export function lookup(dict: Dictionary | null, word: string): DictEntry | undefined {
  if (!dict || !word) return undefined;
  return dict[word.trim().toLowerCase()];
}

export const EXAM_FILTER_ORDER = ['初中', '高中', 'CET4', 'CET6', '考研', 'TOEFL', 'IELTS'] as const;

/** 提取一个词族包含的所有考试学段标签 */
export function getFamilyExamTags(dict: Dictionary | null, family: WordFamily): string[] {
  if (!dict) return [];
  const tags = new Set<string>();
  for (const w of family.words) {
    const entry = lookup(dict, w.word);
    if (entry?.exam) {
      for (const t of entry.exam) tags.add(t);
    }
  }
  return [...tags];
}
