"""Personality idles for the greatsword character (phase 1 of the personality sets, 2026-10-05; U30 soles, U31 personality):
export for Blender like gs_set.export (rig keys through the controls + the sword's preview track + meta).

    python gen/persona_set.py <out_dir>            -> persona_rig.json, persona_weapons.json, persona_meta.json
    python gen/persona_set.py <out_dir> sheathed   -> sheathed_*.json: the same idles with the sword on the back (G.back_mount)
    python gen/persona_set.py <out_dir> fidget     -> fidget_*.json: the sheathed idles' fidget variants (blocking, stepped;
                                                      gen/gs_fidget_*.py; each starts and ends on its base's frame 0)
"""
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; see m1.FLAG_NAMES)
import json
import os
import sys

import numpy as np

import gsword as G
import gs_set as GS
import slam2 as S
import gs_persona_laidback, gs_persona_arrogant, gs_persona_disciplined   # noqa: F401 (each registers its clip)
import gs_fidget_laidback, gs_fidget_arrogant, gs_fidget_disciplined                     # noqa: F401 (idle fidget variants, blocking)

ORDER = ['GS_Idle_LaidBack', 'GS_Idle_Arrogant', 'GS_Idle_Disciplined']   # the user's order (Feral removed by the user, 2026-10-05)
SETS = {'persona': ORDER, 'sheathed': [n.replace('GS_Idle_', 'GS_Sheathed_') for n in ORDER],
        'fidget': [n.replace('GS_Idle_', 'GS_Fidget_') + '_blocking' for n in ORDER]}


def export(out_dir, prefix='persona'):
    import export_bl
    os.makedirs(out_dir, exist_ok=True)
    rig, weapons, meta = {}, {}, {}
    for nm in SETS[prefix]:
        fr = G.frames(nm)
        rig[nm] = export_bl.conv(fr)
        weapons[nm] = {'weapon': 'Greatsword', 'frames': [np.round(GS.C4.T @ S.weapon_matrix(P, G.W), 5).tolist() for P in fr]}
        meta[nm] = {'frames': len(fr), 'loop': nm in G.LOOPS, 'ref': G.REF[nm], 'root_motion': False, 'travel': None}
    for k, v in (('rig', rig), ('weapons', weapons)):
        json.dump(v, open(os.path.join(out_dir, f'{prefix}_{k}.json'), 'w'), separators=(',', ':'))
    json.dump(meta, open(os.path.join(out_dir, f'{prefix}_meta.json'), 'w'), indent=1)
    return meta


if __name__ == '__main__':
    import gs_review as R
    prefix = sys.argv[2] if len(sys.argv) > 2 else 'persona'
    for nm in SETS[prefix]:                            # self-check: every idle is an exact loop with planted, level soles (U30)
        fr = G.frames(nm)
        assert nm in G.LOOPS and nm in G.SOLE, nm
        assert max(np.abs(fr[0][p][0] - fr[-1][p][0]).max() for p in fr[0]) < 0.005, nm
        assert R.sole(fr)['ok'], nm
        if prefix in ('sheathed', 'fidget'):                       # the sword stays on the back, clear of the body and arms
            assert all(P.weapon is not None for P in fr), nm
            assert R.sheath_in_body(fr, G.W)[0] <= 0.05 and R.weapon_in_arms(fr, G.W)[0] <= 0.05, nm
    print(json.dumps(export(sys.argv[1] if len(sys.argv) > 1 else '../persona/export', prefix), indent=1))
