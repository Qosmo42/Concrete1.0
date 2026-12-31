from smarties import *
def trace(name):
 folder=BAKE/'dragee'/name
 d=pickle.loads((folder/'batch.pkl').read_bytes())
 q=np.loadtxt(folder/'load.dat')
 a=np.fromfile(folder/'motion.bin',dtype='f').reshape(len(q),-1,17)
 die=d['die']
 print(name, 'peak top support traces')
 stats=[]
 for i,(k,pattern,id) in enumerate(d['ids']):
    b=d['templates'][pattern]['pieces'][id]
    h=b['hull']*d['items'][k]['s']
    x=a[:,i]
    rot=Rotation.from_quat(x[:,3:7]).as_matrix()@x[:,7:16].reshape(-1,3,3).swapaxes(-2,-1)
    xyz=h@rot.swapaxes(-2,-1)+x[:,None,:3]
    below=xyz[:,:,1].min(1)
    top=xyz[:,:,1]-q[:,1,None];radius=die-np.linalg.norm(xyz[:,:,[0,2]],axis=2)
    upper=np.minimum(top,radius).max(1)
    depth=np.maximum(-below,upper);t=depth.argmax()
    stats.append((depth[t],i,t,b['skin'],x[t,16],below[t],upper[t],np.abs(radius[t]).min(),q[t,1]))
 for info in sorted(stats,reverse=True)[:6]:print(np.array(info).round(3))
if __name__=='__main__':
 for arg in sys.argv[1:]:trace(arg)
