import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowRight, Layers, Search, Volume2, X } from 'lucide-react';
import { allWords, families } from '../data/families';
import { filterFamiliesByPack, getWordPack } from '../data/packs';
import { formatRimeLabel } from '../lib/format';
import { speak } from '../lib/audioPlayer';
import { useProgressCtx } from '../hooks/progressContext';
import { useActivePack } from '../hooks/useActivePack';
import type { ActivePackId } from '../types';
import PackSwitcher from './PackSwitcher';

interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
}

export default function CommandSearch({ open, onClose }: CommandSearchProps) {
  const [query, setQuery] = useState('');
  const [overridePack, setOverridePack] = useState<ActivePackId | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();
  const { progress } = useProgressCtx();
  const { activePack } = useActivePack();

  const searchPack = overridePack ?? activePack;

  const handleClose = () => {
    setOverridePack(null);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOverridePack(null);
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const scopedFamilies = useMemo(() => filterFamiliesByPack(families, searchPack), [searchPack]);
  const scopedWords = useMemo(
    () => (searchPack === 'all' ? allWords : allWords.filter((w) => w.packId === searchPack)),
    [searchPack],
  );

  const { matchedWords, matchedFamilies } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        matchedWords: [],
        matchedFamilies: scopedFamilies.slice(0, 6),
      };
    }

    const words = [];
    const seen = new Set<string>();
    for (const w of scopedWords) {
      if (seen.has(w.word)) continue;
      if (
        w.word.toLowerCase().includes(q) ||
        w.cn.toLowerCase().includes(q) ||
        w.rime.toLowerCase().includes(q) ||
        (w.note && w.note.toLowerCase().includes(q))
      ) {
        seen.add(w.word);
        words.push(w);
        if (words.length >= 12) break;
      }
    }

    const fams = scopedFamilies
      .filter(
        (f) =>
          f.rime.toLowerCase().includes(q) ||
          f.title.toLowerCase().includes(q) ||
          f.subtitle.toLowerCase().includes(q) ||
          (f.chapter && f.chapter.toLowerCase().includes(q)) ||
          f.id.toLowerCase().includes(q),
      )
      .slice(0, 8);

    return { matchedWords: words, matchedFamilies: fams };
  }, [query, scopedFamilies, scopedWords]);

  if (!open) return null;

  const goFamily = (id: string) => {
    setQuery('');
    handleClose();
    navigate(`/family/${id}`);
  };

  const emptyPackMeta = searchPack !== 'all' ? getWordPack(searchPack) : undefined;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center p-4 pt-12 sm:pt-20"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl surface-card overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b-2 border-[var(--ink-line)]">
          <Search className="w-5 h-5 text-subtle shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜单词、中文、词根或章节（如 shark / 鲨鱼 / EP 01）"
            className="flex-1 bg-transparent text-base font-medium outline-none placeholder:text-subtle"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[var(--surface-soft)]"
              aria-label="清空"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="px-2 py-1 rounded-lg text-xs font-bold surface-soft text-muted"
          >
            ESC
          </button>
        </div>

        <div className="px-4 py-2 border-b border-[var(--ink-line)] surface-soft">
          <PackSwitcher compact value={searchPack} onChange={setOverridePack} />
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-3 space-y-4">
          {scopedFamilies.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-bold text-muted">
                「{emptyPackMeta?.shortName ?? searchPack}」词包内容即将上线
              </p>
              <button
                type="button"
                onClick={() => setOverridePack('all')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--ink)] text-[var(--paper)] text-xs font-bold"
              >
                切换到全部词包搜索
              </button>
            </div>
          ) : (
            <>
          {matchedWords.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 text-xs font-bold text-subtle">单词结果 ({matchedWords.length})</p>
              <div className="space-y-1">
                {matchedWords.map((w) => {
                  const mastered = progress[w.word]?.mastered;
                  return (
                    <div
                      key={`${w.familyId}-${w.word}`}
                      className="flex items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-[var(--surface-soft)] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => speak(w.word)}
                        className="w-9 h-9 rounded-xl surface-soft inline-flex items-center justify-center shrink-0 hover:opacity-80"
                        aria-label={`朗读 ${w.word}`}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => goFamily(w.familyId)}
                        className="flex-1 min-w-0 text-left flex items-center justify-between gap-2"
                      >
                        <span className="min-w-0">
                          <span className="font-mono font-black text-sm mr-2">{w.display}</span>
                          <span className="text-sm text-muted">{w.cn}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {mastered && (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--ok)]/15 text-[var(--ok)] font-bold">
                              已掌握
                            </span>
                          )}
                          <span className="text-xs font-bold text-subtle truncate max-w-[110px]">{w.familyTitle}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-subtle" />
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {matchedFamilies.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 text-xs font-bold text-subtle">
                {query.trim() ? `词族结果 (${matchedFamilies.length})` : '热门词族直达'}
              </p>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {matchedFamilies.map((f) => {
                  const m = f.words.filter((w) => progress[w.word]?.mastered).length;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => goFamily(f.id)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-[var(--surface-soft)] transition-colors border border-transparent hover:border-[var(--ink-line)]"
                    >
                      <span
                        className="w-8 h-8 rounded-lg text-white text-xs font-black flex items-center justify-center shrink-0"
                        style={{ backgroundColor: f.color }}
                      >
                        <Layers className="w-4 h-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold truncate">{f.title}</span>
                        <span className="block text-xs text-subtle tabular-nums">
                          {formatRimeLabel(f)} · {m}/{f.words.length} 词
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {query.trim() && matchedWords.length === 0 && matchedFamilies.length === 0 && (
            <div className="py-10 text-center text-sm text-muted">
              未找到与「{query}」匹配的单词或词族
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
