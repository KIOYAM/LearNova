import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { cx } from '../ui';

const AuroraCanvas = lazy(() => import('./three/Aurora'));
const BookStackScene = lazy(() => import('./three/BookStack'));
const LiquidTileScene = lazy(() => import('./three/LiquidTile'));
const GrainScene = lazy(() => import('./three/Grain'));

/* --------------------------- capability gates --------------------------- */

let webglSupport: boolean | null = null;

function webglAvailable(): boolean {
  if (webglSupport !== null) return webglSupport;
  try {
    const canvas = document.createElement('canvas');
    webglSupport = Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

/** Scenes render wherever a WebGL context exists; reduced-motion users get them frozen. */
function useEffectsEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setEnabled(webglAvailable());
  }, []);
  return enabled;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* ------------------------------ error guard ----------------------------- */

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    if (import.meta.env.DEV) console.warn('Visual effect disabled:', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/* --------------------------------- brand -------------------------------- */

export function MarkGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden fill="currentColor">
      <rect x="8.5" y="7.5" width="3.4" height="17" rx="1.5" />
      <rect x="14" y="7.5" width="9.5" height="3.6" rx="1.6" />
      <rect x="14" y="14.2" width="9.5" height="3.6" rx="1.6" />
      <rect x="14" y="20.9" width="9.5" height="3.6" rx="1.6" />
    </svg>
  );
}

/** The Headway-style white app tile with the brand glyph. */
export function BrandTile({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cx('inline-flex items-center justify-center rounded-[26%] bg-white shadow-[0_10px_24px_-14px_rgba(11,11,20,0.7)]', className)}
      style={{ width: size, height: size }}
    >
      <MarkGlyph className="text-brand" />
    </span>
  );
}

/** Liquid-metal logo tile — @paper-design/shaders-react (the liquid-logo effect). */
export function LiquidMark({ className, size = 96 }: { className?: string; size?: number }) {
  const enabled = useEffectsEnabled();
  const fallback = (
    <span
      className={cx('relative inline-flex items-center justify-center overflow-hidden rounded-[26%] bg-gradient-to-br from-brand via-brand-light to-grape', className)}
      style={{ width: size, height: size }}
    >
      <span className="absolute inset-0 bg-[radial-gradient(120%_80%_at_20%_0%,rgba(255,255,255,.65),transparent_60%)]" />
      <MarkGlyph className="relative text-white" />
    </span>
  );
  if (!enabled) return fallback;
  return (
    <SceneBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <span className={cx('relative inline-flex overflow-hidden rounded-[26%]', className)} style={{ width: size, height: size }}>
          <LiquidTileScene />
          <span className="absolute inset-0 flex items-center justify-center">
            <MarkGlyph className="relative text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]" />
          </span>
        </span>
      </Suspense>
    </SceneBoundary>
  );
}

/* ------------------------------- backdrops ------------------------------ */

/** Animated shader gradient plane (shadergradient) used on onboarding and sign-in. */
export function Aurora({ className }: { className?: string }) {
  const enabled = useEffectsEnabled();
  const fallback = (
    <div className={cx('absolute inset-0 bg-[radial-gradient(120%_100%_at_20%_0%,#4F86FF_0%,#0B57FF_38%,#3D1E9E_100%)]', className)} />
  );
  if (!enabled) return fallback;
  return (
    <div className={cx('absolute inset-0 overflow-hidden', className)} aria-hidden>
      <SceneBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <AuroraCanvas />
        </Suspense>
      </SceneBoundary>
    </div>
  );
}

/** Grainy mesh gradient layer for hero cards (@paper-design/shaders-react GrainGradient). */
export function GrainWash({ className }: { className?: string }) {
  const enabled = useEffectsEnabled();
  const fallback = (
    <div className={cx('absolute inset-0 bg-[radial-gradient(130%_120%_at_15%_0%,#3B79FF_0%,#0B57FF_45%,#0A3BD1_100%)]', className)} />
  );
  if (!enabled) return fallback;
  return (
    <div className={cx('absolute inset-0 overflow-hidden', className)} aria-hidden>
      <SceneBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <GrainScene />
        </Suspense>
      </SceneBoundary>
    </div>
  );
}

/* -------------------------------- artwork ------------------------------- */

/** Flat vector version of the "They read. A lot." book stack (reference onboarding art). */
export function BookStackFlat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 320" className={className} role="img" aria-label="A tall stack of books with a graduation cap">
      <ellipse cx="150" cy="290" rx="120" ry="16" fill="#B9CBE4" opacity="0.55" />
      <g>
        <rect x="62" y="266" width="164" height="22" rx="11" fill="#F4F7FC" stroke="#0B57FF" strokeWidth="5" />
        <rect x="70" y="240" width="160" height="24" rx="12" fill="#0B3FC4" />
        <rect x="86" y="246" width="92" height="12" rx="6" fill="#F7FAFF" />
        <rect x="56" y="214" width="168" height="26" rx="13" fill="#7C8BF7" />
        <rect x="60" y="188" width="150" height="26" rx="13" fill="#0B57FF" />
        <rect x="74" y="194" width="88" height="13" rx="6.5" fill="#F7FAFF" />
        <rect x="52" y="162" width="164" height="26" rx="13" fill="#4F86FF" />
        <rect x="56" y="136" width="146" height="26" rx="13" fill="#0041CC" />
        <rect x="70" y="142" width="80" height="13" rx="6.5" fill="#F7FAFF" />
        <rect x="60" y="110" width="140" height="26" rx="13" fill="#FF7A1A" />
        <rect x="74" y="116" width="92" height="13" rx="6.5" fill="#F7FAFF" />
        <rect x="78" y="86" width="112" height="24" rx="12" fill="#1D6BFF" />
      </g>
      <g transform="rotate(-12 236 214)">
        <rect x="222" y="176" width="30" height="96" rx="10" fill="#FF7A1A" />
        <rect x="229" y="186" width="16" height="76" rx="8" fill="#FFF9F0" />
      </g>
      <g transform="translate(150 46)">
        <rect x="-40" y="8" width="80" height="10" rx="4" fill="#0041CC" />
        <rect x="-20" y="-6" width="40" height="18" rx="4" fill="#0B57FF" />
        <rect x="20" y="2" width="34" height="4" rx="2" fill="#FF7A1A" />
        <circle cx="54" cy="10" r="5" fill="#FF7A1A" />
      </g>
      <g fill="#9CC0FF">
        <path d="M40 74l6 14 14 6-14 6-6 14-6-14-14-6 14-6z" />
        <path d="M252 70l5 11 11 5-11 5-5 11-5-11-11-5 11-5z" opacity=".8" />
        <path d="M232 132l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" opacity=".7" />
      </g>
    </svg>
  );
}

/** R3F scene of the same stack, gently floating (react-three-fiber). */
export function BookStack3D({ className }: { className?: string }) {
  const enabled = useEffectsEnabled();
  if (!enabled) return <BookStackFlat className={className} />;
  return (
    <SceneBoundary fallback={<BookStackFlat className={className} />}>
      <Suspense fallback={<BookStackFlat className={className} />}>
        <BookStackScene className={className} />
      </Suspense>
    </SceneBoundary>
  );
}
