import * as THREE from 'three';
import { MACHINES, PIERS } from './ArcadePlan.js';
import { textureMaterial, print, PI } from './ArcadeKit.js';

function stripe(g,x,y,w,h,color) {
  g.fillStyle=color;
  g.fillRect(x,y,w,h);
}
function arrow(g,x,y,angle,c) {
  g.save(); g.translate(x,y); g.rotate(angle);
  g.beginPath();
  g.moveTo(-0.47,0.22); g.lineTo(0,-0.15); g.lineTo(0.47,0.22);
  g.strokeStyle=c; g.lineWidth=0.115; g.stroke(); g.restore();
}
function shade(g,x,y,rx,ry,opacity) {
  g.save(); g.translate(x,y); g.scale(rx,ry);
  const gradient=g.createRadialGradient(0,0,0.2,0,0,1);
  gradient.addColorStop(0,'rgba(16,29,36,'+opacity+')'); gradient.addColorStop(1,'rgba(16,29,36,0)');
  g.fillStyle=gradient; g.fillRect(-1,-1,2,2); g.restore();
}

// 46 × 48 m 地坪印花，1 m 耐磨方砖、双向彩线、抛投点与机座接触阴影同一张图。
export function makeFloor(gallery) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const g = canvas.getContext('2d');
  g.translate(1024,1024);
  g.scale(2048/46,2048/48);
  stripe(g,-23,-24,46,48,'#223444');
  for (let z=-24;z<24;z++) for (let x=-23;x<23;x++) {
    const rear = z < -8;
    const tiles = rear ? ['#976547','#9b6a4b','#a67452','#ac7853'] : ['#405965','#465e6b','#48636f','#455d68'];
    stripe(g,x,z,0.985,0.985,tiles[(x*7+z*3+Math.abs(x*z))&3]);
    if (rear) for(let k=1;k<4;k++) stripe(g,x,z+k*0.25,1,0.014,'#55393277');
    else for(let k=0;k<6;k++) stripe(g,x+k*0.15+0.08,z+0.1+(k%2)*0.55,0.04,0.15,'#d3e2d818');
  }
  for (const side of [-1,1]) {
    const c = side<0?'#ffaf5c':'#71efc5';
    for(const z of [-4,8]) {
      const gradient=g.createLinearGradient(0,z-3,0,z+7);
      gradient.addColorStop(0,'#203443');
      gradient.addColorStop(1,side<0?'#865046':'#206567');
      stripe(g,side<0?-21.1:2.9,z-2.5,18.2,9.6,gradient);
      for (let u=0;u<36;u++) for (let i=0;i<18;i++) {
        const x = (3.24+u*0.5)*side;
        g.fillStyle = '#fff6ec24'; g.beginPath();
        g.arc(x,z-2+i*0.5,0.036,0,PI*2);g.fill();
      }
      g.strokeStyle=c;g.lineWidth=0.076;
      g.beginPath();g.roundRect(side<0?-21:3,z-2.5,18,9.5,0.43);g.stroke();
    }
    for(const z of [-11,1,13]) {
      for(const r of [0,0.23]) {
        stripe(g,side<0?-21:2.06+r,z+2.84+r,18.98-r,0.072,c);
      }
    }
    for(const r of [2.06,2.28]) stripe(g,side*r,-8.5,0.087,32.5,c);
    for(const z of [15.55,3.55,-7.55]) for(const x of [3.66,4.34,5.02]) arrow(g,side*x,z,side*PI/2,c);
    for (const z of PIERS) shade(g,side*22.5,z,1.5,2.2,0.5);
  }
  for (const z of [17,6,-6]) for (let v=0;v<3;v++) arrow(g,0,z+v*0.5,0,'#fff3d6');
  for (const s of MACHINES) {
    const x=s.lx, z=s.lz;
    if(s.isBoard){
      g.fillStyle=x>0?'#375857':'#743f3f';g.strokeStyle='#ebc48a';g.lineWidth=0.08;
      g.beginPath();g.roundRect(x-2.55,z-2,5.1,4,0.72);g.fill();g.stroke();
      g.strokeStyle='#e3c58f';g.lineWidth=0.04;
      g.beginPath();g.roundRect(x-2.34,z-1.8,4.68,3.6,0.63);g.stroke();
      shade(g,x,z,2.6,1.5,0.79);
      continue;
    }
    const c=x<0?'#ffaf5c':'#71efc5';
    shade(g,x,z,4.2,3.4,0.84);
    g.lineWidth=0.092;g.strokeStyle=c;
    g.beginPath();g.arc(x,z+3.5,0.72,0,PI*2);g.stroke();
    g.beginPath();g.arc(x,z+3.5,1.03,PI*0.09,PI*0.91);g.stroke();
    print(g,s.code,x,z+3.53,0.5,'#ffefd0',1.02);
    stripe(g,x-1.77,z+2.3,3.54,0.09,c);
    for (const i of [-1,1]) {
      g.beginPath();g.moveTo(x+2.14*i,z+2);g.lineTo(x+2.14*i,z+4.35);g.lineTo(x+1.26*i,z+5.28);g.stroke();
    }
  }
  for(const s of [-1,1]) {
    stripe(g,-23,s*23.4-0.16,46,0.31,'#202a35');
    stripe(g,s*22.88-0.115,-24,0.23,48,'#202a35');
    stripe(g,s*21.61-0.04,-24,0.08,48,'#efb565');
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(46,48), textureMaterial(canvas));
  mesh.name = 'ArcadeTerrazzo';
  mesh.userData.obstacle = false; // collision-allow-passthrough: indoor floor at the walkable elevation
  mesh.rotation.x = -PI/2;
  gallery.add(mesh);
}
