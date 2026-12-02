import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import type { Group } from 'three';

type Slab = { y: number; w: number; h: number; d: number; color: string; rot: number; pages: number };

const SLABS: Slab[] = [
  { y: -1.28, w: 3.3, h: 0.42, d: 2.1, color: '#F6F9FF', rot: 0.02, pages: 0.72 },
  { y: -0.9, w: 3.1, h: 0.4, d: 2.0, color: '#0B57FF', rot: -0.04, pages: 0.6 },
  { y: -0.54, w: 3.2, h: 0.38, d: 2.05, color: '#0041CC', rot: 0.03, pages: 0.68 },
  { y: -0.19, w: 2.9, h: 0.36, d: 1.85, color: '#8FA6FF', rot: -0.02, pages: 0.55 },
  { y: 0.15, w: 3.0, h: 0.36, d: 1.9, color: '#0B57FF', rot: 0.05, pages: 0.62 },
  { y: 0.48, w: 2.7, h: 0.32, d: 1.7, color: '#4F86FF', rot: -0.06, pages: 0.5 },
  { y: 0.78, w: 2.5, h: 0.3, d: 1.55, color: '#FF7A1A', rot: 0.02, pages: 0.58 },
  { y: 1.04, w: 2.2, h: 0.26, d: 1.35, color: '#1D6BFF', rot: -0.03, pages: 0.45 },
];

function Book({ slab }: { slab: Slab }) {
  return (
    <group position={[Math.sin(slab.y * 1.7) * 0.06, slab.y, 0]} rotation={[0, slab.rot, 0]}>
      <RoundedBox args={[slab.w, slab.h, slab.d]} radius={0.055} smoothness={4} castShadow>
        <meshStandardMaterial color={slab.color} roughness={0.52} metalness={0.04} />
      </RoundedBox>
      <mesh position={[-slab.w * 0.16, 0, slab.d / 2 + 0.012]}>
        <boxGeometry args={[slab.w * slab.pages, slab.h * 0.62, 0.02]} />
        <meshStandardMaterial color="#FFFCF4" roughness={0.85} />
      </mesh>
      <mesh position={[slab.w / 2 + 0.005, 0, 0]}>
        <boxGeometry args={[0.02, slab.h * 0.9, slab.d * 0.94]} />
        <meshStandardMaterial color="#FFFCF4" roughness={0.9} />
      </mesh>
    </group>
  );
}

function Cap() {
  return (
    <group position={[0, 1.3, 0]} rotation={[0, 0.1, -0.04]}>
      <RoundedBox args={[1.5, 0.07, 1.3]} radius={0.03} smoothness={3}>
        <meshStandardMaterial color="#0041CC" roughness={0.4} />
      </RoundedBox>
      <RoundedBox args={[0.72, 0.2, 0.66]} radius={0.05} smoothness={3} position={[-0.05, 0.14, 0]}>
        <meshStandardMaterial color="#0B57FF" roughness={0.38} />
      </RoundedBox>
      <mesh position={[0.52, 0.02, 0.32]} rotation={[0, 0, -0.1]}>
        <cylinderGeometry args={[0.018, 0.018, 0.3, 8]} />
        <meshStandardMaterial color="#FF7A1A" roughness={0.5} />
      </mesh>
      <mesh position={[0.55, -0.13, 0.32]}>
        <sphereGeometry args={[0.055, 12, 12]} />
        <meshStandardMaterial color="#FF7A1A" roughness={0.5} />
      </mesh>
    </group>
  );
}

function LeaningBook() {
  return (
    <group position={[2.05, -0.55, 0.35]} rotation={[-0.05, 0.45, -0.28]}>
      <RoundedBox args={[0.46, 2.15, 0.16]} radius={0.05} smoothness={4}>
        <meshStandardMaterial color="#FF7A1A" roughness={0.5} />
      </RoundedBox>
      <mesh position={[0, 0.02, 0.085]} rotation={[0, 0, 0.02]}>
        <boxGeometry args={[0.32, 1.8, 0.02]} />
        <meshStandardMaterial color="#FFF9EE" roughness={0.85} />
      </mesh>
    </group>
  );
}

function Spark({ position, scale }: { position: [number, number, number]; scale: number }) {
  return (
    <mesh position={position} scale={scale} rotation={[0.4, 0.6, 0.2]}>
      <octahedronGeometry args={[0.14, 0]} />
      <meshStandardMaterial color="#A9C6FF" emissive="#3E7BFF" emissiveIntensity={0.35} roughness={0.35} />
    </mesh>
  );
}

function Stack() {
  const group = useRef<Group>(null);
  const still = useRef(typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useFrame(state => {
    if (!group.current) return;
    if (still.current) {
      group.current.rotation.y = -0.22;
      group.current.rotation.x = -0.05;
      return;
    }
    const t = state.clock.elapsedTime;
    group.current.rotation.y = Math.sin(t * 0.32) * 0.3;
    group.current.rotation.x = -0.04 + Math.sin(t * 0.24) * 0.025;
    group.current.position.y = Math.sin(t * 0.6) * 0.05;
  });

  return (
    <group ref={group} position={[0, -0.1, 0]}>
      {SLABS.map((slab, index) => <Book key={index} slab={slab} />)}
      <Cap />
      <LeaningBook />
      <Spark position={[-1.9, 1.15, 0.2]} scale={1} />
      <Spark position={[1.75, 1.5, -0.3]} scale={0.75} />
      <Spark position={[2.1, 0.55, 0.2]} scale={0.55} />
      <Spark position={[-2.15, -0.15, -0.1]} scale={0.65} />
    </group>
  );
}

export default function BookStackScene({ className }: { className?: string }) {
  return (
    <div className={className}>
      <Canvas
        dpr={[1, 1.7]}
        camera={{ position: [0, 0.45, 8.9], fov: 32 }}
        gl={{ antialias: true, alpha: true }}
        style={{ background: 'transparent' }}
      >
        <ambientLight intensity={1.15} />
        <directionalLight position={[4, 7, 6]} intensity={1.9} color="#FFFFFF" />
        <directionalLight position={[-5, 2, -4]} intensity={0.85} color="#7AA2FF" />
        <Stack />
      </Canvas>
    </div>
  );
}
