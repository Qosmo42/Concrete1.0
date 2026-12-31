"""Crossed oil pastels squeezed into a banded laminate. The points of the
outer skin are mass-carrying samples. No second independent shading mesh
or inferred velocity field is needed to track the ends of the rods."""
from process import *
import subprocess,os,pickle
from scipy.spatial import Delaunay
here=ROOT/'orbit/tools/encaustic'
def param(name,default):return float(os.getenv(name,default))
def stack(c,d):
    nr=d['nr'];L=d['length'];R=d['r'];h=d['pitch'];M=d['n']
    ns=round(L/h)+1
    spots=[];faces=[];body=[];offsets=[];names=[];turns=[]
    sz=round(2*pi*nr/4)*4
    # A circular quadrature with control volumes split at the midpoint
    # between the adjacent radii. Sum of quadrature weights is pi r² L.
    for j in range(nr+1):
        count=1 if j==0 else (round(2*pi*j/4)*4 if j!=nr else sz)
        a=np.arange(count)/count*2*pi
        s=R*j/nr
        area=pi*((min(j+.5,nr)/nr)**2-(max(j-.5,0)/nr)**2)*R**2
        spots.extend(np.c_[s*np.cos(a),s*np.sin(a),np.full(count,area/count)])
    section=np.array(spots);m=len(section)
    tri=Delaunay(section[:,:2]).simplices
    # Index just the surface as two complete ends and ordered outer rings.
    surface=np.concatenate((np.arange(m),(np.arange(1,ns-1)[:,None]*m+np.arange(m-sz,m)).ravel(),np.arange(m)+(ns-1)*m))
    k=m+sz*(ns-2)
    ring=np.arange(sz)
    for i in range(ns-1):
        p=m-sz+i*sz
        q=p+sz
        if i==ns-2:q+=m-sz
        a,b=ring+p,ring+q
        da,db=np.roll(a,-1),np.roll(b,-1)
        faces.extend(np.r_[np.c_[a,da,b],np.c_[b,da,db]])
    faces.extend(tri[:,[0,2,1]])
    faces.extend(tri+k)
    faces=np.array(faces)
    xx=(np.arange(M)-(M-1)/2)*(2*R+d['clear'])
    for z in range(d['layers']):
        for i,x in enumerate(xx):
            u=c.u
            # Variation in moulding length, colour cohesion and orientation.
            l=L+u(-2.781,2.521)*param('MOLD',1.)
            blade=np.linspace(-.5*l,.5*l,ns)+u(-.881,.881)*param('OFFSET',1.)
            q=np.tile(section,(ns,1))
            y=np.repeat(blade,m)
            vol=q[:,2]*l/(ns-1)
            vol[:m]*=.5;vol[-m:]*=.5
            q[:,2]=y
            # Mould bevels. Correct only the rim samples and conserve
            # each slice's assigned mass.
            for edge in (0,ns-1):
                a=slice((edge+1)*m-sz,(edge+1)*m)
                q[a,:2]*=.959
            roll=u(-.56,.56)
            cs=np.cos(roll);sn=np.sin(roll)
            q[:,:2]=q[:,:2]@[[cs,-sn],[sn,cs]]
            q[:,0]+=x+u(-.017,.017)
            q[:,1]+=(z+.5)*2*R+d['layer']*z
            phi=(1-z%2)*pi/2+d['bias']*(z-1)
            q=q@[[np.cos(phi),0,np.sin(phi)],[0,1,0],[-np.sin(phi),0,np.cos(phi)]]
            family=z*M+i
            color=int((M-i+(5,8,1)[z])%12)
            body.append(np.c_[q,vol,np.full(len(y),color),np.full(len(y),family)])
            offsets.append(surface+family*len(y));names.append(color);turns.append(phi)
    data=np.vstack(body)
    exposure=np.concatenate(offsets)
    d.update(rings=ns,cap=m,nrim=sz,count=len(names),each=len(surface),colors=names,phi=turns)
    network=set()
    def bond(i,j):network.add((min(i,j),max(i,j)))
    for i in range(ns):
        shift=i*m
        for a,b,e in tri:
            bond(shift+a,shift+b);bond(shift+b,shift+e);bond(shift+e,shift+a)
        if i<ns-1:
            for j in range(m):bond(shift+j,shift+m+j)
            for k in range(sz):
                a=(i+1)*m-sz+k
                b=(i+1)*m-sz+(k+1)%sz
                bond(a,b+m);bond(b,a+m)
    return data,exposure,faces,np.array(sorted(network))
def folder(name):return BAKE/'wax'/name
def run(name):
    path=folder(name);path.mkdir(exist_ok=True,parents=True)
    d=dict(step=param('GRID',2.31),nr=int(param('NR',3)),length=78.13,r=4.47,pitch=param('PITCH',1.48),clear=param('CLEAR',.18),layer=.0,bias=param('BIAS',.017),
           n=int(param('NUM',8)),layers=3,rad=param('DIE',61.76),sub=int(param('SUB',10)),grav=param('GRAV',3.87),
           bulk=param('BULK',23.),shear=param('MU',6.91),yielding=param('YIELD',.71),adhesion=param('PULL',.442),
           density=.000937,scale=param('SCALE',26903.),drag=param('DRAG',.962),visc=param('VISC',1.673),beta=param('SPIN',.997),
           friction=param('FRICTION',.087),mu=param('BOND',.371),spread=param('SPREAD',.883),judge=param('JUDGE',.26),
           floor=param('FACE',.061),gloss=param('GLOSS',.196),compact=param('DENSE',.342),sample=int(param('SAVE',5)))
    H=2*d['layers']*d['r']+(d['layers']-1)*d['layer']
    c=Job('crayons',81,H,down=param('DOWN',3.282),approach=.487,up=.926,hold=.277,pause=.427,clearance=24.13,fps=120)
    c.folder=path
    c.clamp_gap(param('END',5.41))
    # The interchangeable head can use a helix guide while closing.
    d['turn']=param('TURN',0.)
    d['turnStart']=param('ENGAGE',.176)
    d['turnEnd']=param('STOP',.951)
    d['angle']=d['turn']*smooth((c.progress-d['turnStart'])/(d['turnEnd']-d['turnStart']))
    body,show,idx,network=stack(c,d)
    d['begin']=lo=c.at(c.contact)
    d['end']=hi=min(c.n-1,c.at(c.release+param('RISE',.293)))
    c.meta.update(model='pastel',vertical=False,height=H,die=d['rad'])
    with open(path/'stock.in','w') as out:
        print(len(body),len(show),d['count'],hi-lo+1,c.fps,*[d[k] for k in ('sub','step','bulk','shear','yielding','adhesion','density','scale','grav','drag','visc','beta','friction','mu','rad','spread','judge','floor','gloss','compact','sample')],file=out)
        np.savetxt(out,body,fmt=['%.8f']*4+['%d']*2)
        np.savetxt(out,show,fmt='%d')
        np.savetxt(out,c.gap[lo:hi+1],fmt='%.9f')
        print(len(idx),file=out)
        np.savetxt(out,idx,fmt='%d')
        np.savetxt(out,d['angle'][lo:hi+1],fmt='%.11f')
        print(len(network),file=out)
        np.savetxt(out,network,fmt='%d')
    print(name,len(body),len(show),d['layers'],'layers',body[:,3].sum(),'mm³')
    pickle.dump((c,d,body[show],idx),open(path/'input.pkl','wb'))
    exe=BAKE/'bin/pastel'
    if not exe.exists() or any(f.stat().st_mtime>exe.stat().st_mtime for f in [*(here.glob('*')),here.parent/'confect/gel.h']):
        subprocess.run(['clang++','-std=c++20','-O3','-mcpu=native','-ffp-contract=fast',str(here/'stock.cpp'),'-o',str(exe)],check=True)
    subprocess.run([str(exe),str(path)],check=True)
def source(name):
    path=folder(name)
    c,d,rest,idx=pickle.load(open(path/'input.pkl','rb'))
    line=np.loadtxt(path/'stack.dat',ndmin=2)
    n=4*d['count']*d['each']
    size=(path/'skin.bin').stat().st_size//(4*n)
    a=np.memmap(path/'skin.bin','f',mode='r',shape=(size,d['count'],d['each'],4))
    return c,d,rest,idx,line,a
if __name__=='__main__':
    for token in sys.argv[1:] or ['base']:run(token)
