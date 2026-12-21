import { useEffect, useState } from 'react';
import { Bookmark, Play, Square, Volume2 } from 'lucide-react';
import { speak, subscribeAudio, toggleExternalAudio } from '../lib/audioPlayer';
import { getCachedDictionary, loadDictionary, lookup, type Dictionary } from '../lib/dictionary';
import { useProgressCtx } from '../hooks/progressContext';

interface WordCardProps {
  word: string;
  color: string;
}

/**
 * 词典卡片：美/英音标、学段标签、中文释义、双语例句、真人原声与生词收藏。
 * 所有音轨统一归属 audioPlayer 管理，杜绝多音频重叠。
 */
export default function WordCard({ word, color }: WordCardProps) {
  const [dict, setDict] = useState<Dictionary | null>(() => getCachedDictionary());
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const { meta, toggleBookmark } = useProgressCtx();

  useEffect(() => {
    if (dict) return;
    let alive = true;
    loadDictionary().then((d) => {
      if (alive) setDict(d);
    });
    return () => {
      alive = false;
    };
  }, [dict]);

  useEffect(() => subscribeAudio(setPlayingKey), []);

  const entry = lookup(dict, word);
  const bookmarked = meta.bookmarks.includes(word.trim().toLowerCase());

  if (!dict) {
    return (
      <div className="surface-card rounded-3xl p-5 text-sm text-subtle">
        正在加载词典…
      </div>
    );
  }

  if (!entry) {
    return (
      <div className="surface-card rounded-3xl p-5 flex items-center justify-between gap-3">
        <span className="text-sm text-muted">词典暂未收录「{word}」，可点击上方发音或加入生词本。</span>
        <button
          type="button"
          onClick={() => toggleBookmark(word)}
          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold ink-border transition-colors ${
            bookmarked ? 'bg-[var(--warn)] text-white' : 'surface-soft'
          }`}
        >
          <Bookmark className={`w-3.5 h-3.5 ${bookmarked ? 'fill-current' : ''}`} />
          {bookmarked ? '已收藏' : '收藏'}
        </button>
      </div>
    );
  }

  return (
    <div className="surface-card rounded-3xl p-5 space-y-4">
      {/* 音标 + 收藏 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {entry.us && (
            <button
              type="button"
              onClick={() => speak(word, 'us')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl ink-border hard-shadow-sm surface-soft hover:opacity-90 transition-opacity"
            >
              <span className="text-xs font-black text-subtle">美</span>
              <span className="font-mono text-sm">/{entry.us}/</span>
              <Volume2 className="w-3.5 h-3.5 text-muted" />
            </button>
          )}
          {entry.uk && (
            <button
              type="button"
              onClick={() => speak(word, 'uk')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl ink-border hard-shadow-sm bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors"
            >
              <span className="text-xs font-black text-subtle">英</span>
              <span className="font-mono text-sm">/{entry.uk}/</span>
              <Volume2 className="w-3.5 h-3.5 text-muted" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => toggleBookmark(word)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold ink-border transition-colors ${
            bookmarked ? 'bg-[var(--warn)] text-white' : 'bg-[var(--surface)] hover:bg-[var(--surface-soft)]'
          }`}
        >
          <Bookmark className={`w-3.5 h-3.5 ${bookmarked ? 'fill-current' : ''}`} />
          {bookmarked ? '已收藏' : '加入生词本'}
        </button>
      </div>

      {/* 学段标签 */}
      {entry.exam && entry.exam.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {entry.exam.map((tag) => (
            <span
              key={tag}
              className="text-xs font-bold px-2.5 py-0.5 rounded-full surface-soft text-muted"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* 中文释义 */}
      {entry.cn && entry.cn.length > 0 && (
        <div className="space-y-1">
          {entry.cn.map((line, i) => (
            <p key={i} className="text-sm font-bold leading-relaxed">
              {line}
            </p>
          ))}
        </div>
      )}

      {/* 双语例句 */}
      {entry.ex && entry.ex.length > 0 && (
        <div>
          <p className="text-xs font-black text-subtle mb-2">双语例句</p>
          <div className="space-y-2.5">
            {entry.ex.slice(0, 2).map((s, i) => (
              <div key={i} className="flex gap-2.5 items-start">
                <button
                  type="button"
                  onClick={() => speak(s.en)}
                  className="mt-0.5 w-8 h-8 shrink-0 rounded-full surface-soft flex items-center justify-center hover:opacity-80"
                  aria-label="朗读例句"
                >
                  <Volume2 className="w-3.5 h-3.5 text-muted" />
                </button>
                <div className="min-w-0">
                  <p className="text-sm leading-snug">{s.en}</p>
                  {s.zh && <p className="text-xs text-muted mt-0.5">{s.zh}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 真人原声 */}
      {entry.orig && entry.orig.length > 0 && (
        <div>
          <p className="text-xs font-black text-subtle mb-2">真人原声</p>
          <div className="space-y-2">
            {entry.orig.slice(0, 2).map((s, i) => {
              const key = `${word}-orig-${i}`;
              const canPlay = Boolean(s.audio);
              const isPlaying = playingKey === key;
              return (
                <div key={i} className="flex gap-2.5 items-start rounded-2xl p-3 ink-border-subtle surface-soft">
                  {canPlay ? (
                    <button
                      type="button"
                      onClick={() => toggleExternalAudio(s.audio!, key)}
                      className="mt-0.5 w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-white"
                      style={{ backgroundColor: color }}
                      aria-label={isPlaying ? '停止播放' : '播放原声'}
                    >
                      {isPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                  ) : (
                    <span className="mt-0.5 w-8 h-8 shrink-0 rounded-full bg-[var(--surface)] flex items-center justify-center">
                      <Volume2 className="w-3.5 h-3.5 text-subtle" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm leading-snug">{s.en}</p>
                    {s.zh && <p className="text-xs text-muted mt-0.5">{s.zh}</p>}
                    {(s.src || s.dur) && (
                      <p className="text-xs font-bold text-subtle mt-1 tabular-nums">
                        {s.src}
                        {s.src && s.dur ? ' · ' : ''}
                        {s.dur ? `${s.dur}s` : ''}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
