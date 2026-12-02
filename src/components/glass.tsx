import type { CSSProperties, ReactNode } from 'react';
import LiquidGlass from 'liquid-glass-react';
import { cx } from '../ui';

/**
 * Real refraction only renders in Chromium today; Safari and Firefox get a
 * backdrop-blur fallback so the layout and contrast stay intact.
 */
const supportsRefraction = (() => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return false;
  const chromium = /Chrome\/|Chromium\/|Edg\//.test(ua);
  const safari = /Safari\//.test(ua) && !chromium;
  return chromium && !safari;
})();

type GlassProps = {
  children: ReactNode;
  className?: string;
  radius?: number;
  padding?: string;
  mode?: 'standard' | 'polar' | 'prominent' | 'shader';
  blur?: number;
  displacement?: number;
  elasticity?: number;
  style?: CSSProperties;
};

/**
 * liquid-glass-react positions its layers from the centre of a stage, so the
 * wrapper owns the box and the glass is absolutely centred inside it.
 */
export function Glass({
  children,
  className,
  radius = 999,
  padding = '8px 12px',
  mode = 'standard',
  blur = 0.06,
  displacement = 64,
  elasticity = 0.22,
  style,
}: GlassProps) {
  if (!supportsRefraction) {
    return (
      <div className={cx('glass-fallback', className)} style={{ borderRadius: radius, padding, ...style }}>
        {children}
      </div>
    );
  }
  return (
    <div className={cx('liquid-stage', className)} style={style}>
      <LiquidGlass
        cornerRadius={radius}
        padding={padding}
        mode={mode}
        blurAmount={blur}
        saturation={140}
        displacementScale={displacement}
        aberrationIntensity={1.8}
        elasticity={elasticity}
        style={{ width: '100%', height: '100%' }}
      >
        {children}
      </LiquidGlass>
    </div>
  );
}
