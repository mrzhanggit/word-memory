import { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';

interface InfoTipProps {
  text: string;
  label?: string;
  align?: 'left' | 'right';
}

/**
 * 信息收纳气泡（点击触发，兼容移动端触摸与 PC 键盘，严禁仅靠 hover）。
 * 用于保持主界面文案克制，将规则与原理说明收纳在标题旁。
 */
export default function InfoTip({ text, label = '说明', align = 'left' }: InfoTipProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={label}
        aria-expanded={open}
        className="w-6 h-6 rounded-full inline-flex items-center justify-center text-subtle hover:text-[var(--ink)] hover:bg-[var(--surface-soft)] transition-colors"
      >
        <Info className="w-4 h-4" />
      </button>
      {open && (
        <div
          role="tooltip"
          className={`absolute top-full mt-2 z-50 w-64 sm:w-72 max-w-[calc(100vw-2rem)] rounded-2xl surface-card-sm p-3.5 text-xs leading-relaxed text-muted font-normal whitespace-pre-line ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {text}
        </div>
      )}
    </span>
  );
}
