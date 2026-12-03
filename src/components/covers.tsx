import { cx } from '../ui';

export type CoverVariant = 'keys' | 'dots' | 'sun' | 'gems' | 'grid' | 'sky';

const ORDER: CoverVariant[] = ['keys', 'dots', 'sun', 'gems', 'grid', 'sky'];

export function coverVariant(index: number): CoverVariant {
  return ORDER[Math.abs(index) % ORDER.length];
}

function Art({ variant }: { variant: CoverVariant }) {
  if (variant === 'keys') {
    return (
      <div className="absolute inset-0 bg-[#F7E7CE]" aria-hidden>
        <svg viewBox="0 0 120 160" className="h-full w-full" preserveAspectRatio="none">
          <circle cx="92" cy="26" r="30" fill="none" stroke="#F2A03D" strokeWidth="4" />
          <path d="M8 62h46" stroke="#0B57FF" strokeWidth="4" strokeLinecap="round" />
          <path d="M4 76h30" stroke="#F2A03D" strokeWidth="4" strokeLinecap="round" />
          <path d="M58 96c14-18 26 8 12 16s-30 6-22-10 32-2 36 10" stroke="#7A3FF2" strokeWidth="4" fill="none" strokeLinecap="round" />
          <g stroke="#D81B7A" strokeWidth="4" strokeLinecap="round" fill="none">
            <circle cx="26" cy="112" r="7" />
            <path d="M31 117l10 12" />
            <circle cx="74" cy="122" r="6" />
            <path d="M70 127l-6 14" />
          </g>
          <g stroke="#2A55C8" strokeWidth="3" strokeLinecap="round" fill="none">
            <circle cx="96" cy="118" r="5" />
            <path d="M92 122l-8 10" />
          </g>
        </svg>
      </div>
    );
  }
  if (variant === 'dots') {
    return (
      <div
        className="absolute inset-0 bg-[#14213D]"
        style={{ backgroundImage: 'radial-gradient(rgba(96,140,210,.75) 1px, transparent 1px)', backgroundSize: '4px 4px' }}
        aria-hidden
      />
    );
  }
  if (variant === 'sun') {
    return (
      <div className="absolute inset-0 bg-[#FFE24B]" aria-hidden>
        <svg viewBox="0 0 120 160" className="h-full w-full" preserveAspectRatio="none">
          <ellipse cx="34" cy="26" rx="26" ry="12" fill="#FFFFFF" />
          <ellipse cx="52" cy="30" rx="18" ry="10" fill="#FFFFFF" />
          <ellipse cx="96" cy="72" rx="22" ry="11" fill="#FFFFFF" />
          <path d="M14 118c10-14 24-14 34 0" stroke="#F4A200" strokeWidth="5" fill="none" strokeLinecap="round" />
          <circle cx="92" cy="132" r="12" fill="#FF9F1C" />
        </svg>
      </div>
    );
  }
  if (variant === 'gems') {
    return (
      <div className="absolute inset-0 bg-[#FF5A1F]" aria-hidden>
        <svg viewBox="0 0 120 160" className="h-full w-full" preserveAspectRatio="none">
          <path d="M0 96c30-34 62-24 74 8s40 34 46 20v36H0z" fill="#0B57FF" />
          <path d="M0 96c30-34 62-24 74 8s40 34 46 20" stroke="#0B3FC4" strokeWidth="3" fill="none" />
          <path d="M70 126l8-10 8 10-8 16z" fill="#FFD43B" />
          <circle cx="28" cy="46" r="16" fill="#FFB067" />
          <circle cx="70" cy="58" r="9" fill="#FFD9B5" />
        </svg>
      </div>
    );
  }
  if (variant === 'grid') {
    return (
      <div className="absolute inset-0 bg-gradient-to-br from-[#0B57FF] via-[#0A3BD1] to-[#081F66]" aria-hidden>
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.22) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.22) 1px, transparent 1px)',
            backgroundSize: '14px 14px',
          }}
        />
        <div className="absolute -right-6 top-6 h-20 w-20 rounded-full border-[6px] border-white/25" />
      </div>
    );
  }
  return (
    <div className="absolute inset-0 bg-[#D8E6F6]" aria-hidden>
      <svg viewBox="0 0 120 160" className="h-full w-full" preserveAspectRatio="none">
        <ellipse cx="36" cy="36" rx="30" ry="14" fill="#FFFFFF" />
        <ellipse cx="58" cy="42" rx="20" ry="12" fill="#FFFFFF" />
        <path d="M0 132c22-22 44-22 66 0s38 18 54 0v28H0z" fill="#0B57FF" opacity=".85" />
      </svg>
    </div>
  );
}

const TONES: Record<CoverVariant, string> = {
  keys: 'text-[#2B1B4D]',
  dots: 'text-white',
  sun: 'text-[#1B1A0F]',
  gems: 'text-white',
  grid: 'text-white',
  sky: 'text-[#0B2A55]',
};

export function BookCover({
  title,
  eyebrow,
  footer,
  variant = 'keys',
  compact,
  badge,
  badgeTone = 'paid',
  className,
}: {
  title: string;
  eyebrow?: string;
  footer?: string;
  variant?: CoverVariant;
  compact?: boolean;
  /** Marketplace price pill ("Free", "₹500", "Owned"). */
  badge?: string;
  badgeTone?: 'free' | 'paid' | 'owned';
  className?: string;
}) {
  const bottomAligned = variant === 'dots' || variant === 'gems' || variant === 'grid';
  return (
    <div className={cx('relative aspect-[3/4] overflow-hidden rounded-[10px] shadow-[0_14px_28px_-20px_rgba(11,11,20,0.9)]', className)}>
      <Art variant={variant} />
      {badge && (
        <span
          className={cx(
            'absolute right-[7%] top-[6%] z-10 rounded-full px-2 py-0.5 text-[7px] font-extrabold tracking-wide shadow-[0_2px_8px_rgba(11,11,20,.25)]',
            badgeTone === 'free' && 'bg-[#2ED3A2] text-[#03271C]',
            badgeTone === 'paid' && 'bg-sun text-[#3A2A08]',
            badgeTone === 'owned' && 'bg-white/90 text-ink',
          )}
        >
          {badge}
        </span>
      )}
      <div className={cx('relative flex h-full flex-col p-[10%]', bottomAligned ? 'justify-end' : 'justify-start')}>
        {eyebrow && (
          <p className={cx('line-clamp-2 text-[6.5px] font-extrabold uppercase leading-tight tracking-[0.14em]', TONES[variant], 'opacity-80')}>
            {eyebrow}
          </p>
        )}
        <p
          className={cx(
            'line-clamp-3 break-words font-display font-extrabold leading-[1.04] tracking-[-0.03em]',
            compact ? 'text-[10px]' : 'text-[13px]',
            TONES[variant],
            !bottomAligned && 'mt-1',
          )}
        >
          {title}
        </p>
        {footer && (
          <p className={cx('mt-1 line-clamp-2 text-[6px] font-semibold uppercase leading-tight tracking-wide', TONES[variant], 'opacity-75')}>
            {footer}
          </p>
        )}
      </div>
    </div>
  );
}
