import { LiquidMetal } from '@paper-design/shaders-react';

/**
 * Liquid-metal chrome material (paper-design liquid-logo effect) rendered into the
 * brand tile. Uses the package's metaball mask so no image upload is required.
 */
export default function LiquidTile() {
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <LiquidMetal
      shape="metaballs"
      colorBack="#0B57FF"
      colorTint="#BFD6FF"
      repetition={3.4}
      softness={0.72}
      shiftRed={0.14}
      shiftBlue={-0.14}
      distortion={0.46}
      contour={0.78}
      angle={28}
      speed={still ? 0 : 0.28}
      maxPixelCount={140000}
      style={{ width: '100%', height: '100%', display: 'block' }}
    />
  );
}
