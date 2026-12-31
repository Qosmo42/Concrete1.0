"""Sample short, physical unloading branches at measured states of the stack."""
from blocks_pack import *
import concurrent.futures as co
import time
def indices(c,tag):
    a,b=results(c,tag)
    j=c.at(c.contact);k=c.at(c.bottom)
    slopes=abs(np.gradient(gaussian_filter1d(a[:,1],4)))
    dist=np.abs(np.gradient(c.gap))
    shear=np.abs(np.gradient(gaussian_filter1d(a[:,6],2)))
    arclen=np.cumsum((dist+.00324*slopes+.38*shear+.012)[j:k+1])
    t=np.linspace(arclen[0],arclen[-1],91)
    return np.unique(np.r_[j+7,j+29,j+60,j+np.searchsorted(arclen,t[1:]),k])
def study(c,tag):
    frames=indices(c,tag)
    root=c.folder/'branches'
    root.mkdir(exist_ok=True)
    branch=root/('follow'+tag)
    reference=name(c,tag).with_suffix('.txt')
    branch.with_suffix('.txt').write_bytes(reference.read_bytes())
    plan=branch.with_suffix('.idx')
    np.savetxt(plan,frames,fmt='%d')
    start=reference.read_text().splitlines()
    N=2*len(c.rows);step=9+N*21
    a,b=results(c,tag)
    binary=str(BAKE/'bin'/'tower')
    s0=time.monotonic()
    dt=np.arange(99)/c.fps
    speed=.137
    profile=speed*1000*np.where(dt<.007,.5*dt**2/.007,dt-.0035)
    def exec_one(j):
        f=root/(tag+str(j))
        state=Path(str(branch)+'.'+str(j)+'.state')
        target=f.with_suffix('.npz')
        if target.is_file() and target.stat().st_mtime>name(c,tag).with_suffix('.bin').stat().st_mtime:
            state.unlink()
            return j
        top=c.gap[j]
        limit=min(len(dt),15+int(a[j,1]*(.000294 if c.tower else .000472)*c.fps/(speed*1000))+9)
        m=limit+j
        text=start[:1+N+j+1]+[str(top+h) for h in profile[1:limit]]
        text[0]='%d %d %d %g'%(N,len(text)-N-1,c.fps,c.die)
        f.with_suffix('.txt').write_text('\n'.join(text)+'\n')
        opts=dict(os.environ,FROM_CHECKPOINT=str(state))
        with f.with_suffix('.log').open('wb') as fd:
            out=subprocess.run([binary,str(f)],env=opts,stdout=fd,stderr=fd)
        if out.returncode:
            raise ArithmeticError(('Unstable branch',tag,j))
        data=np.fromfile(f.with_suffix('.bin'),'<f8',offset=(j+1)*8*step).reshape(-1,step)
        poses=data[:,9:].reshape(-1,N,21)
        assert len(data)==limit-1
        np.savez_compressed(target,force=np.r_[a[j,1],data[:,1]],d=profile[:limit],
            pose=np.concatenate((b[j:j+1,:,:12],poses[:,:,:12])),peak=data[:,3])
        for extension in ('.bin','.hits','.txt'):
            f.with_suffix(extension).unlink()
        state.unlink()
        return j
    with co.ThreadPoolExecutor(max_workers=2) as pool,branch.with_suffix('.log').open('wb') as log:
        master=subprocess.Popen([binary,str(branch)],env=dict(os.environ,UNLOAD_AT=str(plan),STOP=str(frames[-1]+1)),stdout=log,stderr=log)
        futures=[]
        for k,j in enumerate(frames):
            fn=Path(str(branch)+'.'+str(j)+'.state')
            while not fn.exists():
                if master.poll()!=None:
                    assert fn.is_file(),('Stopped at',j)
                    break
                time.sleep(.18)
            if not k or k%10==9:
                print('%3d/%d'%(k+1,len(frames)),j,'load',round(a[j,1],1),'elapsed',round(time.monotonic()-s0,1),flush=True)
            futures.append(pool.submit(exec_one,j))
        assert master.wait()==0
        same=np.memmap(branch.with_suffix('.bin'),'<f8',mode='r').reshape(-1,step)
        print('trace difference',np.max(abs(same[:,:9]-a[:len(same)])),flush=True)
        assert np.max(abs(same[:,:9]-a[:len(same)]))<.0001
        for f in futures:f.result()
    print('done',c.key,time.monotonic()-s0,flush=True)
if __name__=='__main__':
    for key in sys.argv[1:]:
        tag=key[:-2]
        study(job(int(key[-2:]),tag),tag)
