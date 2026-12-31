"""Pack stackless local triangle trees for a moving set of polished solids."""
from archive import *
import subprocess
def tree(vertices):
    src=ROOT/'orbit/tools/polish/shard_tree.cpp'
    bin=BAKE/'bin/shard_tree'
    if not bin.exists() or bin.stat().st_mtime<max(src.stat().st_mtime,src.with_name('visibility.cpp').stat().st_mtime):
        subprocess.run(['clang++','-std=c++20','-mcpu=native','-ffp-contract=fast','-O3','-Wall','-Wextra',src,'-o',bin],check=True)
    N=len(vertices)
    seq=[np.array([N],'i').tobytes()]
    n=0
    for chunk in vertices:
        assert len(chunk)%3==0
        seq.extend([np.array([len(chunk)//3],'i').tobytes(),np.c_[chunk,np.zeros(len(chunk))].astype('f').tobytes()])
        n+=len(chunk)//3
    r=subprocess.run([bin],input=b''.join(seq),stdout=subprocess.PIPE,check=True)
    roots=np.frombuffer(r.stdout,'i',count=N+1)
    order=np.frombuffer(r.stdout,'i',count=n,offset=(N+1)*4)
    nodes=np.frombuffer(r.stdout,'f',offset=(N+1+n)*4).reshape(-1,2,4)
    assert roots[-1]==len(nodes) and roots[0]==0 and np.array_equal(np.sort(order),np.arange(n))
    a=nodes[:,0];b=nodes[:,1]
    assert np.all(a[:,:3]<=b[:,:3]) and b[:,3].max()<=7
    assert b[:,3].sum()==n
    print('secondary reflection',len(nodes),'nodes',len(order),'triangles')
    return roots,order,nodes
def supply(w,pieces):
    roots,order,nodes=tree(w.vertex)
    c=w.w
    c.push('facetBox',nodes);c.push('facetOrder',order)
    c.push('facetRoot',roots)
    c.push('facetOrigin',np.array([p.x for p in pieces],'f'))
    c.meta['optical']=True
