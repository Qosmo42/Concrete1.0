"""Detect first; install only missing local tools. No cloud accounts or credentials."""
import argparse
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from common import BUNDLED_FONT, data_home, read_json, write_json

ROOT = Path(__file__).resolve().parent.parent
HOME = data_home()
PINYIN = ROOT / 'scripts/pinyin'
APPLE = platform.system() == 'Darwin' and platform.machine() == 'arm64'


def run(args):
    subprocess.run([str(x) for x in args], check=True, stdout=sys.stderr)


def python_ok(path, voice=False, video=False):
    if not path or not Path(path).is_file() or not os.access(path, os.X_OK):
        return False
    if voice:
        modules = ['soundfile', 'numpy', 'huggingface_hub'] + (['mlx_audio', 'mlx'] if APPLE else ['voxcpm'])
        code = f'import importlib.util; assert all(importlib.util.find_spec(n) for n in {modules!r})'
        code += "; from importlib.metadata import version; assert version('mlx-audio') == '0.6.4'" if APPLE else "; from importlib.metadata import version; assert version('voxcpm').startswith('2.') and tuple(map(int,version('voxcpm').split('.')[:3])) >= (2,0,3)"
    else:
        code = "import PIL,fontTools; from importlib.metadata import version; v=lambda n: tuple(map(int,version(n).split('.')[:2])); assert (11,3) <= v('Pillow') < (13,0); assert (4,60) <= v('fonttools') < (5,0)"
    if video:
        code += '; import numpy'
    code = 'import sys; assert sys.version_info >= (3, 10); ' + code
    result = subprocess.run([str(path), '-E', '-c', code], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    return result.returncode == 0


def find_python(voice=False, video=False):
    key = 'POETRY_VOICE_PYTHON' if voice else 'POETRY_PYTHON'
    folder = 'voice-venv' if voice else 'venv'
    prior = previous_runtime()
    candidates = [os.environ.get(key), prior.get('voice_python' if voice else 'render_python'), str(HOME/folder/'bin/python'), sys.executable]
    sibling = HOME.parent / 'sweety-handdraw-video'
    candidates.append(str(sibling/('voxcpm-venv' if voice else 'venv')/'bin/python'))
    return next((str(Path(p).absolute()) for p in candidates if p and python_ok(p, voice, video)), None)


def model_complete(path):
    path = Path(path)
    if not ((path/'config.json').is_file() and any(p.stat().st_size > 1000000 for p in path.rglob('*.safetensors')) and any(path.glob('tokenizer*'))):
        return False
    for index in path.glob('*.safetensors.index.json'):
        if not all((path/name).is_file() for name in set(read_json(index).get('weight_map', {}).values())):
            return False
    return True


def runtime_path():
    return Path(os.environ.get('POETRY_RUNTIME', HOME / 'runtime.json'))


def previous_runtime():
    path = runtime_path()
    return read_json(path) if path.is_file() else {}


def find_model():
    repo = 'mlx-community/VoxCPM2-8bit' if APPLE else 'openbmb/VoxCPM2'
    hub = Path(os.environ.get('HF_HUB_CACHE', Path(os.getenv('HF_HOME', Path.home()/'.cache/huggingface'))/'hub'))
    candidates = [os.environ.get('POETRY_MODEL'), previous_runtime().get('model'), HOME/'models'/repo.split('/')[-1]]
    candidates += sorted((hub/('models--'+repo.replace('/', '--'))/'snapshots').glob('*'))
    if APPLE:
        candidates.append(HOME.parent/'sweety-handdraw-video/models/VoxCPM2-8bit')
    return next((str(Path(p).resolve()) for p in candidates if p and model_complete(p)), None)


def find_font():
    candidates = [os.environ.get('POETRY_FONT'), BUNDLED_FONT, '/System/Library/Fonts/Supplemental/Songti.ttc', '/System/Library/Fonts/PingFang.ttc']
    if shutil.which('fc-match'):
        result = subprocess.run(['fc-match', '-f', '%{file}', ':lang=zh'], capture_output=True, text=True)
        candidates.append(result.stdout.strip())
    return next((str(Path(p).resolve()) for p in candidates if p and Path(p).is_file()), None)


def install_packages(brew, apt, dnf):
    if shutil.which('brew'):
        run(['brew', 'install', *brew])
        return
    sudo = [] if os.geteuid() == 0 else ['sudo', '-n']
    if shutil.which('apt-get'):
        run(sudo + ['apt-get', 'update'])
        run(sudo + ['apt-get', 'install', '-y', *apt])
    elif shutil.which('dnf'):
        run(sudo + ['dnf', 'install', '-y', *dnf])
    else:
        raise RuntimeError(f'缺少 {", ".join(apt)}，未找到 Homebrew、apt 或 dnf')


def system_install(ffmpeg, font):
    if not ffmpeg and not font:
        return
    if font and shutil.which('brew'):
        raise RuntimeError('缺少随包中文字体，请检查安装包或设置 POETRY_FONT')
    apt = (['ffmpeg'] if ffmpeg else []) + (['fonts-noto-cjk', 'fontconfig'] if font else [])
    dnf = (['ffmpeg-free'] if ffmpeg else []) + (['google-noto-sans-cjk-fonts', 'fontconfig'] if font else [])
    install_packages(['ffmpeg'], apt, dnf)


def pinyin_ready(node):
    if not node or not (PINYIN/'node_modules/pinyin-pro/package.json').is_file():
        return False
    probe = """const pkg = require('./package.json');
if (require('pinyin-pro/package.json').version !== pkg.dependencies['pinyin-pro']) process.exit(1);
import('./annotate.mjs').catch(() => process.exit(1));"""
    return subprocess.run([node, '-e', probe], cwd=PINYIN, timeout=15,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def ensure_pinyin():
    node = shutil.which('node')
    if pinyin_ready(node):
        return node
    if not node or not (shutil.which('pnpm') or shutil.which('npm')):
        packages = ['nodejs', 'npm'] if not node else ['npm']
        install_packages(['node'], packages, packages)
        node = shutil.which('node')
        if pinyin_ready(node):
            return node
    if not node:
        raise RuntimeError('安装后仍找不到 Node.js，请检查 PATH')
    if shutil.which('pnpm'):
        run(['pnpm', '--dir', PINYIN, 'install', '--frozen-lockfile', '--ignore-scripts'])
    elif shutil.which('npm'):
        run(['npm', '--prefix', PINYIN, 'install', '--ignore-scripts', '--no-audit',
             '--no-fund', '--no-save', '--package-lock=false'])
    else:
        raise RuntimeError('找不到 pnpm 或 npm，无法安装 pinyin-pro')
    if not pinyin_ready(node):
        raise RuntimeError('安装后 pinyin-pro 仍不可用，请检查 Node.js 版本与依赖')
    return node


def create_venv(target):
    if not (target/'bin/python').is_file() or not (target/'bin/pip').is_file():
        if shutil.which('apt-get') and not shutil.which('brew') and subprocess.run(
                [sys.executable, '-m', 'ensurepip', '--version'], capture_output=True).returncode:
            install_packages(['python'], ['python3-venv'], ['python3-pip'])
        run([sys.executable, '-m', 'venv', target])
    return str(target/'bin/python')


def setup(check=False, render_only=False, poster=False, quiet=False):
    if sys.version_info < (3, 10):
        raise RuntimeError('需要 Python 3.10+，请运行 bash scripts/setup.sh')
    if platform.system() not in ('Darwin', 'Linux'):
        raise RuntimeError('当前支持 macOS/Linux；Windows 请使用 WSL')
    with_voice = not (poster or render_only)
    renderer, font = find_python(video=not poster), find_font()
    report = {'render_python': renderer, 'font': font}
    if not poster:
        report['ffmpeg'] = bool(shutil.which('ffmpeg') and shutil.which('ffprobe'))
    if with_voice:
        voice, model = find_python(True), find_model()
        report.update(voice_python=voice, model=model)
    missing = [key for key, value in report.items() if not value]
    backend = 'mlx' if APPLE else 'torch'
    if check:
        print(json.dumps({'available': not missing, 'missing': missing, **report,
                          'voice_backend': backend, 'builtin_image_tool': 'agent_must_check'},
                         ensure_ascii=False, indent=2))
        return not missing
    if missing:
        print('正在补齐依赖：' + ', '.join(missing), file=sys.stderr)
        system_install('ffmpeg' in missing, not font)
    if not renderer:
        renderer = create_venv(HOME/'venv')
        packages = ['-r', ROOT/'scripts/requirements.txt']
        if not poster:
            packages.append('numpy')
        run([renderer, '-m', 'pip', 'install', *packages])
    if with_voice and not voice:
        voice = create_venv(HOME/'voice-venv')
        packages = ['mlx-audio==0.6.4', 'soundfile', 'huggingface-hub'] if APPLE else ['voxcpm>=2.0.3,<3', 'soundfile', 'huggingface-hub']
        run([voice, '-m', 'pip', 'install', *packages])
    if with_voice and not model:
        repo = 'mlx-community/VoxCPM2-8bit' if APPLE else 'openbmb/VoxCPM2'
        model = str(HOME/'models'/repo.split('/')[-1])
        print('下载公开本地语音权重，可能占数 GB；不需要登录。', file=sys.stderr, flush=True)
        code = 'from huggingface_hub import snapshot_download; import sys; snapshot_download(repo_id=sys.argv[1], local_dir=sys.argv[2])'
        run([voice, '-c', code, repo, model])
    previous = previous_runtime()
    result = {**previous, 'render_python': renderer, 'font': font or find_font()}
    if with_voice:
        result.update(voice_python=voice, model=model, voice_backend=backend)
    if missing:
        if not python_ok(renderer, video=not poster) or not result['font']:
            raise RuntimeError('安装后渲染依赖检查失败')
        if not poster and not (shutil.which('ffprobe') and shutil.which('ffmpeg')):
            raise RuntimeError('安装后仍缺少 FFmpeg 或 FFprobe')
        if with_voice and (not python_ok(voice, True) or not model_complete(model)):
            raise RuntimeError('安装后语音依赖检查失败')
    path = runtime_path()
    if result != previous:
        write_json(path, result)
    if not quiet:
        print(json.dumps({'ready': True, 'runtime_file': str(path), **result}, ensure_ascii=False, indent=2))
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--python-only', action='store_true', help='仅准备 Python 3.10+ 解释器')
    mode.add_argument('--poster', action='store_true', help='静态图片，无需 FFmpeg 和语音模型')
    mode.add_argument('--pinyin', action='store_true', help='仅处理 Node.js 和自动注音依赖')
    mode.add_argument('--render-only', action='store_true', help='仅安装渲染依赖；完整流程默认含配音')
    args = parser.parse_args()
    try:
        if args.python_only:
            ready = sys.version_info >= (3, 10)
            print(json.dumps({'available': ready, 'missing': [] if ready else ['python3']}))
        elif args.pinyin:
            ready = pinyin_ready(shutil.which('node')) if args.check else bool(ensure_pinyin())
            print(json.dumps({'available': ready, 'missing': [] if ready else ['node/pinyin-pro']}))
        else:
            ready = setup(args.check, args.render_only, args.poster)
        sys.exit(0 if ready else 1)
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as error:
        print(f'安装未完成：{error}', file=sys.stderr)
        sys.exit(1)
