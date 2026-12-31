from pastel import *
def volumes(f,p):
    x,y,z=(p-p.mean(axis=1,keepdims=True))[:,f].transpose(2,0,1,3)
    return (x*np.cross(y,z)).sum((1,2))/6
def estimate(name,detail=False):
    c,d,r,f,t,a=source(name)
    vol=volumes(f,a[0,:,:,:3])
    print(name,'shape',a.shape,'initial volume',round(vol.sum()))
    rows=[]
    for i in sorted(set(np.linspace(0,len(a)-1,10 if detail else 5).round().astype(int))):
        p=a[i,:,:,:3];w=volumes(f,p)
        x,y,z=p[:,f].transpose(2,0,1,3)
        area=.5*np.linalg.norm(np.cross(y-x,z-x),axis=2)
        rows.append([int(i),w.sum()/vol.sum(),np.min(w/vol),np.max(w/vol),p[:,:,1].min(),p[:,:,1].max(),np.max(np.linalg.norm(np.delete(p,1,axis=2),axis=2)),np.percentile(area,99.9)])
    print('          V      min     max  bottom  top    radius area99.9')
    for v in rows:print('%3d  '%v[0]+' '.join('%7.3f'%k for k in v[1:]))
    print('peak',np.round(t[:,2].max(),2),'max seal',t[:,10].max().round(6),'end',t[-1].round(4))
if __name__=='__main__':
    for name in sys.argv[1:]:estimate(name.strip('+'),name.startswith('+'))
