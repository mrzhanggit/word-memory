import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Volume2 } from 'lucide-react';
import { letterArts, pictoWords } from '../data/letters';
import { speak } from '../lib/audioPlayer';
import InfoTip from '../components/InfoTip';

const palette = ['#e15a3b', '#4a6fa5', '#c88a22', '#2f6f5e', '#c25e7e', '#7a5c9e', '#b0762a', '#3e7ca6'];

export default function Letters() {
  const [selectedLetter, setSelectedLetter] = useState<string | null>(null);
  const active = letterArts.find((l) => l.letter === selectedLetter) ?? null;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-10 space-y-9">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl sm:text-3xl font-black">字母象形馆</h1>
          <InfoTip text="把 26 个英文字母当作图画看：点击字母卡查看画面联想，点击示例单词与象形词可立即听发音。" />
        </div>
        <span className="text-xs font-bold text-muted tabular-nums">
          {letterArts.length} 个字母 · {pictoWords.length} 个象形词
        </span>
      </div>

      {/* A-Z 快速锚点条（桌面自动换行完整展示，移动端横向顺滑滑动） */}
      <div className="flex gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedLetter(null)}
          className={`min-h-[36px] px-3 rounded-xl text-xs font-black ink-border shrink-0 transition-colors ${
            selectedLetter === null ? 'bg-[var(--ink)] text-[var(--paper)]' : 'bg-[var(--surface)] text-muted'
          }`}
        >
          全部
        </button>
        {letterArts.map((l) => (
          <button
            key={l.letter}
            type="button"
            onClick={() => setSelectedLetter(selectedLetter === l.letter ? null : l.letter)}
            className={`min-h-[36px] min-w-[36px] rounded-xl font-mono text-xs font-black ink-border shrink-0 transition-colors ${
              selectedLetter === l.letter ? 'bg-[var(--brand)] text-white' : 'bg-[var(--surface)] text-muted'
            }`}
          >
            {l.letter}
          </button>
        ))}
      </div>

      {/* 26 字母象形卡片 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {(active ? [active] : letterArts).map((l, i) => {
          const color = palette[i % palette.length];
          return (
            <div
              key={l.letter}
              className="surface-card-sm rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3 hover:-translate-y-0.5 transition-transform"
            >
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <button
                    type="button"
                    onClick={() => speak(l.letter)}
                    className="w-12 h-12 rounded-2xl ink-border hard-shadow-sm flex items-center justify-center shrink-0 hover:opacity-90"
                    style={{ backgroundColor: color }}
                    aria-label={`朗读字母 ${l.letter}`}
                  >
                    <span className="text-2xl font-black text-white font-mono">{l.letter}</span>
                  </button>
                  <div className="min-w-0">
                    <p className="font-black text-base leading-snug">{l.shape}</p>
                    <span className="text-xs font-mono text-subtle">{l.letter} / {l.letter.toLowerCase()}</span>
                  </div>
                </div>
                <p className="text-xs text-muted leading-relaxed">{l.scene}</p>
              </div>

              {l.examples && l.examples.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--ink-line)]">
                  {l.examples.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => speak(ex)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg surface-soft text-xs font-mono font-bold hover:opacity-80"
                    >
                      {ex}
                      <Volume2 className="w-3 h-3 text-subtle" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 象形单词画廊 */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <h2 className="text-xl sm:text-2xl font-black">单词本身就是一幅画</h2>
          <InfoTip text="盯着红色高亮字母看三秒，让字形直接变成物体画面，点击即可朗读或跳进对应词族。" />
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {pictoWords.map((p) => (
            <div key={p.word} className="surface-card rounded-3xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-center gap-1 py-3 flex-wrap">
                  {p.parts.map((pt, i) => (
                    <div key={i} className="text-center">
                      <span
                        className={`inline-block font-mono font-black text-4xl sm:text-5xl px-1 rounded-xl ${
                          pt.mark
                            ? 'text-[var(--brand)] bg-[var(--brand)]/10 border-b-4 border-[var(--brand)]'
                            : ''
                        }`}
                      >
                        {pt.ch}
                      </span>
                      {pt.mark && (
                        <p className="text-[11px] font-black text-[var(--brand)] mt-1 whitespace-nowrap">{pt.mark}</p>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-center gap-2 mt-2">
                  <span className="font-mono font-black text-lg">{p.word.toUpperCase()}</span>
                  <span className="text-sm font-bold text-muted">· {p.cn}</span>
                  <button
                    type="button"
                    onClick={() => speak(p.word)}
                    aria-label={`朗读 ${p.word}`}
                    className="w-8 h-8 rounded-full surface-soft inline-flex items-center justify-center hover:opacity-80"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-center text-xs text-muted leading-relaxed mt-2">{p.desc}</p>
              </div>

              {p.familyId && (
                <Link
                  to={`/family/${p.familyId}`}
                  className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl surface-soft text-xs font-bold hover:opacity-85"
                >
                  去对应词族看故事 <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
