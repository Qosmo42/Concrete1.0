import {T,v3,clamp,min,max,cos,sin,PI,mesh,markGeometry} from '../core.js';

// A bevel plus regular interior samples. Unlike a bevel-only box, this
// provides enough DOFs on the faces for embossing, bending and pinching.
export function softBlock(parent,mat,w,h,d,r=3,nx=52,ny=16,nz=28,uvSize=96){
  const g=new T.BoxGeometry(w,h,d,nx,ny,nz);
  const {position:p,normal,uv}=g.attributes;
  const a=v3(),b=v3(),n=v3();
  const ix=w/2-r,iy=h/2-r,iz=d/2-r;
  for(let i=0;i<p.count;i++){
    a.fromBufferAttribute(p,i);n.fromBufferAttribute(normal,i);
    b.set(clamp(a.x,-ix,ix),clamp(a.y,-iy,iy),clamp(a.z,-iz,iz));
    a.sub(b);
    if(a.lengthSq()){
      a.normalize();normal.setXYZ(i,a.x,a.y,a.z);
      a.multiplyScalar(r);
    }
    b.add(a);p.setXYZ(i,b.x,b.y,b.z);
    uv.setXY(i,(n.x?b.z:b.x)/uvSize,(n.y?b.z:b.y)/uvSize);
  }
  const node=mesh(parent,g,mat);
  const rest=p.array.slice();
  node.frustumCulled=false;
  return {node,g,rest,p,update(){markGeometry(g)}};
}

export function extruded(parent,mat,contour,depth,bevel=.5,z=0){
  const path=new T.Shape(contour.map(([x,y])=>new T.Vector2(x,y)));
  return mesh(parent,new T.ExtrudeGeometry(path,{depth,bevelEnabled:!!bevel,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,curveSegments:24}),mat,0,0,z-depth*.5);
}

// Closed profile rings. Connections run along the major axis, cross-section
// texture lives in v. The last ring can be identical to the first for a torus.
export function sweep(segments,around,reverse=false){
  const g=new T.BufferGeometry(),n=(segments+1)*(around+1);
  const p=new T.BufferAttribute(new Float32Array(3*n),3).setUsage(T.DynamicDrawUsage);
  const uv=new T.BufferAttribute(new Float32Array(2*n),2);
  const ids=[];
  for(let j=0;j<=segments;j++)for(let i=0;i<=around;i++){
    const a=j*(around+1)+i,b=a+around+1;
    uv.setXY(a,j/segments,i/around);
    if(j<segments&&i<around)reverse?ids.push(a,b,a+1,a+1,b,b+1):ids.push(a,a+1,b,b,a+1,b+1);
  }
  g.setAttribute('position',p);g.setAttribute('uv',uv);g.setIndex(ids);
  return g;
}
