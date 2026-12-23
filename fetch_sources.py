"""Fetch the pinned public runtime only. No benchmark data is fetched."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import concurrent.futures

ROOT = Path(__file__).resolve().parent
FROZEN = json.loads((ROOT / 'FROZEN.json').read_text())
OVERLAY = 'acarranzao1a-png/Dan-Overlay'
MMA = 'ManiaMapAnalyser by Leo_Black/'
CORE = 'src/08_isor_engine/isor_core/'
BENCH = 'LeoBlackMT/VSRG-DanEstimation-Benchmark'
PINS = {
    'Koishi': ('AquaStoneLZS/Koishi', '6828d6186c816bbe464677d98b17fd0d8bf11179',
               ['koishi.mjs', 'model.json']),
    'osumania_map_analyser': ('LeoBlackMT/osumania_map_analyser', 'cd8b1813caf44d69742c322ff52b3a33732c7288',
                              [MMA + 'js', MMA + 'config.js']),
    'Dan-Overlay': (OVERLAY, '9c2b9163cacf577b1356b359fb7e08a2cc8fb42b',
                    ['config/ln_course_profiles.json']),
    'isor4': (OVERLAY, '20f4616034c58f3abfa86286b8fd9cc9f5972c99',
              ['config/isor_rewrite_model.json'] + [CORE + f + '.py' for f in
                  ('__init__', 'chart_parser', 'engine', 'motor_physics', 'native_bridge',
                   'power_duration', 'residual_encoder')])
}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_snapshot():
    for name, digest in FROZEN['sha256'].items():
        if sha(ROOT / name) != digest:
            raise ValueError(f'Frozen input changed: {name}')


def export(dest, repo, revision, paths):
    if dest.exists():
        raise FileExistsError(f'Refuse to overwrite {dest}')
    dest.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        tmp = Path(temp)
        url = f'https://github.com/{repo}.git'
        env = {**os.environ, 'GIT_TERMINAL_PROMPT': '0'}
        def git(*args):
            return subprocess.check_output(['git', *args], cwd=tmp, env=env)
        git('init', '-q')
        git('fetch', '-q', '--no-tags', '--depth=1', url, revision)
        if git('rev-parse', 'FETCH_HEAD').decode().strip() != revision:
            raise ValueError('Wrong revision')
        archive = tmp/'subset.tar'
        git('archive', '--format=tar', '--output='+str(archive), revision, '--', 'LICENSE', *paths)
        out = tmp/'only'
        out.mkdir()
        with tarfile.open(archive) as f:
            for member in f:
                if member.isfile():
                    f.extract(member, out, filter='data')
        if not all((out/p).exists() for p in ['LICENSE', *paths]):
            raise ValueError('Missing pinned file')
        (out/'.revision').write_text(revision+'\n')
        out.rename(dest)


def dependency(name):
    p = ROOT/'sources'/name
    repo, revision, paths = PINS[name]
    if p.exists():
        if (p/'.revision').read_text().strip() != revision:
            raise ValueError(f'Use a new extraction for {name}')
    else:
        export(p, repo, revision, paths)
    if name == 'isor4' and sha(p/paths[0]) != '78f178f85878ce390bfedce4f1f4f4a90045e354cd7cf9c713aa6edf4879cbe6':
        raise ValueError('Unexpected ISOR weights')
    print('Checked', name, revision, flush=True)


def check_sources():
    root = ROOT/'sources'
    hashes = json.loads((root/'inputs.sha256.json').read_text())
    for filename, digest in hashes.items():
        if not (root/filename).is_file() or sha(root/filename) != digest:
            raise ValueError(f'Run fetch_sources.py in a fresh copy. Missing or changed: {filename}')
    print(f'Checked all {len(hashes)} pinned dependency files.', flush=True)


def setup():
    check_snapshot()
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(dependency, PINS))
    check_sources()
    subprocess.run(['npm', 'ci', '--no-audit', '--no-fund', '--ignore-scripts'],
                   cwd=ROOT/'sources', check=True)


if __name__ == '__main__':
    setup()
