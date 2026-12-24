import sys,os,pickle,time
from methods import *
from panel import panel,win,LAST
from multiprocessing import Pool
D='out/'; os.makedirs(D,exist_ok=True)
def job(a):
    k,S,v=a; F={}; bad={}
    for T in (2,3,4):
        n=min(12*(T+1),len(v)); P=[];A=[];O=[]
        for o in range(12*T-1,n-1):      # last month known = index o (December of the year before, then each later month)
            s=v[:o+1]; h=n-o-1; row=[]
            for m,f in M.items():
                try:
                    p=np.asarray(f(s,h),float)
                    if not np.isfinite(p).all(): raise ValueError
                except Exception: p=rule(s,h,0); bad[m]=bad.get(m,0)+1
                row.append(p)
            P.append(np.array(row)); A.append(v[o+1:n]); O+=[o]*h
        F[T]=(np.hstack(P).astype('float32'),np.hstack(A),np.array(O))
    return k,S,F,bad
def go(name,jobs):
    if os.path.exists(D+name+'.pkl'): return
    for i in range(0,len(jobs),30): go1(f'{name}_c{i:03d}',jobs[i:i+30])
def go1(name,jobs):
    f=D+name+'.pkl'
    if os.path.exists(f): return
    t=time.time()
    with Pool(2) as p: r=list(p.imap_unordered(job,jobs,chunksize=4))
    pickle.dump(r,open(f,'wb')); print(name,len(r),round(time.time()-t),'s',flush=True)
if __name__=='__main__':
    P=panel(); which=sys.argv[1]
    if which=='main':
        for g in('airport','chicago','border','cta','elec'):
            for S in(2022,2015):
                J=[(k,S,win(s,g,S)) for k,s in P.items() if k[0]==g]; J=[j for j in J if j[2] is not None]
                if J: go(f'main_{g}_{S}',J)
    else:
        r=np.random.default_rng(1)
        for S in range(2014,1995,-1):
            for g in('airport','border','cta'):
                J=[(k,S,win(s,g,S)) for k,s in P.items() if k[0]==g]; J=[j for j in J if j[2] is not None]
                if len(J)>50: J=[J[i] for i in r.choice(len(J),50,replace=False)]
                if J: go(f'time_{g}_{S}',J)
