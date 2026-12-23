"""Regenerate all synthetic exercises in isolation and verify each frozen regression."""
from pathlib import Path
import argparse
import os
import json
import sys
import subprocess
import tempfile
from fetch_sources import ROOT, FROZEN, check_sources, check_snapshot, sha

os.environ['OPENBLAS_NUM_THREADS'] = '1'
os.environ['OMP_NUM_THREADS'] = '1'


def call(script, *args):
    subprocess.run([sys.executable, str(ROOT/'solution'/(script+'.py')), *map(str,args)],
                   check=True)


def main():
    import numpy as np
    p = argparse.ArgumentParser()
    p.add_argument('--jobs', type=int, default=4)
    args = p.parse_args()
    check_sources()
    check_snapshot()
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        data = root/'training'
        call('generate', data/'synth', '--jobs', args.jobs)
        call('generate', data/'course_pairs', '--jobs', args.jobs, '--courses', '--groups', 320)
        call('produce_stability', data/'stability', '--jobs', args.jobs, '--groups', 320)
        for name, expected in FROZEN['syntheticInputs'].items():
            if sha(root/name) != expected:
                raise ValueError(f'Synthetic data differ for {name}. Check runtime versions.')
        out = root/'models'
        for script, inputs in [('fit','synth'), ('course_fit','course_pairs'),
                               ('fit_stability','stability')]:
            call(script, data/inputs, out)
        for p in sorted((ROOT/'solution/models').glob('*.json')):
            base, rerun = json.loads(p.read_text()), json.loads((out/p.name).read_text())
            assert base.keys() == rerun.keys()
            for k, v in base.items():
                if k in ('coef','beta','scale','mean'):
                    np.testing.assert_allclose(v, rerun[k], atol=1e-8, rtol=1e-8)
                else:
                    assert rerun[k] == v
        print('Verified all six synthetic files and all RC and LN parameters.')


if __name__ == '__main__':
    main()
