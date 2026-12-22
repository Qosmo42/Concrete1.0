import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Box, Circle, Cylinder, Square, Upload, Loader2 } from 'lucide-react';

type ShapeType = 'cube' | 'sphere' | 'cylinder' | 'plane';

// Create a crisp, cover-fitted square CanvasTexture so images NEVER stretch badly
function createCoverFitTexture(img: HTMLImageElement, targetSize = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#11151d';
    ctx.fillRect(0, 0, targetSize, targetSize);
    const iw = img.naturalWidth || img.width || targetSize;
    const ih = img.naturalHeight || img.height || targetSize;
    const scale = Math.max(targetSize / iw, targetSize / ih);
    const sw = iw * scale;
    const sh = ih * scale;
    const dx = (targetSize - sw) / 2;
    const dy = (targetSize - sh) / 2;
    ctx.drawImage(img, dx, dy, sw, sh);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Create an aspect-preserving CanvasTexture for the Plane shape
function createAspectTexture(img: HTMLImageElement): { texture: THREE.CanvasTexture; aspect: number } {
  const iw = img.naturalWidth || img.width || 4;
  const ih = img.naturalHeight || img.height || 3;
  const aspect = Math.max(0.5, Math.min(2.2, iw / ih));
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round(1024 / aspect);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { texture: tex, aspect };
}

function makeDefaultCanvasTexture(title = 'DRFT AI'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#1e2430');
    grad.addColorStop(0.5, '#2b2016');
    grad.addColorStop(1, '#11151d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 64; i < 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 14), 256, 238);
    ctx.fillStyle = '#d4d4d8';
    ctx.font = '20px sans-serif';
    ctx.fillText('3D PREVIEW', 256, 290);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const ThreeDView: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const shapeRef = useRef<ShapeType>('cube');

  const [label, setLabel] = useState('DRFT AI');
  const [shape, setShape] = useState<ShapeType>('cube');
  const [loading, setLoading] = useState(false);
  const [statusNote, setStatusNote] = useState('Upload an image to preview it on a 3D shape. Drag to rotate, scroll or pinch to zoom.');

  const sceneCtxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    material: THREE.MeshStandardMaterial;
    applyGeometryAndTexture: (nextShape: ShapeType, img: HTMLImageElement | null, fallbackLabel?: string) => void;
    disposeTexture: () => void;
  } | null>(null);

  useEffect(() => {
    shapeRef.current = shape;
  }, [shape]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 380;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0f14);
    scene.fog = new THREE.Fog(0x0c0f14, 10, 24);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(2.8, 1.9, 3.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1c1917, 0.78);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
    key.position.set(4, 6, 4);
    key.castShadow = !isSoftwareGl;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.85);
    rim.position.set(-4, 3, -3);
    scene.add(rim);

    // Subtle grounded studio base
    const floorGeo = new THREE.CircleGeometry(4.5, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x141820,
      roughness: 0.9,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.25;
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(1.5, 1.53, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      opacity: 0.28,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.23;
    scene.add(ring);

    const initialTex = makeDefaultCanvasTexture('DRFT AI');
    initialTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const material = new THREE.MeshStandardMaterial({
      map: initialTex,
      roughness: 0.45,
      metalness: 0.1,
      side: THREE.DoubleSide, // Ensures Plane stays visible from both sides
    });

    const mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> = new THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >(new THREE.BoxGeometry(1.75, 1.75, 1.75), material);
    mesh.position.y = 0;
    mesh.castShadow = !isSoftwareGl;
    scene.add(mesh);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    // Prevent camera from entering the object or zooming too far away
    controls.minDistance = 2.5;
    controls.maxDistance = 8.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.autoRotate = !isSoftwareGl;
    controls.autoRotateSpeed = 1.25;

    let isDragging = false;
    controls.addEventListener('start', () => {
      isDragging = true;
      controls.autoRotate = false;
    });
    controls.addEventListener('end', () => {
      isDragging = false;
      controls.autoRotate = !isSoftwareGl;
    });

    const disposeTexture = () => {
      if (material.map) {
        material.map.dispose();
        material.map = null;
      }
    };

    const applyGeometryAndTexture = (
      nextShape: ShapeType,
      img: HTMLImageElement | null,
      fallbackLabel?: string
    ) => {
      mesh.geometry.dispose();
      disposeTexture();

      let tex: THREE.CanvasTexture;
      if (nextShape === 'plane') {
        if (img) {
          const { texture, aspect } = createAspectTexture(img);
          tex = texture;
          const h = 1.9;
          mesh.geometry = new THREE.PlaneGeometry(h * aspect, h);
        } else {
          tex = makeDefaultCanvasTexture(fallbackLabel || 'DRFT AI');
          mesh.geometry = new THREE.PlaneGeometry(2.4, 1.8);
        }
      } else {
        tex = img ? createCoverFitTexture(img, 1024) : makeDefaultCanvasTexture(fallbackLabel || 'DRFT AI');
        if (nextShape === 'cube') mesh.geometry = new THREE.BoxGeometry(1.75, 1.75, 1.75);
        else if (nextShape === 'sphere') mesh.geometry = new THREE.SphereGeometry(1.08, 48, 36);
        else mesh.geometry = new THREE.CylinderGeometry(0.88, 0.88, 1.85, 48);
      }

      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      material.map = tex;
      material.side = THREE.DoubleSide;
      material.needsUpdate = true;
    };

    // Properly paced animation loop (smooth auto-rotate on GPU, safe pacing on software WebGL)
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      if (!isDragging && isSoftwareGl) {
        mesh.rotation.y += 0.015;
      }
      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = window.requestAnimationFrame(tick);
    };

    if (!isSoftwareGl) renderer.compile(scene, camera);
    tick();

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 300;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    sceneCtxRef.current = {
      renderer,
      controls,
      mesh,
      material,
      applyGeometryAndTexture,
      disposeTexture,
    };

    return () => {
      disposed = true;
      ro.disconnect();
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      controls.dispose();
      mesh.geometry.dispose();
      disposeTexture();
      material.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
    };
  }, []);

  // Re-apply geometry & cover-fit texture whenever shape changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.applyGeometryAndTexture(shape, loadedImgRef.current, label);
  }, [shape, label]);

  const handleUploadTexture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoading(true);
    const reader = new FileReader();
    reader.onerror = () => {
      setStatusNote('Could not read the selected image file.');
      setLoading(false);
    };
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        loadedImgRef.current = img;
        setLabel(file.name);
        sceneCtxRef.current?.applyGeometryAndTexture(shapeRef.current, img, file.name);
        setStatusNote(`Showing: ${file.name} · Drag to rotate, scroll or pinch to zoom.`);
        setLoading(false);
      };
      img.onerror = () => {
        setStatusNote('Could not decode this image file in the browser.');
        setLoading(false);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const shapes: Array<{ id: ShapeType; label: string; icon: React.ReactNode }> = [
    { id: 'cube', label: 'Cube', icon: <Box className="w-4 h-4 shrink-0" /> },
    { id: 'sphere', label: 'Sphere', icon: <Circle className="w-4 h-4 shrink-0" /> },
    { id: 'cylinder', label: 'Cylinder', icon: <Cylinder className="w-4 h-4 shrink-0" /> },
    { id: 'plane', label: 'Plane', icon: <Square className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="h-full overflow-y-auto px-4 pt-5 pb-24 md:pb-8">
      <div className="max-w-4xl mx-auto space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">3D Preview</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Upload your own image to wrap it onto a local 3D shape you can drag to rotate.
          </p>
        </div>

        {/* Canvas on top — zero panels covering it! */}
        <div className="w-full h-[50vh] min-h-[290px] max-h-[500px] rounded-2xl overflow-hidden border border-white/10 bg-[#0C0F14]">
          <div ref={mountRef} className="w-full h-full touch-none" />
        </div>

        {/* Controls cleanly BELOW the canvas */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#12161C]/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-400">{statusNote}</p>
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleUploadTexture}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={loading}
                className="min-h-[44px] px-4 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shrink-0"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>Upload Texture</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs text-zinc-400 block">Shape</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {shapes.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setShape(s.id)}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer ${
                    shape === s.id
                      ? 'bg-amber-500 text-zinc-950 border-amber-500'
                      : 'bg-black/30 border-white/10 text-zinc-200 hover:bg-white/[0.08]'
                  }`}
                >
                  {s.icon}
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
