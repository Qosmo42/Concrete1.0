"""Optional FastAPI server to run inside your Kaggle Hunyuan3D 2.1 Dual-T4 notebook.

Lets Model Studio send a reference image directly from its 3D Gen tab and display
the finished PBR-textured `.glb` straight on the viewer stage without leaving the app.

Usage inside Kaggle (after cells 1–4 created /tmp/hy3d/{shape,paint}_worker.py):
    !pip install -q fastapi uvicorn python-multipart
    !wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /tmp/cloudflared && chmod +x /tmp/cloudflared
    # Start server & tunnel — paste the printed https://*.trycloudflare.com URL into Model Studio -> 3D Gen!
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

WORK = Path("/tmp/hy3d")
REPO = "/tmp/Hunyuan3D-2.1"
WEIGHTS = os.getenv("HY3DGEN_MODELS", "/tmp/hy3d_weights")
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
ALLOWED_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
ALLOWED_ORIGINS = [
    x.strip() for x in os.getenv("ALLOWED_ORIGINS", "*").split(",") if x.strip()
]

app = FastAPI(title="Model Studio Kaggle Hunyuan3D 2.1 API", version="0.8.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS or ["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


def _gpu_count() -> int:
    try:
        out = subprocess.run(["nvidia-smi", "-L"], capture_output=True, text=True, timeout=5)
        return len([ln for ln in out.stdout.strip().splitlines() if ln.strip()])
    except Exception:
        return 0


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "kaggle-hunyuan3d-2.1",
        "gpus": _gpu_count(),
        "workers_ready": (WORK / "shape_worker.py").exists() and (WORK / "paint_worker.py").exists(),
    }


@app.post("/generate")
async def generate(
    file: UploadFile = File(...),
    steps: int = Form(30),
    guidance_scale: float = Form(5.0),
    octree_resolution: int = Form(256),
    num_chunks: int = Form(8000),
    seed: int = Form(1234),
    max_faces: int = Form(40000),
    force_rembg: bool = Form(False),
    texture_views: int = Form(6),
    texture_resolution: int = Form(512),
):
    shape_py = WORK / "shape_worker.py"
    paint_py = WORK / "paint_worker.py"
    if not shape_py.exists() or not paint_py.exists():
        raise HTTPException(
            status_code=503,
            detail="Run cells 1–4 of the Kaggle Hunyuan3D 2.1 notebook first to create worker scripts.",
        )

    ext = Path(file.filename or "input.png").suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise HTTPException(status_code=400, detail="Only PNG, JPG, JPEG, or WebP images are allowed.")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded image exceeds 25 MB limit.")

    job_id = f"api_{uuid.uuid4().hex[:10]}"
    octree = octree_resolution if octree_resolution in (256, 384, 512) else 256
    tex_res = texture_resolution if texture_resolution in (512, 768) else 512

    with tempfile.TemporaryDirectory(prefix="hy3d_api_") as tmp:
        tmp_path = Path(tmp)
        in_path = tmp_path / f"input{ext}"
        in_path.write_bytes(data)
        out_dir = tmp_path / "out"
        queue_dir = tmp_path / "queue"
        out_dir.mkdir()
        queue_dir.mkdir()

        cfg_path = tmp_path / "config.json"
        cfg_path.write_text(json.dumps({
            "repo": REPO,
            "weights": WEIGHTS,
            "queue": str(queue_dir),
            "out": str(out_dir),
            "steps": max(10, min(60, int(steps))),
            "guidance_scale": max(1.0, min(12.0, float(guidance_scale))),
            "octree_resolution": octree,
            "num_chunks": max(2000, min(32000, int(num_chunks))),
            "seed": max(0, int(seed)),
            "max_faces": max(10000, min(200000, int(max_faces))),
            "force_rembg": bool(force_rembg),
            "texture_views": max(4, min(9, int(texture_views))),
            "texture_resolution": tex_res,
            "skip_existing": False,
            "images": [{"name": job_id, "path": str(in_path)}],
        }))

        n_gpus = _gpu_count()
        env_shape = dict(
            os.environ,
            CUDA_VISIBLE_DEVICES="0",
            PYTHONUNBUFFERED="1",
            HY3DGEN_MODELS=WEIGHTS,
            U2NET_HOME=f"{WEIGHTS}/u2net",
        )
        env_paint = dict(env_shape, CUDA_VISIBLE_DEVICES="1" if n_gpus >= 2 else "0")

        p_shape = subprocess.run(
            [sys.executable, str(shape_py), str(cfg_path)],
            env=env_shape,
            capture_output=True,
            text=True,
            timeout=600,
        )
        if p_shape.returncode != 0:
            raise HTTPException(status_code=500, detail="Hunyuan3D shape stage failed.")

        p_paint = subprocess.run(
            [sys.executable, str(paint_py), str(cfg_path)],
            env=env_paint,
            capture_output=True,
            text=True,
            timeout=900,
        )
        glb_path = out_dir / job_id / "textured_mesh.glb"
        if p_paint.returncode != 0 or not glb_path.exists():
            # Clean fallback to white mesh if paint stage ran out of VRAM
            white = out_dir / job_id / "white_mesh.glb"
            if white.exists():
                glb_path = white
            else:
                raise HTTPException(status_code=500, detail="Hunyuan3D texture stage failed.")

        glb_bytes = glb_path.read_bytes()
        shutil.rmtree(out_dir, ignore_errors=True)

    return Response(content=glb_bytes, media_type="model/gltf-binary")
