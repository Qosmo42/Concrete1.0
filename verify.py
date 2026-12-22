"""Verify the built bundle without using real model credentials or real clicks."""
import json
import plistlib
import subprocess
import sys
import tempfile
from pathlib import Path

from localize import APP, ID

def verify(app):
    app = app.resolve()
    exe = app / 'Contents/MacOS/Freefall'
    subprocess.run(['codesign', '--verify', '--strict', app], check=True)
    info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
    if info['CFBundleIdentifier'] != ID:
        raise RuntimeError('应用标识错误')
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        render = root/'preview'
        subprocess.run([exe, '--render-onboarding', render], check=True, timeout=120, stdout=subprocess.DEVNULL)
        files = list(render.glob('*.png'))
        if len(files) < 30 or any(p.stat().st_size < 10000 for p in files):
            raise RuntimeError('渲染检查失败')
        subprocess.run([exe, '--self-test', root/'test'], check=True, timeout=120, stdout=subprocess.DEVNULL)
        data = json.loads((root/'test/result.json').read_text())
        if not (data['ok'] and data['disclosure_gate_held'] and data['brain_bundled']
                and data['planned_steps'] > 0 and data['provider_spec'] == 'fake:demo'
                and 'zh' in data['brain_arguments']):
            raise RuntimeError('预演检查失败')
        print(f"签名校验通过，已渲染 {len(files)} 张界面。授权拦截生效，中文语音参数已加载，离线预演通过。")

if __name__ == '__main__':
    verify(Path(sys.argv[1]) if len(sys.argv) > 1 else APP)
