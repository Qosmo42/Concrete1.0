import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compileSketch, contour } from '../public/sketch.mjs';
import { validateModel } from '../lib/model-validation.mjs';
import { buildRig } from '../public/rig.mjs';
import { frameFor } from '../public/framing.mjs';
import { geometryFor } from '../public/geometry.mjs';
import { circleSegments } from '../public/curves.mjs';
import { poseFor, stepState } from '../public/pose.mjs';
import { Vector3, Group, Mesh, PerspectiveCamera, Euler } from '../public/vendor/three/three.module.js';

const rad = Math.PI / 180;
const load = async name => JSON.parse((await readFile(new URL(`../${name.startsWith('quick-') ? 'public/' : ''}examples/${name}.json`, import.meta.url), 'utf8')).replace(/^\uFEFF/,''));
const [bracket, lift, unequal, old] = await Promise.all(['quick-bracket','quick-linkage','quick-fourbar','folding-bracket'].map(load));
function checked(source) {
  const model = compileSketch(source);
  const { errors } = validateModel(model);
  assert.deepEqual(errors, []);
  return model;
}
function near(a, b, tolerance = 1e-7) {
  assert.ok(Math.abs(a-b) < tolerance, `${a} differs from ${b}`);
}
function same(a,b) { near(a.distanceTo(b),0); }
function world(rig, id, point) {
  return new Vector3(...point).applyMatrix4(rig.parents.get(id).matrixWorld);
}
function euler({ x,y,z }) { return new Euler(x*rad,y*rad,z*rad); }
const vec = ({ x,y,z }) => new Vector3(x,y,z);

test('old V1 data, step.motion and static sketches remain independent of the new motion syntax', () => {
  assert.equal(checked(old),old);
  assert.deepEqual(stepState(old,3).motionValues, {folding:72});
  const m = checked(bracket);
  assert.deepEqual(m.motions,[]);
  assert.deepEqual(m.parts.map(p=>p.id),['base','ear-1','ear-2','pin']);
  assert.equal(m.parts[0].geometry.holes.length,2);
  assert.equal(m.parts[1].geometry.holes[0].length,circleSegments(12));
  near(m.parts[2].position.y-m.parts[1].position.y,48);
  assert.equal(m.parts[2].geometry.depth,10);
  assert.equal(m.steps.length,1);
  assert.deepEqual(stepState(m,0).motionValues,{});
});

test('arbitrary rods, cylinder axes and xy/xz/yz profiles transform into requested coordinates', () => {
  const [rod, post, plane] = checked({ sketch:1, title:'Test', parts:[
    {id:'a',rod:[[1,2,3],[-4,7,-9],2]}, {id:'b',cylinder:[2,7,'x']},
    {id:'c',plate:['yz',9,4,[[0,0],[7,0],[7,5],[0,5]]]},
  ] }).parts;
  const end = sign => new Vector3(0,0,sign*rod.geometry.height/2).applyEuler(euler(rod.rotation)).add(vec(rod.position));
  same(end(-1),new Vector3(1,2,3)); same(end(1),new Vector3(-4,7,-9));
  same(new Vector3(0,0,1).applyEuler(euler(post.rotation)),new Vector3(1,0,0));
  same(new Vector3(7,5,5).applyEuler(euler(plane.rotation)).add(vec(plane.position)),new Vector3(9,7,5));
});

test('invalid sketches, ambiguous joints and dangling or hidden references fail before publication', () => {
  assert.throws(() => compileSketch({...lift,dof:5}),/5 个独立/);
  assert.throws(() => compileSketch({...lift,motion:[]}),/motion/);
  assert.throws(() => compileSketch({...bracket,parts:[{box:[2,2,2], repeat:[2,0,0,3]}]}),/id/);
  assert.throws(() => compileSketch({...bracket,parts:[{id:'pin',sphere:2, repeat:[251,0,0,3]}]}),/250/);
  assert.throws(() => contour(['round',0,0,2,3,2]),/round/);
  assert.throws(() => contour([['arc',0,0,1,0,361]]),/360/);
  for (const [field,value] of [['parent','feed'],['partIds',['nonexistent-*']],['range',[1,1]]]) {
    const data = structuredClone(lift); data.motions[0][field] = value;
    assert.throws(() => compileSketch(data));
  }
  for (const mutate of [
    m=>m.motions[2].followers[0].partIds.push('crank'), m=>delete m.motions[2].followers[1].point,
    m=>m.motions[0].scale=0, m=>m.steps[0].fit.poses.push({fake:8}), m=>m.steps[0].motionValues.lift=116,
    m=>m.steps[0].motion={id:'lift',value:40}, m=>m.parts[4].geometry.smooth='no',
  ]) {
    const m = compileSketch(structuredClone(lift)); mutate(m);
    assert.equal(validateModel(m).valid,false);
  }
});

test('four independent inputs compose without breaking the two 90 mm cranks or 140 mm pin spacing', () => {
  const m = checked(lift), rig = buildRig(m);
  assert.deepEqual(poseFor(m,{yaw:-77,lift:200,bad:3}),{yaw:-55,feed:0,lift:115,tilt:0});
  assert.equal(m.motions[0].partIds.length,15);
  for (const yaw of [-55,0,34,55]) for (const feed of [-35,0,35]) for (const angle of [15,52.5,90,115]) for (const tilt of [-10,0,10]) {
    rig.pose({ yaw,feed,lift:angle,tilt }); rig.root.updateMatrixWorld(true);
    const w=(id,x,z)=>world(rig,id,[x,0,z]);
    const a=w('fixed',-70,60), d=w('fixed',70,60), b=w('bar',20,60), c=w('bar',160,60);
    same(w('crank',-70,60),a); same(w('rocker',70,60),d);
    same(w('crank',20,60),b); same(w('rocker',160,60),c);
    same(w('moving-1',20,60),b); same(w('moving-2',160,60),c);
    same(w('deck',90,88),w('hinge',90,88));
    near(a.distanceTo(b),90); near(c.distanceTo(d),90); near(a.distanceTo(d),140); near(b.distanceTo(c),140);
    same(b, new Vector3(-70+feed+90*Math.cos(angle*rad),0,60+90*Math.sin(angle*rad)).applyAxisAngle(new Vector3(0,0,1),yaw*rad));
    near(w('deck',110,88).z-w('hinge',90,88).z,20*Math.sin(tilt*rad));
  }
});

test('non-parallelogram closes on both moving pins across its range, including a moving parent', () => {
  const data = structuredClone(unequal);
  data.dof++; data.motions[0].parent='rotate';
  data.motions.unshift({id:'rotate',axis:'x',range:[-80,80],partIds:['bed','fixed-*']});
  const m=checked(data), rig=buildRig(m);
  for (const rotate of [0,57,-80]) for (let swing=-35;swing<=60;swing+=0.5) {
    rig.pose({swing,rotate}); rig.root.updateMatrixWorld(true);
    const w=(id,x,y)=>world(rig,id,[x,y,0]);
    const b=w('driver',24,32), c=w('rocker',88,60);
    same(b,w('link',24,32)); same(c,w('link',88,60));
    same(b,w('pin-b',24,32)); same(c,w('pin-c',88,60));
    near(b.distanceTo(c),Math.hypot(64,28)); near(c.distanceTo(w('bed',100,0)), Math.hypot(12,60));
    near(b.distanceTo(w('bed',0,0)),40);
    if (!swing && !rotate) same(c,new Vector3(88,60,0));
  }
  const bad=checked(unequal);
  bad.motions[0].range=[0,360]; // Endpoints are valid but the intermediate reach is impossible.
  assert.match(validateModel(bad).errors.join(),/闭合/);
  bad.motions[0].fourBar.outputPin={x:62,y:16,z:0};
  assert.match(validateModel(bad).errors.join(),/退化/);
});

test('two branches, nonzero rest and inverted follower do not couple independent controls', () => {
  const m=checked({sketch:1,title:'Fixture',dof:2,parts:[{id:'fixture',box:[2,2,2],repeat:[3,5,0,0]}],motions:[
    {id:'left',axis:'z',rest:10,initial:10,range:[-90,110],partIds:['fixture-1'],followers:[{partIds:['fixture-2'],scale:-1}]},
    {id:'right',type:'translate',axis:'y',range:[0,20],partIds:['fixture-3']},
  ]});
  const rig=buildRig(m); rig.set('right',8); rig.set('left',100); rig.root.updateMatrixWorld(true);
  same(world(rig,'fixture-1',[1,0,0]),new Vector3(0,1,0));
  same(world(rig,'fixture-2',[1,0,0]),new Vector3(0,-1,0));
  same(world(rig,'fixture-3',[1,0,0]),new Vector3(1,8,0));
});

test('bounded adaptive tessellation and smooth side normals preserve caps and explicit corners', () => {
  for (const r of [0.1,2,10,25,50,100,10000]) {
    const n=circleSegments(r);
    assert.ok(n>=48 && n<=112 && n%4===0);
    if(n<112) assert.ok(r*(1-Math.cos(Math.PI/n))<=0.025);
    const g=geometryFor({type:'cylinder',geometry:{height:11,radius:r}});
    assert.equal(g.index.count/3,4*n); g.dispose();
  }
  const outline=contour(['circle',0,0,25]);
  function normals(points, smooth) {
    const g=geometryFor({type:'profileExtrusion',geometry:{depth:8,outline:points,smooth}});
    const {position,normal}=g.attributes;
    const sides=g.groups.find(group=>group.materialIndex===1);
    const corner=new Set();
    for(let i=0;i<position.count;i++) {
      if (i<sides.start) near(Math.abs(normal.getZ(i)),1);
      else if (Math.abs(position.getX(i)-points[0][0])<1e-5 && Math.abs(position.getY(i)-points[0][1])<1e-5) {
        corner.add([normal.getX(i).toFixed(4),normal.getY(i).toFixed(4)].join());
      }
    }
    g.dispose(); return corner.size;
  }
  assert.equal(normals(outline,true),1);
  assert.equal(normals(outline,false),2);
  assert.equal(normals([[0,0],[20,0],[20,20],[0,20]],true),2);
  assert.equal(normals(Array.from({length:6},(_,i)=>[Math.cos(i*Math.PI/3),Math.sin(i*Math.PI/3)]),true),2);
});

test('auto-fit includes extreme poses in both narrow and wide views and restores the current pose',()=>{
  const model=checked(lift), rig=buildRig(model), records=new Map();
  const pose={yaw:12,feed:4,lift:32,tilt:7};
  for (const p of model.parts) {
    const group=new Group(), mesh=new Mesh(geometryFor(p));
    group.position.copy(vec(p.position)); group.rotation.copy(euler(p.rotation));
    if(p.type==='cylinder') mesh.rotation.x=Math.PI/2;
    group.add(mesh); rig.parents.get(p.id).add(group); records.set(p.id,{mesh,group});
  }
  const fit=model.steps[0].fit;
  for (const aspect of [0.4,1,1.8]) {
    const camera=new PerspectiveCamera(38,aspect,0.1,1e5);
    rig.pose(pose); rig.root.updateMatrixWorld(true);
    const before=rig.parents.get('deck').matrixWorld.clone();
    const frame=frameFor(camera,records,rig,pose,fit);
    assert.ok(before.equals(rig.parents.get('deck').matrixWorld));
    camera.up.set(0,0,1); camera.position.copy(frame.position); camera.lookAt(frame.target); camera.updateMatrixWorld();
    for (const sample of [pose,...fit.poses]) {
      rig.pose({...pose,...sample}); rig.root.updateMatrixWorld(true);
      for (const {mesh} of records.values()) {
        const {min,max}=mesh.geometry.boundingBox;
        for (let i=0;i<8;i++) {
          const point=new Vector3(i&1 ? min.x:max.x,i&2 ? min.y:max.y,i&4 ? min.z:max.z).applyMatrix4(mesh.matrixWorld).project(camera);
          assert.ok(Math.abs(point.x)<1 && Math.abs(point.y)<1 && Math.abs(point.z)<1);
        }
      }
    }
  }
});
