import { useRef, useState, type ReactNode } from 'react';
import { Bookmark, ChevronRight, Flame, Search, Star } from 'lucide-react';
import { cx, useToast } from '../ui';
import { InkUnderline } from './marks';

/* ------------------------------- headings ------------------------------- */

export function SectionTitle({
  title,
  subtitle,
  action,
  onAction,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: string;
  onAction?: () => void;
  className?: string;
}) {
  return (
    <div className={cx('flex items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        <h2 className="text-[22px] leading-tight sm:text-[26px]">{title}</h2>
        {/* The one signature detail: a hand-drawn underline under each section title. */}
        <InkUnderline className="ink-underline mt-0.5" width={72} />
        {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {action && (
        <button onClick={onAction} className="shrink-0 text-sm font-bold text-ink-500 transition hover:text-brand">
          {action}
        </button>
      )}
    </div>
  );
}

/* -------------------------------- layout -------------------------------- */

export function HScroll({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('snap-row -mx-4 px-4 pb-1 sm:-mx-1 sm:px-1', className)}>{children}</div>;
}

export function IconTile({ children, tone = 'sky', className }: { children: ReactNode; tone?: 'sky' | 'mint' | 'sun' | 'grape' | 'accent'; className?: string }) {
  const tones: Record<string, string> = {
    sky: 'bg-sky-soft text-[#2A6BE0]',
    mint: 'bg-[#E7F6EE] text-[#1C7C4A]',
    sun: 'bg-sun-soft text-[#B98600]',
    grape: 'bg-grape-soft text-grape',
    accent: 'bg-accent-soft text-accent',
  };
  return <span className={cx('flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[15px]', tones[tone], className)}>{children}</span>;
}

/* -------------------------------- buttons ------------------------------- */

export function BookmarkButton({ label, className }: { label?: string; className?: string }) {
  const [saved, setSaved] = useState(false);
  const { notify } = useToast();
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label ? (saved ? 'Remove ' + label + ' from your list' : 'Save ' + label + ' to your list') : 'Save to your list'}
      onClick={event => {
        event.stopPropagation();
        setSaved(value => !value);
        notify(saved ? 'Removed from your list.' : 'Saved to your list.', 'success');
      }}
      className={cx(
        'absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-lg bg-white/95 text-ink shadow-sm ring-1 ring-ink/5 transition hover:scale-105',
        className,
      )}
    >
      <Bookmark className={cx('h-3.5 w-3.5', saved && 'fill-ink')} aria-hidden />
    </button>
  );
}

export function PillButton({ children, onClick, className }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button
      onClick={onClick}
      className={cx('inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3.5 py-2 text-[13px] font-bold text-ink transition hover:border-ink/25 hover:bg-paper', className)}
    >
      {children}
    </button>
  );
}

/* --------------------------------- bits --------------------------------- */

export function StreakPill({ days, className }: { days: number; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 text-[13px] font-bold text-ink', className)}>
      <Flame className="h-4 w-4 fill-accent text-accent" aria-hidden />
      {days}
    </span>
  );
}

export function Rating({ value, count, className }: { value: number; count?: string; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 text-[11px] font-semibold text-ink-500', className)}>
      <Star className="h-3 w-3 fill-ink text-ink" aria-hidden />
      {value.toFixed(1)}{count ? ` (${count})` : ''}
    </span>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder = 'Search',
  className,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  onSubmit?: () => void;
}) {
  return (
    <label className={cx('flex items-center gap-2.5 rounded-full bg-white/95 px-4 py-3 shadow-[0_6px_20px_-16px_rgba(11,11,20,.9)] ring-1 ring-ink/5', className)}>
      <Search className="h-4 w-4 text-ink-400" aria-hidden />
      <input
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') onSubmit?.(); }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full bg-transparent text-[15px] font-medium text-ink outline-none placeholder:text-ink-400"
      />
      {value && (
        <button type="button" onClick={() => onChange('')} className="text-[11px] font-bold text-ink-400 hover:text-ink">
          Clear
        </button>
      )}
    </label>
  );
}

export function SeeAll({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-0.5 text-[13px] font-bold text-ink-500 transition hover:text-brand">
      See all <ChevronRight className="h-3.5 w-3.5" aria-hidden />
    </button>
  );
}

/** Simple horizontal drag-scroll hook used by the carousels. */
export function useDragScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const state = useRef({ down: false, startX: 0, scroll: 0 });
  return {
    ref,
    onPointerDown: (event: React.PointerEvent) => {
      if (!ref.current) return;
      state.current = { down: true, startX: event.clientX, scroll: ref.current.scrollLeft };
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (!ref.current || !state.current.down) return;
      ref.current.scrollLeft = state.current.scroll - (event.clientX - state.current.startX);
    },
    onPointerUp: () => { state.current.down = false; },
    onPointerLeave: () => { state.current.down = false; },
  };
}
