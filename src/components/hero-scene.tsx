"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { useReducedMotion } from "motion/react";
import * as THREE from "three";

function Core() {
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);

  useFrame((state, delta) => {
    if (group.current) {
      group.current.rotation.y += delta * 0.16;
      group.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.22) * 0.12;
    }
    if (ring.current) ring.current.rotation.z -= delta * 0.12;
  });

  return (
    <group ref={group}>
      <mesh>
        <icosahedronGeometry args={[1.25, 3]} />
        <meshStandardMaterial color="#b8f36b" metalness={0.72} roughness={0.22} wireframe />
      </mesh>
      <mesh scale={0.72}>
        <icosahedronGeometry args={[1.25, 2]} />
        <meshPhysicalMaterial color="#b8f36b" metalness={0.25} roughness={0.12} transmission={0.72} thickness={1.2} transparent opacity={0.82} />
      </mesh>
      <mesh ref={ring} rotation={[1.1, 0.25, 0.2]}>
        <torusGeometry args={[1.8, 0.012, 12, 180]} />
        <meshBasicMaterial color="#b8f36b" transparent opacity={0.7} />
      </mesh>
      <mesh rotation={[0.4, 0.9, 0.7]}>
        <torusGeometry args={[2.08, 0.006, 8, 180]} />
        <meshBasicMaterial color="#f5f5f0" transparent opacity={0.28} />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(angle) * 2.35, Math.sin(angle) * 1.25, Math.sin(angle * 2) * 0.25]}>
            <sphereGeometry args={[0.035 + (i % 3) * 0.012, 16, 16]} />
            <meshBasicMaterial color={i % 2 ? "#f5f5f0" : "#b8f36b"} />
          </mesh>
        );
      })}
    </group>
  );
}

function Particles() {
  const points = useRef<THREE.Points>(null);
  const positions = new Float32Array(180 * 3);
  for (let i = 0; i < 180; i++) {
    positions[i * 3] = Math.sin(i * 127.1) * 5.5;
    positions[i * 3 + 1] = Math.cos(i * 71.7) * 3.8;
    positions[i * 3 + 2] = Math.sin(i * 19.3) * 3;
  }
  useFrame((_, delta) => {
    if (points.current) points.current.rotation.y += delta * 0.012;
  });
  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#b8f36b" size={0.018} transparent opacity={0.65} sizeAttenuation />
    </points>
  );
}

export default function HeroScene() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="hero-scene" aria-hidden="true">
      <Canvas camera={{ position: [0, 0, 7], fov: 42 }} dpr={[1, 1.5]} frameloop={reduceMotion ? "demand" : "always"} fallback={<div className="scene-fallback" aria-hidden="true" />} gl={{ alpha: true, antialias: true }}>
        <ambientLight intensity={0.8} />
        <pointLight position={[4, 3, 5]} intensity={32} color="#b8f36b" />
        <pointLight position={[-4, -2, 2]} intensity={12} color="#8aa4ff" />
        <Core />
        <Particles />
      </Canvas>
    </div>
  );
}