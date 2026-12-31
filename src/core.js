import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export {T};
export const PI=Math.PI, TAU=2*PI, {sin,cos,sqrt,pow,abs,min,max,hypot,exp,floor}=Math;
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
export const bell=(x,w=1)=>Math.exp(-x*x/(w*w));
export const v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export const col=c=>new T.Color(c);
export const mixColor=(a,b,t)=>col(a).lerp(col(b),t);
export function random(seed=5) {
  let s=seed|0;
  return (a=0,b=1)=>{
    s=s+0x6D2B79F5|0;
    let r=Math.imul(s^s>>>15,1|s);
    r=r+Math.imul(r^r>>>7,61|r)^r;
    return a+(b-a)*((r^r>>>14)>>>0)/4294967296;
  };
}
export function group(parent,x=0,y=0,z=0) {
  const g=new T.Group();g.position.set(x,y,z);parent?.add(g);return g;
}
export function pbr(color,metalness=0,roughness=.52,params={}) {
  return new T.MeshStandardMaterial({color,metalness,roughness,...params});
}
export function physical(color,metalness=0,roughness=.52,params={}) {
  return new T.MeshPhysicalMaterial({color,metalness,roughness,...params});
}
export function mesh(parent,geo,mat,x=0,y=0,z=0) {
  const m=new T.Mesh(geo,mat);
  m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;
  parent?.add(m);
  return m;
}
export function box(parent,w,h,d,mat,x=0,y=0,z=0,r=0,n=2) {
  return mesh(parent,r?new RoundedBoxGeometry(w,h,d,n,r):new T.BoxGeometry(w,h,d),mat,x,y,z);
}
export function cyl(parent,r,h,mat,x=0,y=0,z=0,n=80,rTop=r) {
  return mesh(parent,new T.CylinderGeometry(rTop,r,h,n),mat,x,y,z);
}
export function lathe(parent,points,mat,x=0,y=0,z=0,n=128) {
  return mesh(parent,new T.LatheGeometry(points.map(([r,h])=>new T.Vector2(r,h)),n),mat,x,y,z);
}
export function torus(parent,r,tube,mat,y=0,x=0,z=0,n=128,steps=10) {
  const m=mesh(parent,new T.TorusGeometry(r,tube,steps,n),mat,x,y,z);
  m.rotation.x=PI/2;
  return m;
}
export function sphere(parent,r,mat,x=0,y=0,z=0,n=32) {
  return mesh(parent,new T.SphereGeometry(r,n,Math.ceil(n*.65)),mat,x,y,z);
}
export function pathTube(parent,points,radius,mat,steps=40,sides=10,closed=false) {
  const curve=new T.CatmullRomCurve3(points.map(v=>v.isVector3?v:v3(...v)),closed);
  return mesh(parent,new T.TubeGeometry(curve,steps,radius,sides,closed),mat);
}
export function geometry(position,index=null,uv=null,normal=null,color=null) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  if(index)g.setIndex(index);
  if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  if(color)g.setAttribute('color',new T.Float32BufferAttribute(color,3));
  if(normal)g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  else g.computeVertexNormals();
  return g;
}
export function markGeometry(g,recompute=true){
  g.attributes.position.needsUpdate=true;
  if(recompute)g.computeVertexNormals();
  g.boundingSphere=null;
}
export function combine(root) {
  // Batch static construction by finish, in the local frame of the assembly.
  root.updateWorldMatrix(true,true);
  const inv=root.matrixWorld.clone().invert(),sets=new Map(),old=new Set();
  root.traverse(m=>{
    if (!m.isMesh||m.isInstancedMesh||Array.isArray(m.material)||m.userData.independent)return;
    const k=m.material;
    if(!sets.has(k))sets.set(k,[]);
    const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,m.matrixWorld));
    sets.get(k).push(g);
    old.add(m);
  });
  for(const m of old){m.removeFromParent();m.geometry.dispose()}
  for (const [mat,geos] of sets) {
    const merged=mergeGeometries(geos);
    if(merged)mesh(root,merged,mat);
    else for(const g of geos)mesh(root,g,mat);
    if(merged)geos.forEach(g=>g.dispose());
  }
  return root;
}
export function clearGroup(root,shared=new Set()){
  const geos=new Set(),mats=new Set(),maps=new Set();
  root.traverse(o=>{
    if(o.geometry)geos.add(o.geometry);
    if(o.isInstancedMesh)o.dispose();
    if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])if(!shared.has(m)){
      mats.add(m);
      for(const t of Object.values(m))if(t?.isTexture&&!shared.has(t))maps.add(t);
    }
  });
  for(const collection of [geos,mats,maps])for(const item of collection)if(!shared.has(item))item.dispose();
  root.clear();root.removeFromParent();
}
export function drawMap(w,h,paint,repeat=false,isColor=true) {
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const texture=new T.CanvasTexture(canvas);
  if(isColor)texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=8;
  if(repeat)texture.wrapS=texture.wrapT=T.RepeatWrapping;
  return texture;
}
export function repeatMap(source,x=1,y=x,isColor=true) {
  const m=source.clone();
  m.wrapS=m.wrapT=T.RepeatWrapping;
  m.repeat.set(x,y);m.anisotropy=8;
  m.colorSpace=isColor?T.SRGBColorSpace:T.NoColorSpace;
  m.needsUpdate=true;return m;
}
export function ringLabel(parent,r,y,h,mat,width=TAU,offset=0,segments=160) {
  return mesh(parent,new T.CylinderGeometry(r,r,h,segments,1,true,-width/2+offset,width),mat,0,y,0);
}
export function surface(g,fun,recalc=true) {
  const arr=g.attributes.position.array;
  const rest=arr.slice();
  return (...args)=>{
    for(let k=0;k<arr.length;k+=3) fun(arr,k,rest[k],rest[k+1],rest[k+2],...args);
    markGeometry(g,recalc);
  };
}
