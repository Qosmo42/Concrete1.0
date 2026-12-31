"""Orbit-aware version of the modal tube. Keep the original bore and metal
spectra, without reusing any soundtrack or recorded source."""
from field import *
sys.path.insert(0,str(ROOT/'optical/audio'))
from copper import Tube

class SpatialTube(Tube):
    def __init__(self,src,data,field):
        super().__init__(src,data)
        self.field=field
    def stick(self,bus,t,p,level,duration,base,pressure):
        # Broader zones slide at the flat ends. Their stronger damping
        # and staggered slips soften the unloaded, whistling wall mode.
        super().stick(bus,t,p,level*.678,duration*1.076,base*.904,pressure)
    def blank(self):
        return np.zeros((self.n,3))
    def place(self,bus,t,wave,pan=0,z=0):
        # Rotate the contact on the original center line into stage space.
        depth=z if abs(z)>.05 else -61*pan
        if len(wave)==self.n and z==0:
            # The split between driven wall and bore is narrow-band.
            # Reduce high tonal lock under pressure, retain the wider
            # structure of the scraping and the two moving ends.
            from anneal import absorb
            wave=absorb(wave,self.t,self.contact)
        self.field.emit(t,wave,np.clip(116*pan,-85,85),depth,bus=bus)

def bake(folder,key):
    src=json.loads((folder/'track.json').read_text())
    data=json.loads((folder/'physics.json').read_text())
    s=Field(key,src)
    tube=SpatialTube(src,data,s)
    s.direct=tube.synthesize()
    s.direct*=smooth((s.t-s.contact)/.00017)[:,None]
    from anneal import wallSlip
    # Keep the initial open ring. Reduce the old sustained narrow
    # screech once the opening is small and the tube is heavily pinned.
    q=1.-.491*smooth((s.t-s.contact-.061)/.34)*smooth((s.release-s.t)/.17)
    s.direct*=q[:,None]
    wallSlip(s,tube)
    s.finish(.671,-18.42)

if __name__=='__main__':bake(ROOT/'proof/optical/copper','copper-52')
