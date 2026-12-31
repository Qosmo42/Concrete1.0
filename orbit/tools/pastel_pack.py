from pastel_check import *
def bake(name):
    c,d,rest,faces,t,a=source(name)
    begin=d['begin'];end=d['end']
    assert len(t)==end-begin+1
    ids=np.arange(0,len(t),d['sample'])
    if ids[-1]!=len(t)-1:ids=np.r_[ids,len(t)-1]
    assert len(ids)==len(a)
    c.meta.update(n=d['count'],tints=d['colors'],each=d['each'],row=d['rings'],cap=d['cap'],ring=d['nrim'],angle=d['phi'])
    c.F[begin:end+1]=gaussian_filter1d(t[:,2],.88)
    c.F[:begin+1]=0.
    patches=np.loadtxt(c.folder/'patches.dat').reshape(len(t),d['count'],-1)
    for i,field in enumerate(['body','slip','wax']):
        f=np.zeros_like(c.t);f[begin:end+1]=t[:,4+i]
        c.extra(**{field:f})
    if d.get('turn'):
        angle=d['angle']
        torque=np.zeros_like(c.t)
        torque[begin:end+1]=gaussian_filter1d(t[:,14],.72)*.001
        c.push('spin',angle.astype('f'))
        c.extra(torque=torque)
        c.work=np.cumsum(-np.diff(c.gap,prepend=c.top)*.5*(c.F+np.roll(c.F,1))*.001+
                         np.diff(angle,prepend=0)*.5*(torque+np.roll(torque,1)))
        print("shaft peak",np.max(abs(torque)),"Nm","work",np.sum(np.diff(angle,prepend=0)*torque))
    c.cue(c.contact,'交叠接触')
    c.cue(c.reached(.391),'软蜡铺展')
    c.cue(c.reached(.822),'边缘挤出')
    c.cue(c.release,'回程')
    v0=volumes(faces,a[0,:,:,:3])
    v1=volumes(faces,a[-1,:,:,:3])
    if (c.folder/'links.bin').exists():
        from pastel_light import carry
        carry(c,d,rest,faces,a)
        from pastel_marks import deposit
        deposit(c,d,rest,faces,a)
    from pastel_return import pack,flake
    pack(c,d)
    flake(c,d,a,c.t[ids+begin])
    c.push('ticks',c.t[ids+begin].astype('f'))
    c.push('pastel',a[:,:,:,:3],True,[.004,.00172,.004])
    c.push('stress',np.rint(np.clip(a[:,:,:,3]*49.,0.,255.)).astype('u1'),True)
    c.push('surface',faces.astype('<u2'))
    c.push('rest',rest[:,:3].astype('<f'))
    c.finish(dict(volume=v1.sum()/v0.sum(),peak=t[:,2].max(),solver=name,endSpeed=t[-1,11],meanJ=t[-1,12]))
if __name__=='__main__':
    bake(sys.argv[1])
