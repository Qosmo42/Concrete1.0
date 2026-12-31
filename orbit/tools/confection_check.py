from extrude import *
import cv2
def load(path):
    d=BAKE/'gummy'/path
    c,m,p=pickle.load(open(d/'job.pkl','rb'))
    track=np.loadtxt(d/'head.dat',ndmin=2)
    mat=np.fromfile(d/'gel.bin',dtype='f',count=len(track)*len(p)*5)
    return c,m,p,track,mat.reshape(len(track),len(p),5)
def study(names,frames,sz=331):
    results=[]
    for name in names:
        c,m,p,f,a=load(name)
        print(name,len(p),len(f),'peak',np.max(f[:,2]).round(2),'load',f[-1,8]/p[:,3].sum(),
              'limits',a[:,:,:3].min((0,1)).round(2),a[:,:,:3].max((0,1)).round(2))
        col=np.array([[48,46,235],[28,136,253],[24,218,248],[77,203,133],[212,189,5],[239,109,34],[205,65,132]])
        scale=sz/(c.h+10.0)
        def project(x,y):return (round(sz/2+scale*x),round(sz-14-scale*y))
        images=[]
        for t in frames:
            z=min(t,len(a)-1);q=a[z]
            img=np.full((sz,sz,3),36,np.uint8)
            for y in [m['plate'],m['plate']-m['length'],f[z,1]]:
                cv2.line(img,project(-m['die'],y),project(m['die'],y),(162,162,162),1)
            for k in np.argsort(q[:,2]):
                x,y,d=q[k,:3]
                cv2.circle(img,project(x,y),max(1,round(scale*m['pitch']*.72)),tuple(map(int,col[int(p[k,4])%7]*max(.43,min(1.,.7+.31*d/m['die'])))),-1,cv2.LINE_AA)
            images.append(img)
        results.append(np.concatenate(images,axis=1))
    cv2.imwrite(str(BAKE/'studies'/('flow-'+names[-1]+'.png')),np.vstack(results))
if __name__=='__main__':
    args=sys.argv[1:]
    study(args[:-1],list(map(int,args[-1].split(','))),int(os.getenv('SZ','316')))
