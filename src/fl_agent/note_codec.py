"""FL native 24-byte notes; retain opaque bytes for lossless read/write round trips."""
import struct

def decode(raw):
    if not isinstance(raw,str) or len(raw)!=48:raise ValueError("Expected a 24-byte note hex record")
    b=bytes.fromhex(raw)
    position,flags,length,key,group=struct.unpack_from("<iIIhH",b)
    return {"position_ticks":position,"length_ticks":length,"key":key,"group":group,"native_channel":flags>>16,"step":bool(flags&0x4000),
            "pan":b[20]/128,"velocity":b[21]/128,"release":b[22]/128,"filter_cutoff":b[23]/128,"filter_resonance":b[18]/128,
            "pitch_offset_native":b[16]-120,"repeats":b[17],"color":b[19]&15,"slide":(flags&15)==8,
            "porta":bool(b[19]&16),"muted":bool(b[19]&32),"selected":bool(b[19]&128),"raw":raw}


FIELDS={"position_ticks","length_ticks","key","group","pan","velocity","release","filter_cutoff","filter_resonance","pitch_offset_native","repeats","color","slide","porta","muted","selected","raw","step","native_channel","ordinal"}
def encode(note):
    import math
    if not isinstance(note,dict) or set(note)-FIELDS:raise ValueError("Unknown note fields")
    if "raw" in note:
        raw=note["raw"]
        if not isinstance(raw,str) or len(raw)!=48:raise ValueError("Invalid raw note")
        b=bytearray.fromhex(raw)
    else:
        b=bytearray(24);struct.pack_into("<iIIhH",b,0,0,0,96,60,0);b[16]=120;b[18]=64;b[20]=64;b[21]=102;b[22]=64;b[23]=64
        if not {"position_ticks","length_ticks","key"}<=set(note):raise ValueError("New notes require position_ticks, length_ticks and key")
    def integer(name,low,high):
        v=note[name]
        if isinstance(v,bool) or not isinstance(v,int) or not low<=v<=high:raise ValueError(name+" out of range")
        return v
    positions={"position_ticks":(0,"<i",0,2147483647),"length_ticks":(8,"<I",0,2147483647),"key":(12,"<h",0,131),"group":(14,"<H",0,65535)}
    for name,(offset,fmt,low,high) in positions.items():
        if name in note:struct.pack_into(fmt,b,offset,integer(name,low,high))
    start,length=struct.unpack_from("<i",b)[0],struct.unpack_from("<I",b,8)[0]
    if "step" in note:
        if not isinstance(note["step"],bool):raise ValueError("step must be boolean")
        flags=struct.unpack_from("<I",b,4)[0];flags=(flags|0x4000) if note["step"] else (flags&~0x4000);struct.pack_into("<I",b,4,flags)
    if start<0 or length<0 or start+length>2147483647:raise ValueError("Note time exceeds native range")
    if not length and not (struct.unpack_from("<I",b,4)[0]&0x4000):raise ValueError("Zero duration requires a native step event")
    for name,offset in {"pan":20,"velocity":21,"release":22,"filter_cutoff":23,"filter_resonance":18}.items():
        if name in note:
            v=note[name]
            if isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v) or not 0<=v<=1:raise ValueError(name+" must be normalized 0..1")
            b[offset]=round(v*128)
    for name,offset,low,high,bias in (("pitch_offset_native",16,-120,120,120),("repeats",17,0,14,0)):
        if name in note:b[offset]=integer(name,low,high)+bias
    if "color" in note:b[19]=(b[19]&0xf0)|integer("color",0,15)
    for name,mask in (("porta",16),("muted",32),("selected",128)):
        if name in note:
            if not isinstance(note[name],bool):raise ValueError(name+" must be boolean")
            b[19]=(b[19]|mask) if note[name] else (b[19]&~mask)
    if "slide" in note:
        if not isinstance(note["slide"],bool):raise ValueError("slide must be boolean")
        flags=struct.unpack_from("<I",b,4)[0]
        if note["slide"]:flags=(flags&~15)|8
        elif flags&15==8:flags &= ~15
        struct.pack_into("<I",b,4,flags)
    return b.hex()
