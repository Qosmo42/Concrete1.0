import {T,lerp,clamp} from '../../../src/core.js'

// A released flange still owns all its vertices, including its seam and
// original resin. Only the frame carrying it changes. Every draw starts
// from the immutable shape at separation, so arbitrary seeking is safe.
export function tornEdges(data,pos,norm,wear){
  const {meta:{splits,half,sampleHz,die},flaps,releases,discolor,tables}=data
  if(!splits?.length)return null
  const [u,,,v]=tables.flaps.scale
  const L=die*die,ground=194.98**2
  const r=new T.Matrix4(),q=new T.Quaternion()
  let base=0,offset=0
  const spans=splits.map(([j,n,start,source,frames,retired],k)=>{
    const span={i:half+k,start,retired,j,n,base,offset,frames}
    base+=n
    offset+=frames*7
    return span
  })
  if(base*6!==flaps.length||offset!==releases.length)throw Error('积木断口数据损坏')
  return function transport(s){
    for(const {i,start,j,n,base,offset,frames,retired} of spans){
      const drop=s.detached?.part[i]??-1
      const time=(drop>=0?drop*sampleHz:s.i)-start
      if(time<0)continue
      const end=(j+n)*3
      if(retired&&time>=frames-1){
        for(let k=j*3;k<end;k+=3){
          pos[k]=pos[k+2]=norm[k]=norm[k+2]=0
          pos[k+1]=-186
          norm[k+1]=1
        }
        continue
      }
      const frame=clamp(time,0,frames-1),whole=Math.floor(frame),alpha=frame-whole
      const a=offset+7*whole,b=a+(whole+1<frames?7:0)
      const C=d=>lerp(releases[a+d],releases[b+d],alpha)
      const x=C(0),y=C(1),z=C(2)
      q.set(C(3),C(4),C(5),C(6)).normalize()
      const M=r.makeRotationFromQuaternion(q).elements
      let shiftUp=-Infinity,shiftDown=Infinity
      for(let k=j*3,h=base*6;k<end;k+=3,h+=6){
        const X=flaps[h]*u,Y=flaps[h+1]*u,Z=flaps[h+2]*u
        const px=x+M[0]*X+M[4]*Y+M[8]*Z
        const py=y+M[1]*X+M[5]*Y+M[9]*Z
        const pz=z+M[2]*X+M[6]*Y+M[10]*Z
        const l=px*px+pz*pz
        if(l<ground)shiftUp=Math.max(shiftUp,.0001-py)
        if(l<L)shiftDown=Math.min(shiftDown,s.gap-.0001-py)
        pos[k]=px;pos[k+1]=py;pos[k+2]=pz
        const A=flaps[h+3]*v,B=flaps[h+4]*v,D=flaps[h+5]*v
        norm[k]=M[0]*A+M[4]*B+M[8]*D
        norm[k+1]=M[1]*A+M[5]*B+M[9]*D
        norm[k+2]=M[2]*A+M[6]*B+M[10]*D
        if(discolor){
          wear[2*k/3]=discolor[h/3]/255
          wear[2*k/3+1]=discolor[h/3+1]/255
        }
      }
      // The solver uses a reduced collision hull. Correct the tiny
      // difference at the actual detailed shell by a rigid translation.
      const shift=clamp(0,shiftUp,shiftDown)
      if(shift)for(let k=j*3+1;k<end;k+=3)pos[k]+=shift
    }
  }
}
