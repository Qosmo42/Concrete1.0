// A penalty shell has finite compliance. Restore the steel envelope on
// the final fillet and wall vertices, including their differential normals.
// f(d) is a C1 ramp from a seated wall to a free wall over 28 microns.
export function seat(root,R=0){
  const layers=root.children.map(o=>[o.geometry.attributes.position.array,o.geometry.attributes.normal.array])
  const threshold=.028,base=.0013
  return (gap,x0)=>{
    const cy=gap+R,bound=(R+threshold+base)**2
    for(const [v,n] of layers){
      for(let k=0;k<v.length;k+=3){
        const px=v[k]-x0,py=v[k+1]
        let x=0,y=1,h=py
        if(py>threshold+base){
          if(R){
            const d=px*px+(py-cy)**2
            if(d>=bound)continue
            const r=Math.sqrt(d)
            h=r-R;x=px/r;y=(py-cy)/r
          }else{
            h=gap-py
            if(h>=threshold+base)continue
            y=-1
          }
        }
        const t=Math.max(0,h+threshold-base)*(.5/threshold)
        const push=base+threshold*t*t-h
        v[k]+=x*push;v[k+1]+=y*push
        // Apply the cofactor in the local tangent / tool-normal frame.
        const a=n[k],b=n[k+1],c=n[k+2],p=x*a+y*b
        const factor=(1-t)*p
        const u=t*a+factor*x,w=t*b+factor*y,z=t*c
        const m=1/Math.max(.000001,Math.sqrt(u*u+w*w+z*z))
        n[k]=u*m;n[k+1]=w*m;n[k+2]=z*m
      }
    }
  }
}
