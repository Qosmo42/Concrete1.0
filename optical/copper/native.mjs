// Use the project's native solver sources without changing the real-time build.
// Reassemble the acoustic support against a plane for this flat die.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
const cache='proof/optical/copper/'+(process.env.CU_RECHECK?'revision/':'')+'cache/';
for(const directory of [cache,'proof/optical/copper/tests','proof/optical/copper/frames'])fs.mkdirSync(directory,{recursive:true});
const h=fs.readFileSync('solver/copper-modes.h','utf8').replace('const bool active=h.norm()', 'const bool active=plate?v.y>gap-.5*a.t:h.norm()')
.replaceAll('active?h.unit():ey','active?(plate?-ey:h.unit()):ey')
.replace('type==0?rollRadius+.5*a.t-h.norm():','type==0?(plate?v.y+.5*a.t-gap:rollRadius+.5*a.t-h.norm()):');
if(!h.includes('active=plate?')||!h.includes('plate?-ey:h.unit()')||!h.includes('plate?v.y+.5*a.t-gap:'))throw Error('Copper mode source mismatch');
fs.writeFileSync(cache+'copper-modes.h',h);
const tool=fs.readFileSync('solver/copper-tool.h','utf8').replace('self=min(gap,rest)<19.;','self=self||min(gap,rest)<19.;');
if(!tool.includes('self=self||'))throw Error('Tube unloading source mismatch');
fs.writeFileSync(cache+'copper-tool.h',tool);
fs.copyFileSync('solver/copper.cpp',cache+'copper.cpp');
execFileSync('clang++',['-std=c++17','-O3','-march=native','-bundle','-undefined','dynamic_lookup','-I',path.resolve(process.execPath,'../../include/node'),'-I',cache,'-I','solver','optical/copper/native.cpp','-o',cache+'solver.node']);
const run=createRequire(import.meta.url)(path.resolve(cache+'solver.node'));
export const w={init:()=>run(1),snapshot:()=>run(2),ring:(...a)=>run(3,...a),step:(...a)=>run(4,...a)};
export const f32=(k,n)=>new Float32Array(run(0,k,n*4));
export const opt=new Float64Array(run(0,0,8*64));
