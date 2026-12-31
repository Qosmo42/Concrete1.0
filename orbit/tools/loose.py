"""Onset of individual ballistic trajectories outside the compression zone."""
import numpy as np
def tower(c,b):
    r=np.hypot(b[:,:,0],b[:,:,2])
    speed=np.linalg.norm(b[:,:,15:18],axis=2)
    spin=np.linalg.norm(b[:,:,18:],axis=2)
    ranges=[]
    for i in np.nonzero(r.max(0)>c.die-1.)[0]:
        j=np.argmax(r[:,i]>c.die-1.)
        active=(speed[:,i]>.014)|(spin[:,i]>.0034)
        fast=np.flatnonzero((speed[:,i]>.128)&(np.arange(len(r))<j+14))
        if not len(fast):continue
        k=int(fast[-1])
        while k>1 and speed[k-1,i]>.067:k-=1
        # Never allow one side of an unparted mould to escape its other
        # half. It must be torn or the pair must have the same onset.
        pair=i^1
        if b[k,i,11]<.97:
            if r[-1,pair]<c.die-1.:
                torn=np.flatnonzero(b[k:,i,11]>.99)
                if not len(torn):continue
                k+=torn[0]
        end=min(len(r)-1,int(np.flatnonzero(active)[-1])+int(c.fps*.188))
        if end>k:ranges.append([int(i),k,end])
    for index,start,end in ranges:
        if b[start,index,11]>.99:continue
        pair=next((p for p in ranges if p[0]==index^1),None)
        if not pair:continue
        own=next(p for p in ranges if p[0]==index)
        pair[1]=own[1]=min(start,pair[1])
        pair[2]=own[2]=max(end,pair[2])
    return [[i,float(c.t[k]),float(c.t[j])] for i,k,j in ranges]
