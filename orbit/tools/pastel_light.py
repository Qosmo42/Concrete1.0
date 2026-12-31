from pastel import *
tones=[0xce3239,0xed5b19,0xd6841a,0xf3d818,0x97b832,0x19885c,0x0c8e82,0x269cdc,0x214eb9,0x55389c,0x9e3093,0xdd2656]
rgb=np.array([[(v>>j)&255 for j in (16,8,0)]for v in tones])/255.
palette=np.where(rgb<.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
def index(d,f):
    return (f[None]+np.arange(d['count'])[:,None,None]*d['each']).reshape(-1,3)
def expose(name):
    c,d,rest,f,t,a=source(name)
    assert len(t)==d['end']-d['begin']+1
    faces=index(d,f)
    material=rest[:,5].astype('i')
    pigment=palette[d['colors']]
    folder=c.folder
    with (folder/'pigment.in').open('wb') as out:
        np.array([len(rest),len(a),len(faces)],'<i4').tofile(out)
        faces.astype('<i4').tofile(out)
        np.array([len(pigment)],'<i4').tofile(out)
        np.c_[pigment,np.zeros(len(pigment))].astype('f').tofile(out)
        material.tofile(out)
    exe=BAKE/'bin/wax_color'
    if not exe.exists() or any(f.stat().st_mtime>exe.stat().st_mtime for f in [here/'color.cpp',here.parent/'polish/visibility.cpp']):
        subprocess.run(['clang++','-std=c++20','-O3','-mcpu=native','-ffp-contract=fast',str(here/'color.cpp'),'-o',str(exe)],check=True)
    subprocess.run([str(exe),*[str(folder/p) for p in ['pigment.in','skin.bin','rays.bin','links.bin']],os.getenv('RAYS','47'),os.getenv('JOBS','7')],check=True)
def carry(c,d,rest,f,a):
    faces=index(d,f)
    radiance=np.memmap(c.folder/'rays.bin','u1',mode='r',shape=a.shape)
    radiance=np.rint(gaussian_filter1d(radiance.astype('f'),.523,axis=0)).astype('u1')
    hits=np.memmap(c.folder/'links.bin','f',mode='r',shape=(len(a),len(rest),4))
    palette_id=np.array(d['colors'])[rest[:,5].astype(int)]
    colors=palette[palette_id]
    v=a.reshape(len(a),len(rest),4)
    rubbed=np.zeros_like(colors)
    alpha=np.zeros(len(rest))
    wash=np.zeros_like(hits,dtype='u1')
    printed=np.zeros((len(a),len(rest)),dtype='u1')
    polish=np.zeros(len(rest))
    for step in range(1,len(a)):
        hit=hits[step]
        i=np.where((hit[:,0]>=0)&(hit[:,3]<.144))[0]
        k,u,w,gap=hit[i].T
        m,n,r=faces[k.astype(int)].T
        delta=v[step,:,:3]-v[step-1,:,:3]
        speed=np.linalg.norm(delta[i]-(1-u-w)[:,None]*delta[m]-u[:,None]*delta[n]-w[:,None]*delta[r],axis=1)
        depth=1.-smooth((gap-.007)/.121)
        coating=(.00083+.313*np.minimum(1.,speed))*(1.-np.exp(-.92*v[step,i,3]-.62*v[step,m,3]))*depth
        rubbed[i]*=(1.-coating)[:,None]
        rubbed[i]+=colors[m]*coating[:,None]
        alpha[i]+=(1.-alpha[i])*coating
        wash[step,:,:3]=np.rint(np.sqrt(clamp(rubbed))*255.)
        wash[step,:,3]=np.rint(clamp(alpha)*255.)
        # Burnishing on steel. Track slip in the frame of each tool.
        frame=min(d['end'],d['begin']+step*d['sample'])
        spin=d.get('angle',np.zeros(c.n))
        x,y,z=v[step,:,:3].T
        high=(y>c.gap[frame]-.131)&(x*x+z*z<d['rad']**2)
        low=y<.119
        if high.any():
            angle=spin[frame]-spin[max(0,frame-d['sample'])]
            delta[high,0]-=z[high]*angle
            delta[high,2]+=x[high]*angle
        polished=(low|high)*(.024+.281*np.hypot(delta[:,0],delta[:,2]))*clamp(v[step,:,3]*2.61)
        polish+=polished
        printed[step]=np.rint(255.*(1.-np.exp(-polish)))
    print('transfers',np.sum(alpha>.09),'pressed',np.sum(polish>.52),'occlusion',radiance[0,:,:,:3].mean().round(1))
    c.push('bounce',radiance,True)
    c.push('coat',wash,True)
    c.push('print',printed,True)
if __name__=='__main__':
    for n in sys.argv[1:]:expose(n)
