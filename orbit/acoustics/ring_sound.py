"""Radiation at an impact location from the periodic hexahedral mesh."""
from field import *
import rim

class Retainer:
    def __init__(self,n=240):
        a=rim.modes(n)
        self.r=a['r'];self.h=a['h']
        live=a['frequency']<17880.
        self.f=f=a['frequency'][live]
        self.U=a['U'][...,live]
        W=a['anchor'][live]
        # Interface work per mode relative to total strain energy.
        # Modes with large motion at a bolt die away much faster.
        eta=.00086+.00043*(f/9630.)**2+.0161*W**.88
        self.tau=np.minimum(.079,1./(pi*f*eta))
        T=a['transfer'][:,live]
        direct=T[0]+.58*T[1]+.27*T[2]
        magnitude=np.sqrt(np.mean(abs(T)**2,axis=0))
        strength=magnitude**.82*(f/2700.)**.78/(1.+(f/7395.)**2.47)**.64
        self.sound=strength*np.exp(1j*np.angle(direct))
        self.bank={}
        for compressed in (0,1):
            for loss in (0,1):
                damp=self.tau*(.62 if compressed else 1.)*(.518 if loss else 1.)
                t=times(.166 if loss else .294)
                out=self.sound[:,None]*np.exp((-1./damp+2j*pi*f)[:,None]*t)
                fade=smooth(t/.000037)*smooth((t[-1]-t)/.005)
                self.bank[compressed,loss]=(out*1j).real*fade
    def force(self,p,n):
        a,r,h=self.U.shape[:3]
        x,y,z=p
        phi=((np.arctan2(x,z)-rim.phase0)/(2*pi)%1.)*a
        dr=sat((np.hypot(x,z)-self.r)/7.44)*(r-1)
        dy=sat(y/self.h)*(h-1)
        I=np.array([phi,dr,dy])
        base=np.minimum(np.floor(I).astype(int),[a-1,r-2,h-2])
        index=base+rim.corner
        index[:,0]%=a
        w=rim.trilinear(2*(I-base)-1.)[0]
        mode=self.U[tuple(index.T)]
        return np.asarray(n)@(w@mode.reshape(8,-1)).reshape(3,-1)
    def ping(self,m,t,g,p,n,tau,pulse,pressed=False,short=False):
        coeff=self.force(p,n)*pulse.modes(tau,self.f)
        w=coeff@self.bank[pressed,short]
        y=np.linalg.norm(w)
        model=w/(1.+(y/2.674)**1.4)**.279
        m.emit(t+tau*.44,model*g,p[0],p[2],near=.84)
if __name__=='__main__':
    r=Retainer()
    print('lifetimes milliseconds',np.round(r.tau*1000.,2))
    for angle in [0.,.378,1.371,-2.47]:
        n=np.array([np.sin(angle),.0,np.cos(angle)])
        for d in [4.2,15.2]:
            p=n*r.r+[0.,d,0.]
            a=r.force(p,n)
            print(angle,d,'peak and norm',np.round([abs(a@r.bank[0,0]).max(),np.linalg.norm(a@r.bank[0,0])],4))
