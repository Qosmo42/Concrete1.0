// Post-process an unmodified animation sample. Corrections stay in the viewer,
// the individual GLBs keep their flat-ground loops and contain no runtime code.
function contactRig(T,model,id,nav){
 const V=()=>new T.Vector3(),short=id==='mouse'||id==='little';
 const footSize=({frog:[.142,.042,.088],pink:[.154,.037,.064],little:[.124,.089,.092],
  mouse:[.113,.074,.067],soy:[.082,.032,.047]})[id];
 const point=V(),world=V();
 const legs=['L','R'].map((label,k)=>{
  const a=model.getObjectByName('Thigh_'+label),b=model.getObjectByName('Calf_'+label),f=model.getObjectByName('Foot_'+label);
  if(!a||!b||!f)throw Error('缺失脚部骨骼 '+id);
  return {a,b,f,dir:k?-1:1,qa:a.quaternion.clone(),qb:b.quaternion.clone(),qf:f.quaternion.clone(),fp:f.position.clone(),
   ankle:V(),height:a.parent.position.y+a.position.y+b.position.y+f.position.y,ground:0};
 });
 const clip=(q,a,b)=>Math.max(a,Math.min(b,q));
 let restored=true,last=NaN;
 function restore(){
  if(restored)return;
  for(const k of legs){k.a.quaternion.copy(k.qa);k.b.quaternion.copy(k.qb);k.f.quaternion.copy(k.qf);k.f.position.copy(k.fp)}
  restored=true;
 }
 function correct(k,delta) {
  if(Math.abs(delta)<.00007)return;
  const {a,b,f,ankle}=k;
  // Target in the neutral hips basis. Parent rotation is restricted to X.
  const q0=b.position,q1=f.position;
  const hip=point.addVectors(a.parent.position,a.position);
  const y=hip.y-ankle.y-delta,z=ankle.z-hip.z;
  const alpha0=Math.atan2(-q0.z,-q0.y),alpha1=Math.atan2(-q1.z,-q1.y);
  const l0=Math.hypot(q0.y,q0.z),l1=Math.hypot(q1.y,q1.z);
  const d=clip(Math.hypot(y,z),Math.abs(l0-l1)+.002,l0+l1-.0002);
  const arc=Math.acos(clip((l0*l0+d*d-l1*l1)/(2*l0*d),-1,1));
  const knee=Math.acos(clip((d*d-l0*l0-l1*l1)/(2*l0*l1),-1,1));
  let ax=-Math.atan2(z,y)-arc-alpha0,bx=knee+alpha0-alpha1;
  const pitch=a.rotation.x+b.rotation.x+f.rotation.x;
  const blend=clip(Math.abs(delta)*(short?6.3:31),0,short?.49:1.);
  ax=a.rotation.x*(1.-blend)+clip(ax,short?-.85:-1.47,.91)*blend;
  bx=b.rotation.x*(1.-blend)+clip(bx,-.32,short?1.16:2.09)*blend;
  a.rotation.x=ax;b.rotation.x=bx;
  const ry=-y+l0*Math.cos(alpha0+ax),rz=z+l0*Math.sin(alpha0+ax),r=ax+bx;
  f.position.y=ry*Math.cos(r)+rz*Math.sin(r);
  f.position.z=-ry*Math.sin(r)+rz*Math.cos(r);
  f.rotation.x=pitch-r;
 }
 function adjust(c,dt){
  const base=c.pos.y,theta=c.rot,dx=Math.sin(theta),dz=Math.cos(theta);
  const [front,back,outer]=footSize;
  for(const k of legs){
   const {a,b,f}=k;
   k.qa.copy(a.quaternion);k.qb.copy(b.quaternion);k.qf.copy(f.quaternion);k.fp.copy(f.position);
   k.ankle.copy(f.position).applyQuaternion(k.qb).add(b.position).applyQuaternion(k.qa).add(a.position).add(a.parent.position);
   const ax=c.pos.x+k.ankle.x*dz+k.ankle.z*dx,az=c.pos.z+k.ankle.z*dz-k.ankle.x*dx;
   const out=outer*k.dir;
   let ground=nav.support(ax,az,base);
   ground=Math.max(ground,nav.support(ax+dx*front,az+dz*front,base),nav.support(ax-dx*back,az-dz*back,base),
    nav.support(ax+dz*out,az-dx*out,base));
   k.ground=Math.abs(ground-base)>.52?base:ground;
  }
  const low=Math.min(legs[0].ground,legs[1].ground);
  const high=Math.max(legs[0].ground,legs[1].ground);
  const spread=high-low;
  const weight=short?.66:.38;
  const target=low+spread*weight;
  last=!dt||!Number.isFinite(last)||Math.abs(last-target)>.56?target:last+(target-last)*(1.-Math.exp(-dt*24));
  last=clip(last,high-(short?.075:.16),Math.max(high-(short?.075:.16),low+(short?.082:.12)));
  if(Math.abs(last-target)<.001)last=target;
  const root=last+.002;
  c.holder.position.y=root;
  for(const k of legs)correct(k,k.ground-last);
  c.shade.position.y=high-root+.018;
  c.floor.value=low+.018;
  c.shade.visible=true;
  c.ground=[legs[0].ground,legs[1].ground];restored=false;
 }
 return {adjust,restore,legs};
}
