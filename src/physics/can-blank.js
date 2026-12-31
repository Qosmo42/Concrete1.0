import {sin,cos,TAU,smooth,random} from '../core.js';
export const sectors=72,rows=46,height=122.50,radius=33.05;
export const points=sectors*(rows+1),faces=sectors*rows*2;
export const baseRing=.62,rim=.83;
export const dieOffset=12.9,dieRadius=35.1;
export const station=(i,j)=>j*sectors+(i+sectors)%sectors;
export function mountings(j,t){
  const shoulder=rows-j;
  if(j<5)return [[25.28,baseRing,.254],[26.24,1.65,.235],[29.31,3.3,.219],[32.29,4.91,.182],[32.97,6.22,.139]][j];
  if(shoulder<6)return [[26.32,height-rim,.206],[26.37,119.68,.161],[27.31,118.51,.153],
    [29.87,116.31,.147],[32.34,114.18,.136],[32.99,112.43,.132]][shoulder];
  let u=(j-4)/(rows-9);
  return [radius,6.22+106.21*u,t+.024*smooth(.835,1,u)+.011*smooth(.124,0,u)];
}
export function blank(seed,options={}){
  const rng=random(seed+739124);
  const {wall=rng(.0935,.0985),dents=1,oval=.093,imperfection=1}=options;
  const theta=rng(0,TAU),wave=rng(0,TAU),phase=rng(0,TAU);
  const ys=Array.from({length:6},(_,k)=>({
    angle:rng(0,TAU),depth:k?rng(.033,.169):rng(.166,.307),
    y:k?rng(14,113):rng(76,110),dx:rng(4,9.3),dy:rng(4.52,9.7)
  }));
  const p=new Float32Array(points*4),index=[];
  for(let j=0;j<=rows;j++){
    const [R,y,t]=mountings(j,wall);
    const fade=smooth(0,6,j)*smooth(rows,rows-5,j);
    for(let i=0;i<sectors;i++){
      const q=TAU*(i+.5*(j%2))/sectors;
      let r=R;
      if(fade>0){
        let d=oval*cos(2*q+theta)+.043*sin(3*q+wave+.033*y)+.024*sin(7*q-phase-.038*y);
        for(const spot of ys){
          const d2=2*R*R*(1-cos(q-spot.angle))/(spot.dx*spot.dx)+((spot.y-y)/spot.dy)**2;
          d-=spot.depth*Math.exp(-d2)*dents;
        }
        r+=fade*imperfection*(d+rng(-.012,.012));
      }
      const a=station(i,j);
      p[a*4]=r*sin(q);p[a*4+1]=y;p[a*4+2]=r*cos(q);
      p[a*4+3]=t*(1.+imperfection*fade*(.011*cos(4*q+theta)+.012*sin(q-wave+.062*y)+rng(-.009,.009)));
      if(j<rows){
        const b=station(i+1,j),c=station(i,j+1),d=station(i+1,j+1);
        if(j%2)index.push(a,b,d,a,d,c);
        else index.push(a,b,c,b,d,c);
      }
    }
  }
  return {index:new Uint16Array(index),coordinates:p,wall,ys};
}
