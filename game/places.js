// Shared by the offline viewer and the reproducible navigation tests.
function visitorGuide(nav,chart) {
 const S=.96702422,pt=(a,b)=>({x:(a-920)*S,z:(b-625)*S});
 const special={
  '南门':[918,1057,0,.108],
  '静心池':[918,862,0,.098],
  '图书馆':[930,712,-.098,.204],
  '教学区':[864.5,822,-.798,.28],
  '生活区':[915,452,-.08,.102],
  '体育场':[1414,447,0,.087],
  '东门':[1581.9,559.31,-Math.PI/2,.128],
  '活动中心':[1256.517,911.744,2.709,.195],
  '羽乒馆':[368.315,471,0,.239],
  '体操武术馆':[405.315,828,0,.263],
  '篮排馆':[1250,541,0,.28],
  '民美体育场':[391.1,597.35,0,.092],
  '室外球场':[1263,381,0,.073],
  '下沉广场':[1381,636.7,0,.071],
  '圆形楼':[1133,509,-.14,.23],
  '东北门':[1551,212,-Math.PI/2,.13],
  '西侧附房':[202,580,-1.68,.13],
  '浴室及动力用房':[1281,263,0,.224]
 };
 const names=['南门','静心池','图书馆','教学区','生活区','体育场','东门','活动中心'];
 const routes=Object.fromEntries(names.map(k=>[k,special[k]]));
 function destination(name){
  let key=({'大学生活动中心':'活动中心','民康体育场':'体育场'})[name]||name;
  if(special[key]){
   let [a,b,yaw,pitch]=special[key],p=pt(a,b),at=nav.nearest(p.x,p.z,26);
   return at?{at,yaw,pitch,alias:key}:null;
  }
  const entries=chart.entrances[name]||[];
  // Prefer street-facing doors to the inner quadrangle.
  const doors=name.startsWith('聚英居')?[...entries].reverse():entries;
  let reserve=null;
  for(const [a,b,theta,width] of doors){
   const step=(d,s=0)=>{
    const p=pt(a-d*Math.sin(theta)+s*Math.cos(theta),b+d*Math.cos(theta)+s*Math.sin(theta));
    p.y=nav.standing(p.x,p.z);return p;
   }
   let goal=step(1.43);
   for(const d of [15.5,17.9,13.2,11.35,9.4,8.3,7.23])for(const s of [0,-1.08,1.08,-2.26,2.26]){
    const q=step(d,s);
    if(q.y<0)continue;
    const yaw=theta-Math.atan2(s,d);
    const arm=nav.arm({...q,y:q.y+1.3},{x:-Math.sin(yaw),z:Math.cos(yaw),y:.086},5.6);
    const data={at:[q.x,q.y,q.z],yaw,pitch:.217,goal:[goal.x,goal.y,goal.z]};
    const ok=goal.y>=0&&nav.direct(q,goal);
    if(ok&&arm>=5.38)return data;
    if(!reserve||ok&&!reserve.ok||(ok===reserve.ok&&arm>reserve.arm))reserve={arm,ok,data};
   }
  }
  return reserve?.data||null;
 }
 return {destination,routes,special};
}
if(typeof module!='undefined'&&module.exports)module.exports=visitorGuide;

