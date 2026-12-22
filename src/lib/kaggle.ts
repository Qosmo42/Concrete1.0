/**
 * Kaggle Free Dual-T4 GPU helper for Hunyuan3D 2.1 (MIT-licensed notebooks
 * copied into `kaggle-hunyuan3d/` from Gaurav-Kumar98/hunyuan3d-2.1-kaggle).
 *
 * Static web hosts (GitHub Pages / Vercel) have no GPU, so Kaggle runs the
 * shape + PBR texture workers across two 16 GB T4 GPUs and produces
 * `textured_mesh.glb` / `hy3d_results.zip` that opens directly in Model Studio.
 */

export const KAGGLE_HY3D_URLS = {
  repo: 'https://github.com/Gaurav-Kumar98/hunyuan3d-2.1-kaggle',
  mainNotebook:
    'https://kaggle.com/kernels/welcome?src=https://github.com/Gaurav-Kumar98/hunyuan3d-2.1-kaggle/blob/main/hunyuan3d_2_1_kaggle_dual_t4.ipynb',
  weightsNotebook:
    'https://kaggle.com/kernels/welcome?src=https://github.com/Gaurav-Kumar98/hunyuan3d-2.1-kaggle/blob/main/hunyuan3d_2_1_weights_builder.ipynb',
} as const

export type OctreeRes = 256 | 384 | 512
export type TextureRes = 512 | 768

export interface KaggleHunyuanSettings {
  steps: number
  guidance_scale: number
  octree_resolution: OctreeRes
  num_chunks: number
  seed: number
  max_faces: number
  force_rembg: boolean
  texture_views: number
  texture_resolution: TextureRes
  skip_existing: boolean
}

export const DEFAULT_KAGGLE_SETTINGS: KaggleHunyuanSettings = {
  steps: 30,
  guidance_scale: 5.0,
  octree_resolution: 256,
  num_chunks: 8000,
  seed: 1234,
  max_faces: 40000,
  force_rembg: false,
  texture_views: 6,
  texture_resolution: 512,
  skip_existing: true,
}

export const KAGGLE_OCTREE_OPTIONS: OctreeRes[] = [256, 384, 512]
export const KAGGLE_FACE_OPTIONS = [40000, 80000, 120000, 200000] as const
export const KAGGLE_VIEW_OPTIONS = [6, 8, 9] as const
export const KAGGLE_TEX_RES_OPTIONS: TextureRes[] = [512, 768]

/** Clamps settings to safe ranges for Kaggle's dual 16 GB T4 GPUs. */
export function clampKaggleSettings(input: Partial<KaggleHunyuanSettings>): KaggleHunyuanSettings {
  const s = { ...DEFAULT_KAGGLE_SETTINGS, ...input }
  const octree: OctreeRes = s.octree_resolution === 512 ? 512 : s.octree_resolution === 384 ? 384 : 256
  const texRes: TextureRes = s.texture_resolution === 768 ? 768 : 512
  return {
    steps: Math.round(Math.max(10, Math.min(60, Number.isFinite(s.steps) ? s.steps : 30))),
    guidance_scale: Math.max(1, Math.min(12, Number.isFinite(s.guidance_scale) ? s.guidance_scale : 5.0)),
    octree_resolution: octree,
    num_chunks: Math.round(Math.max(2000, Math.min(32000, Number.isFinite(s.num_chunks) ? s.num_chunks : 8000))),
    seed: Math.max(0, Math.trunc(Number.isFinite(s.seed) ? s.seed : 1234)),
    max_faces: Math.round(Math.max(10000, Math.min(200000, Number.isFinite(s.max_faces) ? s.max_faces : 40000))),
    force_rembg: Boolean(s.force_rembg),
    texture_views: Math.round(Math.max(4, Math.min(9, Number.isFinite(s.texture_views) ? s.texture_views : 6))),
    texture_resolution: texRes,
    skip_existing: Boolean(s.skip_existing),
  }
}

/** Formats a Python SETTINGS dict ready to paste into cell 5 of the Kaggle notebook. */
export function buildKaggleSettingsSnippet(input: Partial<KaggleHunyuanSettings>): string {
  const s = clampKaggleSettings(input)
  const pyBool = (v: boolean) => (v ? 'True' : 'False')
  return [
    'SETTINGS = dict(',
    `    steps=${s.steps},`,
    `    guidance_scale=${s.guidance_scale.toFixed(1)},`,
    `    octree_resolution=${s.octree_resolution},`,
    `    num_chunks=${s.num_chunks},`,
    `    seed=${s.seed},`,
    `    max_faces=${s.max_faces},`,
    `    force_rembg=${pyBool(s.force_rembg)},`,
    `    texture_views=${s.texture_views},`,
    `    texture_resolution=${s.texture_resolution},`,
    `    skip_existing=${pyBool(s.skip_existing)},`,
    ')',
  ].join('\n')
}

/** Copyable Kaggle cell that starts kaggle_api_server.py with a free Cloudflare HTTPS tunnel. */
export const KAGGLE_API_SERVER_CELL = [
  '# Run AFTER notebook cells 1–4 finish setting up /tmp/hy3d/',
  '!pip install -q fastapi uvicorn python-multipart',
  '!wget -q https://raw.githubusercontent.com/rajahaider50/model-studio/main/kaggle-hunyuan3d/kaggle_api_server.py -O /tmp/kaggle_api_server.py',
  '!wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /tmp/cloudflared && chmod +x /tmp/cloudflared',
  'import os, subprocess, time',
  'os.environ["HY3DGEN_MODELS"] = WEIGHTS',
  'subprocess.Popen(["uvicorn", "kaggle_api_server:app", "--host", "127.0.0.1", "--port", "7860"], cwd="/tmp")',
  'time.sleep(2)',
  '! /tmp/cloudflared tunnel --url http://127.0.0.1:7860',
].join('\n')
