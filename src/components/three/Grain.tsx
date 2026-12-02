import { GrainGradient } from '@paper-design/shaders-react';

/** Grainy animated gradient fill for the hero card (@paper-design/shaders-react). */
export default function Grain() {
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <GrainGradient
      colors={['#2F6BFF', '#0B57FF', '#0A3BD1', '#6E4BFF']}
      colorBack="#0B57FF"
      shape="wave"
      softness={0.82}
      intensity={0.42}
      noise={0.34}
      speed={still ? 0 : 0.16}
      maxPixelCount={420000}
      style={{ width: '100%', height: '100%', display: 'block' }}
    />
  );
}
