"""由 make_voice.py 呼叫，在 BreezyVoice 自己的 Python 環境執行。v0.9（2026-12-20）"""
import json
import os
import re
import sys
import time
from pathlib import Path

spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
home, code = Path(spec["home"]), Path(spec["code"])
os.chdir(code)
for p in (code / "third_party" / "Matcha-TTS", code, home / "winstub"):
    if p.exists():
        sys.path.insert(0, str(p))

import torch  # noqa: E402
import torchaudio  # noqa: E402
from cosyvoice.utils.file_utils import load_wav  # noqa: E402
from g2pw import G2PWConverter  # noqa: E402
from single_inference import CustomCosyVoice, get_bopomofo_rare  # noqa: E402

local = home / "model"
cv = CustomCosyVoice(str(local) if local.is_dir() else "MediaTek-Research/BreezyVoice")
conv = G2PWConverter()
conv.num_workers = 0  # Windows 多程序會卡住


def prep(text):
    if "[:" not in text:
        text = cv.frontend.text_normalize_new(text, split=False)
    return get_bopomofo_rare(text, conv)


ref = load_wav(spec["ref"], 16000)
ref_text = prep(spec["ref_text"])
for n, job in enumerate(spec["jobs"], 1):
    t = time.time()
    parts = []
    for s in re.findall(r"[^。！？!?]+[。！？!?]*", job["text"]):  # 一句一句唸，比較不會漏字
        if s.strip():
            torch.manual_seed(1)
            parts += [cv.inference_zero_shot_no_normalize(prep(s.strip()), ref_text, ref)["tts_speech"], torch.zeros(1, 6600)]
    wav = torch.cat(parts[:-1], dim=1)
    torchaudio.save(job["out"], wav, 22050)
    print(f"[完成] {Path(job['out']).stem}（{n}/{len(spec['jobs'])}）聲音 {wav.shape[1] / 22050:.1f} 秒，花了 {time.time() - t:.0f} 秒", flush=True)
