"""Offline controls, inverse kinematics, event placement and exports. Optional folder of recipe builds."""
from pathlib import Path
import sys,math,json,tempfile
import numpy as np
from xml.etree import ElementTree as E
from scipy.spatial.transform import Rotation
K=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(K/'cinema'))
import director as D,motion as M
for style in M.STYLES:
    for name in M.GESTURES:
        controls=M.rows(name,3,1.75)
        for rig in ['R6','R15']:
            frames=[M.pose(row[1:],rig,style) for row in controls]
            assert M.audit(frames,rig,{})['maxPlantDrift']<1e-5
            for f in frames:
                assert set(f)==set(M.hierarchy(rig))
for T in [[.2,.3,-1.2],[.5,.8,-.45],[-.5,1.,.3]]:
    a,b=M.arm_ik(T,[.2,-1,0],.728,.76)
    R=Rotation.from_euler('XYZ',a,degrees=True)
    L=Rotation.from_euler('XYZ',b,degrees=True)
    assert np.linalg.norm(R.apply([0,-.728,0])+(R*L).apply([0,-.76,0])-T)<.0001
for warp in [[[0,0],[1,1],[.2,2]],[[0,0],[1,1],[3,1]],[[0,0],[1,math.inf]]]:
    try:D.compile_scene(dict(id='Test',kind='story',warp=warp),dict(duration=2,markers={},hit=1))
    except ValueError:pass
    else:raise AssertionError('bad clock')
print("PASS 200 motion combinations, arm IK, invalid timeline rejection")
if len(sys.argv)>1:
    for key in D.RECIPES:
        folder=Path(sys.argv[1])/key
        data=D.read(folder/'Timeline.json')
        if key=='ash-cathedral':
            assert data['markers']['Impact']==5.25 and data['markers']['Contact']==6.25
        assert not D.read(folder/'Report.json')['vfx']['warnings']
        for f in folder.rglob('*.rbxmx'):
            root=E.parse(f)
            if f.name=='CinematicKit.rbxmx':
                names={p.text for p in root.findall(".//string[@name='Name']")}
                assert {'Cinema','SceneData','Ability','VFXTimeline'}<=names
                continue
            k=root.findall(".//Item[@class='Keyframe']")
            assert len(k)==round(data['duration']*60)+1
            assert all(len(frame.findall(".//Item[@class='Pose']"))==(7 if f.stem=='R6' else 16) for frame in k)
            labels={p.text for p in root.findall(".//Item[@class='KeyframeMarker']/Properties/string[@name='Name']")}
            assert labels==({'Contact'} if f.parent.name=='Reaction' else set(data['markers']))
        print('PASS',key)
