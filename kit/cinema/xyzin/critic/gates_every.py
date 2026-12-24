"""Gates for every clip of the three sets (greatsword 14, persona idles 6, movement 14), one line each + FAIL list.
    cd toolkit && PYTHONPATH=gen:ref:critic python3 critic/gates_every.py [clip ...]"""
import json, sys, types
sys.path[:0] = ['gen', 'ref', 'critic']
import gsword as G, gs_review as R, gs_set, move_set as M
import gs_persona_laidback as PL, gs_persona_arrogant as PA, gs_persona_disciplined as PD
GSM = types.SimpleNamespace(W=G.W, frames=G.frames, ROOT={k: v for k, v in gs_set.ROOT.items() if v})
PER = ['GS_Idle_LaidBack', 'GS_Idle_Arrogant', 'GS_Idle_Disciplined', 'GS_Sheathed_LaidBack', 'GS_Sheathed_Arrogant', 'GS_Sheathed_Disciplined']
clip_mod = {n: GSM for n in gs_set.ORDER}
for n in PER: clip_mod[n] = GSM
for m in M.MOD.values():
    for n in M.ORDER:
        if n == getattr(m, 'NAME', None) or n in getattr(m, 'ROOT', {}): clip_mod.setdefault(n, m)
for n in M.ORDER: clip_mod.setdefault(n, M.MOD['mv_walk_arrogant'])
out, fails = {}, []
for nm in (sys.argv[1:] or gs_set.ORDER + PER + M.ORDER):
    mod = clip_mod[nm]; fr = G.frames(nm); g = R.gates(nm, fr, mod)
    cl = g['clipping']; limbs = max(v[0] for k, v in cl.items() if k != 'legs_crossing')
    pk = max(v[0] for v in g['peak_deg_per_frame'].values()); jk = max(v[0] for v in g['jerk'].values())
    so = g['sole']
    row = {'clip': round(limbs, 3), 'legs_x': cl.get('legs_crossing'), 'w_body': g['weapon_in_body'], 'w_arms': g['weapon_in_arms'][0],
           'sheath': g['sheath_in_body'][:3], 'arm_head': g['arm_head'][0], 'arm_leg': g['arm_leg'][0], 'peak': pk, 'jerk': jk,
           'sole': so['ok'], 'top_x': max(so[l]['top_slide'] for l in ('Left Leg', 'Right Leg')),
           'top_z': max(so[l]['top_slide_z'] for l in ('Left Leg', 'Right Leg')), 'slide': g.get('planted_slide')}
    bad = [k for k, lim in (('clip', 0.15), ('legs_x', 0.05), ('w_body', 0.05), ('w_arms', 0.05), ('arm_head', 0.15), ('arm_leg', 0.15),
                            ('peak', 35), ('jerk', 15), ('top_x', 0.25)) if (row[k] or 0) > lim]
    if row['sheath'][0] > 0.05: bad.append('sheath')
    if not row['sole']: bad.append('sole')
    row['FAIL'] = bad; out[nm] = row
    if bad: fails.append(nm)
    print(nm, json.dumps(row, default=str), flush=True)
print('FAILS:', fails)
