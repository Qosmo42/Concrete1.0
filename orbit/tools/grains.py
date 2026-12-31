"""Submillimetre spall. Short individual particle tracks in a sparse stream.
The larger pieces are solved separately. Below a chosen diameter the
collision model retains tool, base, gravity, drag, bounce and rolling loss,
and neglects collisions between dust particles. All grains are persistent.
"""
import numpy as np
class Grains:
    def __init__(self,c,die,floor=0,e=.353,slide=.712,drag=.00215,roll=1325,edge=193,x=0,z=0):
        self.job=c;self.die=die;self.floor=floor;self.edge=edge;self.e=e;self.slide=slide
        self.roll=roll;self.drag=drag;self.x=x;self.z=z
        self.packets=[]
    def add(self,t,xyz,v,size,tone=0,aspect=1):
        self.packets.append([t,*xyz,*v,size,tone,aspect])
    def spray(self,t,position,count,spread,speeds,sizes,tone=0,y=(-.3,.44),bias=(0,0),aspect=(.44,.97),delay=.009):
        u=self.job.u
        for i in range(count):
            a=u(0,2*np.pi);r=np.sqrt(u(.004,1.))*spread
            d=position+np.array([np.cos(a)*r,0.,np.sin(a)*r])
            size=sizes[0]+u()**2.1*(sizes[1]-sizes[0])
            speed=u(*speeds)*(size/sizes[0])**-.22
            w=a+u(-.85,.85)
            vel=np.array([np.cos(w)+bias[0],u(*y),np.sin(w)+bias[1]])*speed
            self.add(t+u()**2*delay,d,vel,size,tone,u(*aspect))
    def send(self):
        if not self.packets:return
        c=self.job;g=np.array(self.packets)
        m=len(g)
        p=g[:,1:4].copy();v=g[:,4:7].copy();r=g[:,7];dist=np.zeros(m)
        hz=180
        first=np.rint(hz*g[:,0]).astype('i')
        assert g[:,0].min()>=0
        last=round(c.t[-1]*hz)
        first=first.clip(0,last)
        length=np.ones(m,dtype='i')
        n=3;step=1/(n*hz)
        shape=np.sqrt(.26/np.maximum(r,.021))
        bounce=np.clip(self.e*c.u(.49,1.19,m),.01,.79)
        retention=self.slide*c.u(.79,1.14,m)
        entry=np.interp(first/hz,c.t,c.gap)
        p[:,1]=np.minimum(entry-r,np.maximum(self.floor+r,p[:,1]))
        paths=np.zeros((m,min(last+1,hz*3),4),dtype='f')
        paths[:,0,:3]=p
        live=np.ones(m,dtype=bool)
        for frame in range(first.min()+1,last+1):
            a=np.flatnonzero(live&(first<frame))
            if not len(a):continue
            x=p[a];u=v[a];radius=r[a]
            h0=frame-1
            for j in range(n):
                h=np.interp((h0+(j+1)/n)/hz,c.t,c.gap)
                old=x.copy()
                u/=1+step*self.drag*shape[a,None]*np.linalg.norm(u,axis=1,keepdims=True)
                u[:,1]-=9810.*step
                x+=step*u
                upper=(x[:,1]>h-radius)&(u[:,1]>0)&((x[:,0]-self.x)**2+(x[:,2]-self.z)**2<self.die**2)
                if upper.any():
                    x[upper,1]=h-radius[upper]
                    u[upper,1]*=-bounce[a[upper]]
                    u[upper,::2]*=retention[a[upper],None]
                q=x[:,0]**2+x[:,2]**2
                base=np.where((q<self.edge**2)&(old[:,1]>=self.floor-.081),self.floor,
                      np.where((q<201**2)&(old[:,1]>=-38.07),-38.,
                      np.where((q<209**2)&(old[:,1]>=-49.07),-49.,
                      np.where((abs(x[:,0])<465)&(abs(x[:,2]+12)<232),-61.25,-662))))
                contact=(x[:,1]<base+radius)&(u[:,1]<0)
                if contact.any():
                    b=a[contact];x[contact,1]=base[contact]+radius[contact]
                    u[contact,1]*=-bounce[b]
                    speed=np.linalg.norm(u[contact,::2],axis=1)
                    k=np.where(u[contact,1]<16,np.maximum(0.,1.-self.roll*step/(speed+1.e-6)),retention[b])
                    u[contact,::2]*=k[:,None]
                    u[contact,1]=np.where(u[contact,1]<16,0,u[contact,1])
                dist[a]+=np.linalg.norm(old-x,axis=1)
            p[a]=x;v[a]=u
            paths[a,length[a],:3]=x
            paths[a,length[a],3]=dist[a]
            length[a]+=1
            live[a[(np.linalg.norm(u,axis=1)<.01)| (x[:,1]<-223.) | (abs(x[:,0])>558.) | (abs(x[:,2])>446.) | (length[a]>=paths.shape[1])]]=False
        # Store the final position once. The angular travel for a chipped
        # fleck follows its integrated flight length.
        msk=np.arange(paths.shape[1])[None,:]<length[:,None]
        packed=paths[msk]
        c.meta['grainHz']=hz
        c.push('grainRange',np.c_[first,length,g[:,7:]].astype('f'))
        c.push('grainTrail',packed,False,[max(.008,float(np.max(abs(k)))/32760) for k in packed.T])
        print('spall',m,len(packed),'particles and samples',np.round(np.max(abs(packed),axis=0),3))
