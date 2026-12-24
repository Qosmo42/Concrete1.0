"""R6 and R15 pose direction in studs. Emit original source poses, Roblox clips and checked motion graphs."""
import json,math,sys
from pathlib import Path
from xml.etree import ElementTree as E
import numpy as np
from scipy.spatial.transform import Rotation
from hellwake import sample,POSES
from math import sin,cos,acos,radians,degrees,hypot
HERE=Path(__file__).resolve().parent
STYLES={'disciplined':(1,1,0),'arrogant':(.62,.63,-9),'berserker':(1.18,1.2,7),
'demonic':(1.12,1.15,11),'assassin':(1.06,.8,6),'divine':(.56,.74,-6),
'playful':(.83,1.05,-5),'mechanical':(.7,.45,0),'exhausted':(.9,.58,16),'monstrous':(1.16,1.3,14)}
# Each row after time: forward drive, pelvis height, pitch, yaw, chin, right lift/bend, left lift/bend, spread.
REST=[0,2.44,4,-10,0,3,15,0,20,9]
LOAD=[.2,1.86,29,-38,3,-54,73,43,35,29]
RAISE=[-.18,2.53,-13,16,-22,123,32,69,17,26]
CAST=[.34,2.12,22,29,-4,87,8,-57,21,5]
RECOIL=[-.18,2.02,-15,-9,-14,74,44,-34,45,23]
HEAVY=[.22,1.81,37,15,19,36,9,38,13,5]
GUARD=[0,2.19,10,-24,-3,31,106,46,83,13]
KNEEL=[0,1.77,31,0,24,-17,25,-21,23,7]
GESTURES={
 'cast':[REST,LOAD,RAISE,CAST,RECOIL,REST],
 'awaken':[KNEEL,LOAD,[0,2.05,24,0,23,12,127,12,127,8],[0,2.6,-26,4,-33,34,10,34,10,78],RAISE,REST],
 'slam':[REST,GUARD,[0,2.51,-20,-7,-25,136,25,123,37,5],HEAVY,[.15,1.9,31,9,12,41,7,44,16,6],REST],
 'slash':[GUARD,LOAD,[-.2,2.1,4,-66,-3,71,46,37,24,42],[.28,2.2,19,43,0,90,12,1,23,16],[.16,2.1,24,51,7,31,22,-37,40,8],GUARD],
 'guard':[REST,GUARD,GUARD,RECOIL,GUARD,REST],
 'summon':[KNEEL,LOAD,GUARD,RAISE,[0,2.44,-3,0,-11,93,12,58,18,36],REST],
 'bow':[REST,GUARD,REST,KNEEL,KNEEL,REST],
 'stagger':[REST,REST,GUARD,RECOIL,KNEEL,REST],
 'lunge':[REST,GUARD,LOAD,CAST,HEAVY,GUARD],
 'rise':[KNEEL,KNEEL,GUARD,RAISE,RAISE,REST]}
def rows(move,duration,release):
    if move=='hellwake':return [[4.99 if row[0]==5.08 else row[0],*row[1:]] for row in POSES]
    return [[t,*a] for t,a in zip([0,release*.36,release*.82,release,release+(duration-release)*.21,duration],GESTURES[move])]
def style_pose(row,style):
    forward,h,p,y,n,l,b,o,e,s=row
    weight,twist,chin=STYLES[style]
    return forward,2.44+(h-2.44)*weight,p*weight,y*twist,n+chin,l,b,o,e,min(78,s*twist)
def solve_leg(height,dz,a,b):
    distance=hypot(height,dz)
    if not abs(a-b)<distance<a+b:raise ValueError('Foot target out of reach. Lower the hip or shorten the stance.')
    knee=acos(max(-1,min(1,(distance*distance-a*a-b*b)/(2*a*b))))
    hip=math.atan2(dz,height)+math.atan2(b*sin(knee),a+b*cos(knee))
    return [degrees(hip),-degrees(knee),degrees(knee-hip)]
def arm_ik(target,pole,upper,lower):
    """Two-bone reach relative to shoulder. Y points up, -Z forward. Upper arm and forearm aim down at rest."""
    axis=np.array(target,float);dist=np.linalg.norm(axis)
    if not abs(upper-lower)<dist<upper+lower:raise ValueError('Grip unreachable. Move the body or prop.')
    axis/=dist
    side=np.array(pole,float)-axis*np.dot(axis,pole)
    if np.linalg.norm(side)<1e-6:raise ValueError('Ambiguous elbow pole')
    a=(upper*upper-lower*lower+dist*dist)/(2*dist)
    elbow=axis*a+side/np.linalg.norm(side)*math.sqrt(max(0,upper*upper-a*a))
    x=np.cross(axis,side);x/=np.linalg.norm(x)
    def bone(d):
        y=-d/np.linalg.norm(d)
        return Rotation.from_matrix(np.array([x,y,np.cross(x,y)]).T)
    first=bone(elbow);second=bone(np.array(target)-elbow)
    return first.as_euler('XYZ',degrees=True).tolist(),(first.inv()*second).as_euler('XYZ',degrees=True).tolist()
def pose(row,rig,style,measure=None):
    dx,h,p,y,n,lift,bend,off,flex,spread=style_pose(row,style)
    m=measure or {}
    if rig=='R6':
        # Rotate the chest at its lower edge. Counterpose the hip sockets so the legs plant.
        R=Rotation.from_euler('XYZ',[-p*.66,y*.54,0],degrees=True)
        center=R.apply([0,1,0])+[0,-1,0]
        d={'Torso':[-p*.66,y*.54,0,*center],'Head':[p*.66-n,-y*.38,0]}
        for name,s,arm,b in [('Right',1,lift,bend),('Left',-1,off,flex)]:
            d[name+' Arm']=[min(168,arm+b*.43+p*.55),-y*.29,s*spread]
            rest=np.array([s,-1,0])
            shift=R.inv().apply(rest-center)-rest
            d[name+' Leg']=[*R.inv().as_euler('XYZ',degrees=True),*shift]
        return d
    a,b=m.get('thigh',.822),m.get('shin',.926)
    # Plant each ankle in world space. LowerBody left unrotated to keep hip positions fixed.
    height=(a+b)*min(.936,.885+(h-2.44)*.37)
    d={'LowerTorso':[0,0,0,0,height-(a+b),-dx*.61],'UpperTorso':[-p*.78,y*.81,0],'Head':[p*.78-n,-y*.59,0]}
    for name,s,arm,bend in [('Right',1,lift,bend),('Left',-1,off,flex)]:
        d[name+'UpperArm']=[arm+p*.68,-y*.46,s*spread]
        d[name+'LowerArm']=[bend,0,0]
        d[name+'Hand']=[-min(23,bend*.22),-s*5,s*4]
        for part,x in zip(('UpperLeg','LowerLeg','Foot'),solve_leg(height,-.28*s-dx*.61,a,b)):
            d[name+part]=[x,0,0]
    return d
def hierarchy(rig):
    if rig=='R6':
        return {'Torso':'HumanoidRootPart',**{k:'Torso' for k in ['Head','Left Arm','Right Arm','Left Leg','Right Leg']}}
    d={'LowerTorso':'HumanoidRootPart','UpperTorso':'LowerTorso','Head':'UpperTorso'}
    for side in ('Left','Right'):
        for base,limb,tip in [('UpperTorso','Arm','Hand'),('LowerTorso','Leg','Foot')]:
            x=side+'Upper'+limb;y=side+'Lower'+limb
            d.update({x:base,y:x,side+tip:y})
    return d
def basis(part):
    if part in ('Torso','Head'):return np.array([[-1,0,0],[0,0,1],[0,1,0]])
    s=1 if part.startswith('Right') else -1
    return np.array([[0,0,s],[0,1,0],[-s,0,0]])
def transform(part,v,rig):
    B=basis(part) if rig=='R6' else np.eye(3)
    R=B.T@Rotation.from_euler('XYZ',v[:3],degrees=True).as_matrix()@B
    shift=B.T@np.array(v[3:] or [0]*3)
    return np.round(np.r_[shift,R.ravel()],7).tolist()
def export(output,name,rig,frames,markers):
    tree=E.Element('roblox',version='4')
    def put(node,typ,tag,text):
        E.SubElement(node,typ,name=tag).text=str(text)
    def item(parent,kind,label):
        node=E.SubElement(parent,'Item',{'class':kind});props=E.SubElement(node,'Properties')
        put(props,'string','Name',label)
        return node,props
    seq,props=item(tree,'KeyframeSequence',name+'_'+rig)
    put(props,'bool','Loop','false');put(props,'token','Priority',5)
    parents=hierarchy(rig)
    # Preserve all markers and all authored keys, including the last key.
    for i,d in enumerate(frames):
        frame,props=item(seq,'Keyframe','F'+str(i));put(props,'float','Time',i/60)
        for label,at in markers.items():
            if round(at*60)==i:
                _,pr=item(frame,'KeyframeMarker',label);put(pr,'string','Value',label)
        nodes={}
        for part in ['HumanoidRootPart',*parents]:
            node,pr=item(nodes[parents[part]] if part in parents else frame,'Pose',part)
            nodes[part]=node;put(pr,'float','Weight',int(part in parents))
            put(pr,'token','EasingStyle',0);put(pr,'token','EasingDirection',0)
            cf=E.SubElement(pr,'CoordinateFrame',name='CFrame')
            for tag,x in zip('X Y Z R00 R01 R02 R10 R11 R12 R20 R21 R22'.split(),transform(part,d[part],rig) if part in d else [0,0,0,1,0,0,0,1,0,0,0,1]):
                E.SubElement(cf,tag).text=str(x)
    E.ElementTree(tree).write(output,encoding='utf-8',xml_declaration=True)
def audit(frames,rig,measure):
    peaks={};warnings=[]
    for part in hierarchy(rig):
        r=Rotation.from_euler('XYZ',[f[part][:3] for f in frames],degrees=True)
        speed=np.rad2deg((r[:-1].inv()*r[1:]).magnitude())*60
        peak=float(speed.max())
        peaks[part]=[round(peak,2),int(speed.argmax())]
        if peak>1050:warnings.append(part+' inspect fast arc')
    drift=0
    for side,s in [('Right',1),('Left',-1)]:
        pts=[]
        for f in frames:
            if rig=='R15':
                a,b=measure.get('thigh',.822),measure.get('shin',.926)
                u=math.radians(f[side+'UpperLeg'][0]);v=u+math.radians(f[side+'LowerLeg'][0])
                pts.append([f['LowerTorso'][4]-a*cos(u)-b*cos(v),f['LowerTorso'][5]-a*sin(u)-b*sin(v)])
            else:
                R=Rotation.from_euler('XYZ',f['Torso'][:3],degrees=True)
                pts.append(R.apply(np.array(f[side+' Leg'][3:])+[s,-1,0])+f['Torso'][3:])
        drift=max(drift,float(np.max(np.linalg.norm(np.subtract(pts,pts[0]),axis=1))))
    if drift>.025:warnings.append('Check foot lock')
    return dict(maxPlantDrift=round(drift,7),peakDegreesPerSecondAndFrame=peaks,warnings=warnings)
def generate(out,name,rig,controls,style,markers,measure,grips=None):
    frames=[]
    for i in range(round(60*controls[-1][0])+1):
        t=i/60
        d=pose(sample(controls,t),rig,style,measure)
        if rig=='R15':
            for side,keys in (grips or {}).items():
                if keys[0][0]<=t<=keys[-1][0]:
                    v=sample(keys,t)
                    d[side+'UpperArm'],d[side+'LowerArm']=arm_ik(v[:3],v[3:],measure.get('upperArm',.728),measure.get('forearm',.76))
        frames.append(d)
    export(out/(rig+'.rbxmx'),name,rig,frames,markers)
    (out/(rig+'.json')).write_text(json.dumps(frames,default=float,separators=(',',':')),encoding='utf8')
    return audit(frames,rig,measure)
