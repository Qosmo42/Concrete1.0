/* Regulation axes in the same site grid as courts.py, west_halls.py and arena.py.
   A local stand point is kept separate from the match's net or rim origin. */
'use strict';
const CampusGrounds=(()=>{
 const S=.96702422,pi=Math.PI;
 const set=(x,z,h,rot,number)=>({x,z,h,rot,number});
 const tables=[],tennis=[],badminton=[];
 for(const side of [1,-1]){
  for(const dx of [8.25,15.78,23.31])for(const z of [426.66,444.117])badminton.push(set(365+side*dx,z,.277,0,badminton.length+1));
  for(const dx of [8.967,15.867,22.767])for(let i=0;i<6;i++)tables.push(set(365+side*dx,390.345+4.32*i,.259,pi/2,tables.length+1))
 }
 for(let i=0;i<3;i++)for(let j=0;j<2;j++)tennis.push(set(1199+(i+.5)*70/3,310+j*42,.219,0,tennis.length+1));
 const basketball=[set(1250.5,477.715,.607,pi/2,1),set(1250.5,501.087,.607,pi/2,2)];
 const prefer=(arr,i)=>[arr[i],...arr.filter((_,j)=>i!==j)];
 const list={badminton:prefer(badminton,1),pingpong:prefer(tables,5),tennis:prefer(tennis,3),
  hoops:basketball,full:basketball,volleyball:[set(1250.5,455.883,.607,pi/2,1)]};
 function valid(k,j){return Number.isInteger(j)&&j>=0&&j<(list[k]?.length||1)}
 function nearest(k,x,z){
  let best=0,m=Infinity;
  for(const [j,p] of (list[k]||[]).entries()){
   const d=(p.x-x)**2+(p.z-z)**2;
   if(d<m){m=d;best=j}
  }
  return best
 }
 function point(k,id){
  const t=list[k]?.[id]||list[k]?.[0];if(!t)return null;
  return [(t.x-920)*S+(k==='hoops'?12.425:0),t.h*S,(t.z-625)*S,t.rot]
 }
 function label(k,id){
  const p=list[k]?.[id];
  if(!p||list[k].length<2)return '';
  return k==='pingpong'?p.number+' 号台':k==='hoops'||k==='full'?id===1?'南场':'主场':p.number+' 号场'
 }
 return {list,valid,nearest,point,label}
})();
if(typeof module!=='undefined')module.exports=CampusGrounds;
