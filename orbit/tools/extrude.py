"""A pressure-driven confection press. APIC transfer with a corotational
elastoplastic stress, strain softening and a rate-sensitive final flow."""
from process import *
import os,subprocess,pickle
BIN=BAKE/'bin/pour'
HERE=ROOT/'orbit/tools/confect'
def param(name,val):return float(os.getenv(name,val))
def params(seed):
    proof=seed==0;gummy=seed==52
    sub=int(param('SUB',30))
    die=param('DIE',19.4 if proof else 41.21)
    plate=param('PLATE',49.0 if proof else 67.3)
    length=param('LAND',9.24 if proof else 11.64)
    hole=param('HOLE',6.48 if proof else (6.219 if gummy else 4.176))
    ports=[[0.,0.,hole]]
    if not proof:
        for N,R,offset in ([(6,26.,.05)] if gummy else [(6,14.61,.31),(12,29.11,.05)]):
            for j in range(N):
                a=2*pi*j/N+offset
                ports.append([R*np.sin(a),R*np.cos(a),hole])
    return dict(die=die,plate=plate,length=length,ports=ports,step=param('GRID',3.12),
                fps=120,sub=sub,pitch=param('PITCH',1.921),
                bulk=param('BULK',.113),shear=param('MU',.0214),yielding=param('YIELD',.00271),
                cohesion=param('TENSION',.00194),visc=param('VISC',1137.),density=.001194,scale=param('SCALE',6.8),
                beta=param('SPIN',.994),gravity=param('GRAV',9810.),relax=param('RELAX',1.8),
                rough=param('WALL',.089),friction=param('FLOOR',.423),grip=param('MOUNT',.224),lub=param('LUB',.048))
def layers(op,small):
    pitch=op['pitch'];r=op['die'];h=op['plate'];height=26.7 if small else 48.02
    n=int(round(2*r/pitch));m=int(round(height/pitch))
    x=(np.arange(n)+.5)*2*r/n-r
    y=(np.arange(m)+.5)*height/m+h
    a,b,c=np.meshgrid(x,y,x)
    idx=a*a+c*c<r*r
    p=np.c_[a[idx],b[idx],c[idx]]
    volume=pi*r*r*height/len(p)
    labels=np.minimum(6,(p[:,1]-h)/height*7).astype(int)
    return np.c_[p,np.full(len(p),volume),labels,labels],height
def folder(seed):return BAKE/'gummy'/os.environ.get('TEST',str(seed))
def run(seed):
    op=params(seed);path=folder(seed);path.mkdir(exist_ok=True,parents=True)
    if seed==52:
        from bears import fill
        body,H=fill(op,path)
    else:body,H=layers(op,seed==0)
    fps=op['fps'];base=op['plate']
    c=Job('gummy',seed,H+base,approach=.49,down=param('DOWN',1.46 if seed==0 else 4.271),clearance=16.21,hold=.31,pause=.48,up=1.,fps=fps)
    c.folder=path;c.clamp_gap(base+param('END',4.37 if seed==0 else 6.22))
    start=c.at(c.contact)
    g=c.gap[start:start+int(param('FRAMES',c.n))]
    with open(path/'gummy.in','w') as out:
        print(len(body),len(op['ports']),len(g),fps,op['sub'],op['step'],*[op[n] for n in ('bulk','shear','yielding','cohesion','visc','density','scale','beta','gravity','relax')],file=out)
        print(*[op[n] for n in ('die','plate','length','rough','friction','grip','lub')],file=out)
        np.savetxt(out,op['ports'],fmt='%.10f')
        np.savetxt(out,body,fmt=['%.7f']*4+['%d']*2)
        np.savetxt(out,g,fmt='%.11f')
    print('Volume',body[:,3].sum(),'load height',H,'frames',len(g))
    pickle.dump((c,op,body),open(path/'job.pkl','wb'))
    if not BIN.exists() or any((HERE/k).stat().st_mtime>BIN.stat().st_mtime for k in ('gel.h','draw.cpp')):
        subprocess.run(['clang++','-std=c++20','-O3','-ffp-contract=fast','-mcpu=native',str(HERE/'draw.cpp'),'-o',str(BIN)],check=True)
    subprocess.run([str(BIN),str(path)],check=True)
if __name__=='__main__':
    for s in sys.argv[1:] or ['0']:run(int(s))
