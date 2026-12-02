import { ShaderGradient, ShaderGradientCanvas } from 'shadergradient';

/**
 * Animated 3D gradient plane (ruucm/shadergradient) — used as the onboarding and
 * sign-in backdrop. Kept behind a lazy chunk + error boundary so the first paint
 * never waits on WebGL.
 */
export default function Aurora() {
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <ShaderGradientCanvas style={{ position: 'absolute', inset: 0 }} pixelDensity={1} fov={42}>
      <ShaderGradient
        control="props"
        type="plane"
        animate={still ? 'off' : 'on'}
        uSpeed={still ? 0 : 0.1}
        uStrength={1.7}
        uDensity={1.15}
        uFrequency={2.4}
        uAmplitude={1.5}
        color1="#06144F"
        color2="#0B57FF"
        color3="#5B2BE0"
        grain="on"
        grainBlending={0.28}
        brightness={1.05}
        envPreset="city"
        lightType="env"
        cDistance={2.9}
        cPolarAngle={72}
        cAzimuthAngle={182}
        reflection={0.08}
        positionX={0}
        positionY={0}
        positionZ={0}
        rotationX={0}
        rotationY={0}
        rotationZ={0}
        enableTransition={false}
      />
    </ShaderGradientCanvas>
  );
}
