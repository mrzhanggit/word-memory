import type { ActivePackId, FamilyMode, WordFamily, WordPack } from '../types';

export const DEFAULT_PACK_ID = 'classic';

export const VALID_FAMILY_MODES: readonly FamilyMode[] = ['rime', 'root', 'scene'] as const;

export const wordPacks: WordPack[] = [
  {
    id: 'classic',
    name: '经典图像 378 族',
    shortName: '经典 378 族',
    description: '源自《图像英文记忆法》，用 X/Y 轴押韵矩阵与荒谬故事串联记忆基础及核心词汇。',
    mode: 'rime',
    color: '#E15A3B',
    badge: '押韵词族',
  },
  {
    id: 'old-man-sea',
    name: '《老人与海》进阶词包',
    shortName: '老人与海',
    description: '以深海搏斗多幕剧情串联英文原著阅读进阶词汇，结合词根联想与插画场景成组记忆。',
    mode: 'scene',
    color: '#2B6CB0',
    badge: '剧情场景',
  },
];

export const packById = new Map<string, WordPack>(wordPacks.map((p) => [p.id, p]));

/** 查询词包元数据 */
export function getWordPack(packId: string | undefined): WordPack | undefined {
  if (!packId) return undefined;
  return packById.get(packId);
}

/** 校验词包标识是否合法（支持 'all' 与已注册词包） */
export function isValidPackId(packId: string | null | undefined): packId is ActivePackId {
  if (!packId) return false;
  return packId === 'all' || packById.has(packId);
}

/** 解析词族所属词包（旧 378 族未写 packId 时默认归属 'classic'） */
export function getFamilyPackId(family: Pick<WordFamily, 'packId'>): string {
  return family.packId ?? DEFAULT_PACK_ID;
}

/** 解析词族成族模式（优先显式 mode，其次继承所属词包默认模式，最终默认 'rime'） */
export function getFamilyMode(family: Pick<WordFamily, 'mode' | 'packId'>): FamilyMode {
  if (family.mode) return family.mode;
  if (family.packId) {
    const pack = packById.get(family.packId);
    if (pack) return pack.mode;
  }
  return 'rime';
}

/** 按当前选中词包筛选词族列表 */
export function filterFamiliesByPack(
  list: readonly WordFamily[],
  activePack: ActivePackId,
): WordFamily[] {
  if (activePack === 'all') return [...list];
  return list.filter((f) => getFamilyPackId(f) === activePack);
}

export interface PackStats {
  packId: ActivePackId;
  familyCount: number;
  wordSlotCount: number;
  uniqueWordCount: number;
}

/** 计算指定词包（或全部）的词族数、词位数与独立词数 */
export function getPackStats(
  list: readonly WordFamily[],
  activePack: ActivePackId = 'all',
): PackStats {
  const matched = filterFamiliesByPack(list, activePack);
  let wordSlotCount = 0;
  const unique = new Set<string>();
  for (const f of matched) {
    wordSlotCount += f.words.length;
    for (const w of f.words) {
      unique.add(w.word.trim().toLowerCase());
    }
  }
  return {
    packId: activePack,
    familyCount: matched.length,
    wordSlotCount,
    uniqueWordCount: unique.size,
  };
}

/** 一次汇总全部词包与各独立词包的统计信息 */
export function getAllPackStats(list: readonly WordFamily[]): Record<string, PackStats> {
  const result: Record<string, PackStats> = {
    all: getPackStats(list, 'all'),
  };
  for (const pack of wordPacks) {
    result[pack.id] = getPackStats(list, pack.id);
  }
  return result;
}

/** 提取指定词包内的独立英文单词集合（统一小写） */
export function getPackWordSet(
  list: readonly WordFamily[],
  activePack: ActivePackId,
): Set<string> {
  const matched = filterFamiliesByPack(list, activePack);
  const words = new Set<string>();
  for (const f of matched) {
    for (const w of f.words) {
      words.add(w.word.trim().toLowerCase());
    }
  }
  return words;
}
