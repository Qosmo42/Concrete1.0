"""Drilled polyester bowling ball, with material layers and a staged split.
The force before the fall is a Hertz/yield approximation. The primary
fracture tree, directions and release impulses are art directed. All separated
pieces use rigid-body dynamics, with the same surface and drill holes used
for both the unbroken ball and the debris."""
from cluster import *
from splinters import cast
from bowl_split import fracture_tree
import casting,flare

def compress(y,r):
    # Localized contact patch with C1 blend into the unaffected surface.
    w=1.9
    d=np.abs(y)-(r-w)
    return np.sign(y)*(abs(y)-np.where(d<0,0,np.where(d<2*w,d*d/(4*w),d-w)))
class Resin(Node):
    def setup(self,shape):return Resin(shape)
    def prepare(self,c):
        r,cap=c.meta['radius'],c.meta['cap']
        original,code=read(self.shape)
        good=np.linalg.norm(np.cross(original[:,1]-original[:,0],original[:,2]-original[:,0]),axis=1)>1e-7
        original=original[good];code=code[good]
        self.tri=original.copy()
        self.tri[:,:,1]=compress(original[:,:,1],cap)
        n=np.repeat(orient(self.tri)[:,None,:],3,axis=1)
        shell=code==1
        cur=original[shell].copy()
        u=unit(cur)
        dy=clamp((cap+1.9-abs(cur[:,:,1]))/3.8)
        u[:,:,[0,2]]*=dy[:,:,None]
        n[shell]=unit(u)
        for i,hole in enumerate(c.meta['holes']):
            select=code==2+i
            if not select.any():continue
            g=original[select]
            a=np.array(hole['a'])
            d=np.sum(a*g,axis=2)
            rad=unit(a*d[:,:,None]-g)
            bevel=np.clip((d-hole['lip']+.83)*1.2,0,1.3)
            lip=unit(rad+a*bevel[:,:,None])
            n[select]=np.where((d>hole['bottom']+1.08)[:,:,None],lip,n[select])
        self.normals=n
        self.fields={'rest':original/r,'region':np.repeat(code.astype('u1'),3)}
def position(ang,up):
    return [np.sin(ang)*np.cos(up),np.sin(up),np.cos(ang)*np.cos(up)]

def carve(c):
    R=c.meta['radius'];full=M.sphere(R,212).as_original(1)
    side=1 if c.seed==52 else -1
    holes=[]
    for i,(yaw,pitch,r,depth) in enumerate([(-.568,.425,11.42,47.6),(-.257,.451,11.72,49.7),(-.407,-.383,13.82,65.9)]):
        axis=position(yaw*side,pitch)
        lip=np.sqrt(R**2-r**2)
        bottom=lip-depth
        profile=[(0.,bottom),(r-1.18,bottom),(r-.401,bottom+.213),(r,bottom+1.14),(r,lip-.82),
             (r+.026,lip-.583),(r+.157,lip-.357),(r+.314,lip-.172),(r+.648,lip-.012),(r+2.34,lip+.41),(r+3.,lip+10.),(0,lip+10.)]
        bore=lathe(profile,axis,segments=88,code=i+2)
        full=full-bore
        holes.append(dict(a=axis,r=r,bottom=bottom,lip=lip))
    c.meta['holes']=holes
    r=Resin(full)
    r.density=1276;r.shrink=.955
    r.mix=dict(e=.153,mu=.52)
    return r

def make(seed=52,cache=False,mode_source=False):
    wide=seed==52
    variant='cast'
    preset=flare.configure(seed)
    R=107.78
    c=Job('bowling',seed,R*2,approach=.56,down=(preset['down'] if preset else 2.45 if wide else 2.897),hold=.274,up=.945,pause=.61,fps=300,clearance=29.7)
    t=c.t;rng=c.rng;u=c.u
    start=t[c.at(1.516 if wide else 1.693)]
    shear=5.76 if wide else 6.51
    cap=R-.5*shear
    die=preset['die'] if preset else 117.3 if wide else 89.6
    offset=0 if wide else 22.9
    casting.setting(c,die)
    if preset:
        c.settings.update({k:preset[k] for k in ('height','drag','tumble')})
        if preset.get('rod'):
            c.dies=flare.tooling(die,preset['rod'])
            c.meta['rod']=preset['rod']
    lower=c.settings['height']
    c.meta.update(variant=variant,model='fracture',die=die,offset=offset,radius=R,cap=cap,start=start,wide=wide,height=c.h)
    flare.stroke(c,start,cap,lower)
    squeeze=np.minimum(shear,np.maximum(0.,2*R-c.gap))
    intact=4./3.*2357.*np.sqrt(R)*(squeeze*.5)**1.5
    for i,s in enumerate([.318,.603,.713,.853,.945]):
        h=c.contact+s*(start-c.contact)
        a=u(.036,.109)
        intact*=1.-a*np.exp(-np.maximum(t-h,0)/.059)*(t>=h)
        c.event(h,'crazing',-34.+i*13.,u(-15,22),.29+s*.394)
    c.F=2.16e5*(1.-np.exp(-intact/2.16e5))
    c.F*=np.exp(-np.maximum(0,t-start)/.0058)
    w=Debris(c,seal=True,die=die,x=offset,iterations=13,substeps=5,scale=214,hz=531,allowed=.0061,prediction=.194,ccdSteps=3,soft=1.38,
             density=1276,drag=c.settings['drag'],tumble=c.settings['tumble'],bedFriction=.61,bedBounce=.092,e=.179,minDv=59.,mu=.542,
             dies=c.dies,tallDie=True,fullRig=True,listen=True,skin=float(os.getenv('SKIN','.037')),
             settle=c.at(start)+round(c.fps*(.921 if wide else .898)),
             resting=(dict(natural=162,drag=34.,tumble=59.,limit=.448) if wide else
                      dict(natural=184,drag=13.,tumble=27.,limit=.216)))
    if preset:
        w.options.update(bedFriction=preset['floor'])
        w.options['resting'].update(untilClear=True)
    origin=np.array([0.,cap,0.])
    r=fracture_tree(c,carve(c))
    casting.retime(c,r)
    casting.weigh(c,r)
    preload=c.F[:c.at(start)+1]
    work=-np.trapz(preload,c.gap[:len(preload)])*.001
    casting.balance(c,r,work,c.settings['kick'])
    if preset:flare.energy(r,preset,work)
    if mode_source:
        for i,o in enumerate(r.nodes()):o.body_index=i
        return c,r
    casting.emit(c,w,r,origin,start-.004)
    print('Compound',len(list(r.nodes())),len(list(r.leaves())),r.amount,'triangles',w.points//3,flush=True)
    c.cue(start-.209,'孔边开裂',.18);c.cue(start,'沿缝分离',.47)
    c.cue(start+(.303 if wide else .385),'碎块翻倒',.45);c.cue(c.bottom,'压头到底');c.cue(c.release,'回程')
    w.solve(not cache);r.inherit(w,origin)
    if os.getenv('FAST'):
        print('Trial',len(w.bodies),len(w.impacts));return
    if not os.getenv('RAW'):
        casting.project(c,w)
        casting.finish(c,w)
    for i,o in enumerate(r.nodes()):
        if o.split_at is None:continue
        k=c.at(o.split_at);pos=w.motion[k-1,o.body_index,:3]
        size=(o.amount/r.amount)**.45
        c.event(o.split_at,'cleave',pos[0],pos[2],1. if i==0 else size*u(.51,.922),mass=o.mass,seq=i,joules=o.release,cut=o.cutID,mode=o.mode)
        # Once the load-bearing path has failed only genuine die contacts
        # contribute to the residual load. A falling piece has no way to
        # transmit the force of its secondary fracture to the ram.
    for t0,b,j,E,x,y,z,v in w.impacts:
        if E<.00003 or abs(x)>435 or y< -72:continue
        c.event(t0,'land',x,z,float(min(1.,.283*(E/.021)**.293)),size=float(w.bodies[int(b)]['extent']),body=int(b),energy=E,speed=v,base=int(j))
    c.F+=np.minimum(28843,gaussian_filter1d(w.reaction,1.23))
    c.F*=1-smooth((c.t-c.release)/.036)
    c.extra(reaction=w.reaction)
    cast(c,w,r);w.send()
    stats=w.stats
    checks=r.align_gap(w,c)
    stats.update(maxBedOverlapMM=float(max(p[1] for p in checks)),maxDieOverlapMM=float(max(p[2] for p in checks)),bodyCheck=checks)
    ends=np.array([w.motion[-1,x.body_index,:3] for x in r.leaves()])
    print('locations X Y Z',np.round(ends[:6],1))
    print('support check',stats['maxBedOverlapMM'],stats['maxDieOverlapMM'])
    c.finish(stats)
if __name__=='__main__':
    for k in sys.argv[1:] or ['52','61']:make(int(k.strip('+')),k.startswith('+'))
