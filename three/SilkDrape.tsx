"use client";

/**
 * Procedural silk-drape hero (Three.js, raw WebGL — no R3F).
 * A subdivided cloth plane with a flowing vertex wave and a silk-like
 * fragment gradient in brand maroon → indigo with gold zari glints.
 * The `three/` folder is structured so a `.glb` can replace this later:
 * load it with GLTFLoader and drop the plane.
 */
import { useEffect, useRef } from "react";
import type * as ThreeTypes from "three";

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uMouse;
  varying vec2 vUv;
  varying float vWave;

  void main() {
    vUv = uv;
    vec3 p = position;
    float t = uTime * 0.55;
    float w1 = sin(p.x * 1.6 + t) * 0.22;
    float w2 = sin(p.y * 2.2 - t * 0.8) * 0.16;
    float w3 = sin((p.x + p.y) * 3.1 + t * 1.3) * 0.07;
    float mouseWave = sin(distance(p.xy, uMouse) * 4.0 - uTime * 2.0) * 0.05;
    p.z += w1 + w2 + w3 + mouseWave;
    vWave = w1 + w2 + w3;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vWave;

  void main() {
    vec3 maroon = vec3(0.482, 0.118, 0.169);
    vec3 deep   = vec3(0.325, 0.055, 0.095);
    vec3 indigo = vec3(0.118, 0.165, 0.290);
    vec3 ivory  = vec3(0.965, 0.925, 0.855);
    vec3 gold   = vec3(0.725, 0.541, 0.231);

    float diag = smoothstep(0.0, 1.15, vUv.x * 0.75 + vUv.y * 0.45);
    vec3 col = mix(deep, maroon, diag);
    col = mix(col, indigo, smoothstep(0.75, 1.3, vUv.x + vUv.y * 0.35) * 0.55);

    float sheen = smoothstep(-0.25, 0.45, vWave);
    col += sheen * 0.20;
    col = mix(col, ivory, smoothstep(0.62, 1.0, sheen) * 0.28);

    // woven zari threads: fine diagonal gold glints drifting with time
    float thread = sin((vUv.x * 220.0 + vUv.y * 220.0) + uTime * 0.6);
    float glint = smoothstep(0.985, 1.0, thread) * (0.35 + sheen * 0.65);
    col += gold * glint * 0.85;

    // soft vignette toward the edges
    float vig = smoothstep(1.25, 0.35, distance(vUv, vec2(0.72, 0.5)));
    col *= 0.82 + vig * 0.18;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export default function SilkDrape() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let disposed = false;
    let raf = 0;
    let cleanup: (() => void) | undefined;

    (async () => {
      const THREE = await import("three");
      if (disposed || !mount.isConnected) return;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
      camera.position.set(0, 0, 7.2);

      let renderer: ThreeTypes.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
      } catch {
        return; // static fallback remains visible behind
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      mount.appendChild(renderer.domElement);

      const uniforms = {
        uTime: { value: 0 },
        uMouse: { value: new THREE.Vector2(0, 0) },
      };
      const geo = new THREE.PlaneGeometry(11.5, 7.2, 110, 70);
      const mat = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(-0.06, -0.32, 0.04);
      mesh.position.x = 1.35;
      scene.add(mesh);

      const resize = () => {
        const w = mount.clientWidth || 1;
        const h = mount.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        const wide = w / h > 1.05;
        mesh.position.x = wide ? 1.5 : 0.4;
        mesh.scale.setScalar(wide ? 1 : 0.82);
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(mount);

      const targetMouse = new THREE.Vector2(0, 0);
      const onPointer = (e: PointerEvent) => {
        const r = mount.getBoundingClientRect();
        targetMouse.set(
          ((e.clientX - r.left) / r.width - 0.5) * 2,
          -((e.clientY - r.top) / r.height - 0.5) * 2
        );
      };
      window.addEventListener("pointermove", onPointer, { passive: true });

      let visible = true;
      const io = new IntersectionObserver(
        (entries) => {
          visible = entries[0]?.isIntersecting ?? true;
        },
        { threshold: 0.02 }
      );
      io.observe(mount);

      const clock = new THREE.Clock();
      const render = () => {
        raf = requestAnimationFrame(render);
        if (!visible) return;
        const t = clock.getElapsedTime();
        uniforms.uTime.value = t;
        const m = uniforms.uMouse.value as ThreeTypes.Vector2;
        m.lerp(targetMouse, 0.045);
        mesh.rotation.y = -0.32 + m.x * 0.07;
        mesh.rotation.x = -0.06 - m.y * 0.05;
        renderer.render(scene, camera);
      };
      render();

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        window.removeEventListener("pointermove", onPointer);
        geo.dispose();
        mat.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, []);

  return <div ref={mountRef} className="hero-canvas-wrap" aria-hidden="true" />;
}
