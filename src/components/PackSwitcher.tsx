import { wordPacks } from '../data/packs';
import { useActivePack } from '../hooks/useActivePack';
import type { ActivePackId } from '../types';
import InfoTip from './InfoTip';

interface PackSwitcherProps {
  /** 可选覆盖当前选中值（用于搜索弹窗等局部临时切换场景） */
  value?: ActivePackId;
  onChange?: (packId: ActivePackId) => void;
  showInfoTip?: boolean;
  compact?: boolean;
}

/**
 * 全站词包切换器：支持「全部 / 经典 378 族 / 老人与海」一键切换。
 * 移动端横向滑动不折行，按钮热区 ≥ 40px，文案克制，详细说明收纳到 InfoTip。
 */
export default function PackSwitcher({
  value,
  onChange,
  showInfoTip = false,
  compact = false,
}: PackSwitcherProps) {
  const { activePack, setActivePack, packStats } = useActivePack();
  const current = value ?? activePack;
  const select = onChange ?? setActivePack;

  const items: { id: ActivePackId; label: string; count: number; color?: string }[] = [
    { id: 'all', label: '全部', count: packStats.all?.familyCount ?? 0 },
    ...wordPacks.map((p) => ({
      id: p.id,
      label: p.shortName,
      count: packStats[p.id]?.familyCount ?? 0,
      color: p.color,
    })),
  ];

  const tipText = wordPacks
    .map((p) => `· ${p.name}（${p.badge}）：${p.description}`)
    .join('\n');

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 max-w-full">
      <div
        role="tablist"
        aria-label="词包切换"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1 sm:flex-initial"
      >
        {items.map((item) => {
          const active = current === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => select(item.id)}
              className={`shrink-0 inline-flex items-center gap-1 sm:gap-1.5 rounded-full font-bold transition-colors ${
                compact ? 'min-h-[36px] px-2.5 sm:px-3 py-1 text-xs' : 'min-h-[40px] px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm'
              } ${
                active
                  ? 'bg-[var(--ink)] text-[var(--paper)] ink-border'
                  : 'bg-[var(--surface)] text-muted ink-border-subtle hover:border-[var(--ink-border)] hover:text-[var(--ink)]'
              }`}
            >
              {item.color && (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
              )}
              <span>{item.label}</span>
              <span
                className={`text-[11px] px-1.5 py-0.2 rounded-full font-black tabular-nums ${
                  active ? 'bg-white/20 dark:bg-black/15 text-[var(--paper)]' : 'surface-soft text-subtle'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {showInfoTip && (
        <span className="shrink-0">
          <InfoTip align="right" label="词包说明" text={tipText} />
        </span>
      )}
    </div>
  );
}
