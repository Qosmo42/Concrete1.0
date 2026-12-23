"""Frozen ISOR 4 monotone tree heads. Do not use its sharp kernel components."""
from pathlib import Path
import sys
import os

ROOT=Path(__file__).resolve().parent.parent/'sources'/'isor4'
os.environ['ISOR_DISABLE_RUST']='1'
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OMP_NUM_THREADS']='1'
os.environ['MKL_NUM_THREADS']='1'
sys.path.insert(0,str(ROOT/'src/08_isor_engine'))


def create():
    from isor_core.engine import ISORv4Engine
    m=ISORv4Engine.load(str(ROOT/'config/isor_rewrite_model.json'))
    if m.blend_weights.get('mode')!='flat':
        raise ValueError('Unexpected ISOR revision')
    m.smooth_kernel=None
    m.smooth_kernel_tail=None
    # Renormalize only the two published monotonic boosted-tree experts.
    m.blend_weights.update(w_gc=10/11,w_gt=1/11,w_kc=0.,w_kt=0.)
    return m


def parse(text):
    from isor_core.chart_parser import parse_osu_text
    body=text.split('[HitObjects]',1)
    if len(body)!=2:
        raise ValueError('Malformed chart')
    header='\n'.join(line for line in body[0].splitlines() if line.strip().startswith(
        ('[General]','[Difficulty]','Mode:','CircleSize:')))
    chart=parse_osu_text(header+'\nOverallDifficulty:8\n[HitObjects]'+body[1],rate=1.)
    if chart is None:
        raise ValueError('Invalid 4K chart')
    return chart


def predict(model,chart):
    # Native Dan scale; +0.5 is a UI convention in Dan-Overlay, not Reform.
    return float(model.estimate(chart,rate=1.,target_acc=.96,od=8.,
                                compute_98=False,include_strain_graph=False).dan)
