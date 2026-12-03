import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Info, Loader2, X } from 'lucide-react';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/**
 * Count + noun with a correct singular form, e.g. `plural(1, 'submission')` → "1 submission".
 * The dashboard and builder previously rendered "1 submissions" / "1 students" because the
 * noun was hardcoded in the plural.
 */
export function plural(count: number, noun: string): string {
  return count + ' ' + noun + (count === 1 ? '' : 's');
}

/**
 * Wide data tables keep a `min-w-[…]` and scroll inside their own container, which is
 * invisible on a phone: the row simply looks cut off. This caption is rendered only below
 * the `sm` breakpoint (640px), where every table in the app is wider than the viewport, so
 * it needs no JavaScript measurement to stay accurate.
 */
export function TableScrollHint({ label = 'Swipe the table sideways to see every column.' }: { label?: string }) {
  return (
    <p className="px-4 pt-3 text-[11px] font-medium text-ink-400 sm:hidden">
      <span aria-hidden="true">↔</span> {label}
    </p>
  );
}

/**
 * Empty-state art: an open book drawn as line work in one stroke weight, used when
 * a caller has no icon of its own. It reads as this product's material instead of
 * a generic glyph dropped into a dashed box.
 */
export function PageArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 72" className={className} aria-hidden focusable="false" fill="none"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 17c9-4 18-4 27 1v38c-9-5-18-5-27-1V17Z" />
      <path d="M87 17c-9-4-18-4-27 1v38c9-5 18-5 27-1V17Z" />
      <path d="M36 18c4-2 8-2 12 0 4-2 8-2 12 0" />
      <path d="M48 20v36" opacity="0.5" />
      <path d="M18 26c3-1 6-1 9 0M18 34c3-1 6-1 9 0M69 26c3 1 6 1 9 0M69 34c3 1 6 1 9 0" opacity="0.55" />
    </svg>
  );
}

/* ------------------------------- toasts ------------------------------- */

type Toast = { id: number; message: string; tone: 'info' | 'success' | 'error' };
type ToastContextValue = { notify: (message: string, tone?: Toast['tone']) => void };

const ToastContext = createContext<ToastContextValue>({ notify: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);
  const notify = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = ++counter.current;
    setToasts(old => [...old.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setToasts(old => old.filter(item => item.id !== id)), 6000);
  }, []);
  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed inset-x-3 bottom-3 z-[100] flex flex-col items-center gap-2 sm:left-auto sm:right-4 sm:items-end" role="status" aria-live="polite">
        {toasts.map(toast => (
          <div key={toast.id} className={cx('flex w-full max-w-md items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-card',
            toast.tone === 'error' ? 'border-bad/30 bg-bad-soft text-bad' : toast.tone === 'success' ? 'border-good/30 bg-good-soft text-good' : 'border-ink/15 bg-white text-ink')}>
            {toast.tone === 'error' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : toast.tone === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
            <span className="flex-1">{toast.message}</span>
            <button onClick={() => setToasts(old => old.filter(item => item.id !== toast.id))} className="opacity-60 hover:opacity-100" aria-label="Dismiss message">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ------------------------------ primitives ----------------------------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'subtle' | 'danger';
  size?: 'sm' | 'md';
  loading?: boolean;
};

export function Button({ variant = 'ghost', size = 'md', loading, className, children, disabled, ...rest }: ButtonProps) {
  const base = variant === 'primary' ? 'btn-primary' : variant === 'subtle' ? 'btn-subtle' : variant === 'danger' ? 'btn-danger' : 'btn-ghost';
  return (
    <button {...rest} disabled={disabled || loading} className={cx(base, size === 'sm' && 'btn-sm', className)}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...rest} aria-label={label} title={label} className={cx('inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/10 bg-white text-ink-500 transition hover:border-ink/30 hover:text-ink', className)}>
      {children}
    </button>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('card', className)}>{children}</section>;
}

export function CardHead({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink/5 px-4 py-3 sm:px-5">
      <div>
        <h2 className="text-base font-semibold text-ink sm:text-lg">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-ink-500 sm:text-sm">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Field({ label, htmlFor, hint, error, children, className }: { label: string; htmlFor?: string; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-ink-400">{hint}</p>}
      {error && <p className="mt-1 text-xs font-medium text-bad">{error}</p>}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cx('input', className)} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cx('input min-h-[90px]', className)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...rest} className={cx('input', className)}>{children}</select>;
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'good' | 'bad' | 'warn' | 'brand'; className?: string }) {
  const tones: Record<string, string> = {
    neutral: 'border-ink/10 bg-paper text-ink-500',
    good: 'border-good/25 bg-good-soft text-good',
    bad: 'border-bad/25 bg-bad-soft text-bad',
    warn: 'border-accent/25 bg-accent-soft text-accent',
    brand: 'border-brand/20 bg-brand-soft text-brand',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold', tones[tone], className)}>{children}</span>;
}

export function Stat({ label, value, note, icon }: { label: string; value: ReactNode; note?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="card px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-ink-400">{label}</p>
        {icon && <span className="text-ink-400">{icon}</span>}
      </div>
      <p className="num mt-1 font-display text-2xl text-ink">{value}</p>
      {note && <p className="mt-0.5 text-xs text-ink-400">{note}</p>}
    </div>
  );
}

/**
 * Shared server-side pager for paginated tables and activity feeds. The API reports
 * `page`/`pages`, so a list that fits on one page renders nothing instead of dead
 * controls. Kept in one place so accounts, books, audit events and per-account
 * activity all page the same way.
 */
export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-ink/[0.06] px-4 py-2.5 text-xs text-ink-500">
      <span>Page {page} of {pages}</span>
      <div className="flex gap-1.5">
        <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="h-3.5 w-3.5" aria-hidden /> Prev</Button>
        <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next <ChevronRight className="h-3.5 w-3.5" aria-hidden /></Button>
      </div>
    </div>
  );
}

export function Empty({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ink/15 bg-paper/60 px-6 py-10 text-center">
      {icon ? <div className="text-ink-400">{icon}</div> : <PageArt className="h-14 w-16 text-ink-300" />}
      <p className="font-display text-lg text-ink">{title}</p>
      {hint && <p className="max-w-md text-sm text-ink-500">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-500" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 sm:items-center sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Dialog'}
        className={cx('max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-paper shadow-2xl outline-none sm:rounded-2xl scroll-thin', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-ink/10 bg-paper/95 px-5 py-4 backdrop-blur">
          <h2 className="text-lg">{title}</h2>
          <button onClick={onClose} aria-label="Close dialog" className="rounded-full p-1 text-ink-500 hover:bg-ink/5 hover:text-ink"><X className="h-5 w-5" /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-ink/10 bg-paper/95 px-5 py-3 backdrop-blur">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: Array<{ id: string; label: string; count?: number }>; value: string; onChange: (id: string) => void }) {
  return (
    <div className="scroll-thin flex gap-1 overflow-x-auto border-b border-ink/10" role="tablist">
      {tabs.map(tab => (
        <button key={tab.id} role="tab" aria-selected={value === tab.id} onClick={() => onChange(tab.id)}
          className={cx('whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold transition', value === tab.id ? 'border-brand text-brand' : 'border-transparent text-ink-500 hover:text-ink')}>
          {tab.label}{typeof tab.count === 'number' ? <span className="ml-1.5 text-xs text-ink-400">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, tone = 'brand', label }: { value: number; tone?: 'brand' | 'good' | 'bad'; label?: string }) {
  const width = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={width} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'Progress'}>
      <div className={cx('h-full rounded-full transition-all', tone === 'good' ? 'bg-good' : tone === 'bad' ? 'bg-bad' : 'bg-brand')} style={{ width: width + '%' }} />
    </div>
  );
}

/* ------------------------------ formatters ----------------------------- */

export function formatDate(value?: string | null, withTime = true): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  return date.toLocaleString(undefined, withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

export function relative(value?: string | null): string {
  if (!value) return '';
  const diff = Date.now() - Date.parse(value);
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes + ' min ago';
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + ' h ago';
  const days = Math.round(hours / 24);
  if (days < 7) return days + ' d ago';
  return formatDate(value, false);
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1) + ' ' + units[index];
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins >= 60) {
    const hours = Math.floor(mins / 60);
    return hours + 'h ' + String(mins % 60).padStart(2, '0') + 'm';
  }
  return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?';
}

export function phaseTone(phase?: string): 'neutral' | 'good' | 'bad' | 'warn' | 'brand' {
  if (phase === 'live') return 'good';
  if (phase === 'scheduled') return 'brand';
  if (phase === 'closed') return 'neutral';
  return 'warn';
}
