import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { allWords, families } from '../data/families';
import {
  filterFamiliesByPack,
  getAllPackStats,
  getPackWordSet,
  getWordPack,
  isValidPackId,
  type PackStats,
} from '../data/packs';
import type { ActivePackId, WordFamily, WordPack } from '../types';

export const ACTIVE_PACK_STORAGE_KEY = 'wm_active_pack';

function readStoredPack(): ActivePackId {
  try {
    const raw = localStorage.getItem(ACTIVE_PACK_STORAGE_KEY);
    if (isValidPackId(raw)) return raw;
  } catch {
    /* ignore storage errors */
  }
  return 'all';
}

export interface ActivePackApi {
  activePack: ActivePackId;
  setActivePack: (next: ActivePackId) => void;
  activePackMeta: WordPack | null;
  packFamilies: WordFamily[];
  packWords: typeof allWords;
  packWordSlotCount: number;
  packWordSet: Set<string>;
  packStats: Record<string, PackStats>;
}

export function useActivePackState(): ActivePackApi {
  const [activePack, setActivePackState] = useState<ActivePackId>(readStoredPack);

  const setActivePack = useCallback((next: ActivePackId) => {
    const safe: ActivePackId = isValidPackId(next) ? next : 'all';
    setActivePackState(safe);
    try {
      localStorage.setItem(ACTIVE_PACK_STORAGE_KEY, safe);
    } catch {
      /* ignore quota errors */
    }
  }, []);

  const packStats = useMemo(() => getAllPackStats(families), []);

  const activePackMeta = useMemo(
    () => (activePack === 'all' ? null : (getWordPack(activePack) ?? null)),
    [activePack],
  );

  const packFamilies = useMemo(
    () => filterFamiliesByPack(families, activePack),
    [activePack],
  );

  const packWords = useMemo(
    () => (activePack === 'all' ? allWords : allWords.filter((w) => w.packId === activePack)),
    [activePack],
  );

  const packWordSlotCount = useMemo(
    () => packFamilies.reduce((sum, f) => sum + f.words.length, 0),
    [packFamilies],
  );

  const packWordSet = useMemo(
    () => getPackWordSet(families, activePack),
    [activePack],
  );

  return {
    activePack,
    setActivePack,
    activePackMeta,
    packFamilies,
    packWords,
    packWordSlotCount,
    packWordSet,
    packStats,
  };
}

export const PackContext = createContext<ActivePackApi | null>(null);

export function useActivePack(): ActivePackApi {
  const ctx = useContext(PackContext);
  if (!ctx) throw new Error('PackContext 未提供');
  return ctx;
}
