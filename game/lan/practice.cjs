/* Local practice. Except for the ten-player simulation (whose players already
   have their own tactics), this opponent uses the ordinary public actions. */
'use strict';
module.exports=function practice(R,S,N,random=Math.random){
 const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
 const dist=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
 let mood=1,game=null,serial=-1,frame=-1,leg=-1,wait=0,attack=0,choice=0,aim=0,off=0,shot=-1,controlled=0;
 const pace=[.575,.778,.983],miss=[.196,.11,.023],lag=[.334,.228,.115];
 const setup=m=>{mood=clip(m|0,0,2)};
 function stick(E,g,p,target,flip,strength=1){
  if(!target){E.steer(g,1,{x:0,z:0});return}
  const x=target.x-p.x-.057*p.vx,z=target.z-p.z-.057*p.vz;
  const weight=(flip?-1:1)*strength/Math.max(g.kind==='pingpong'?.134:.347,Math.hypot(x,z));
  E.steer(g,1,{x:x*weight,z:z*weight})
 }
 function act(E,g,key){E.action(g,1,{key,serial:g.serial})}
 function net(g){
  const basic=g.kind==='badminton',v=g.kind==='volleyball',tt=g.kind==='pingpong',E=basic?S:N;
  const p=g.p[basic?1:g.control[1]],mine=g.turn===1;
  if(g.phase==='point')return;
  if(g.phase==='serve'){
   if(mine&&g.t>=wait){
    E.steer(g,1,{x:clip((random()-.5)*1.1,-.62,.62),z:0});
    act(E,g,random()<.17?'soft':'main')
   }
   return
  }
  if(!mine){
   if(v&&N.readBlock(g,1)>=0&&g.fly.time-g.fly.t<.685&&leg!==g.rally){
    leg=g.rally;if(random()<[.07,.246,.483][mood])act(E,g,'smash')
   }
   if(!v)stick(E,g,p,tt?{x:0,z:-2.054}:{x:.17*p.x,z:basic?-3.93:-9.65},true,pace[mood]*.79);
   return
  }
  const next=g.rally;
  if(next!==leg){
   leg=next;wait=g.t+lag[mood]*(tt?.49:1)*(.91+random()*.345);
   aim=(random()-.5)*(mood===2?1.94:mood===0?1.08:1.58);
   attack=random();choice=random();
   const exposed=g.fly?.stroke==='spike'||g.fly?.stroke==='fast'||g.event?.txt==='扣杀';
   off=random()<(miss[mood]+Math.max(0,next-(v?9:4))*.013)*(exposed?1.39:1)*(v&&!g.fly.over?.23:1);
   controlled=p.i
  }
  if(g.t<wait||off){stick(E,g,p,null,true);return}
  const loc=basic?S.view(g).guide:N.forecast(g);
  if(!loc)return;
  if(v&&loc.block&&choice<.23&&Math.abs(g.b.z)<2.03){act(E,g,'smash');return}
  const speed=pace[mood];
  stick(E,g,p,loc,true,speed);
  const ready=loc.soon&&loc.in<=(tt?.041:mood===2?.064:.031);
  if(ready){
   let key=attack<.22?'soft':attack>.636&&loc.high?'smash':'main';
   if(v)key=g.touches===2?loc.high&&attack>.234?'smash':attack<.116?'soft':'main':g.touches===1&&attack<.128?'soft':'main';
   E.steer(g,1,{x:aim,z:(choice-.53)*.737});act(E,g,key)
  }
 }
 function hoops(g){
  const p=g.p[1],q=g.p[0],speed=pace[mood];
  if(g.phase==='point')return;
  if(g.phase==='shot'||g.phase==='free'){
   shot=-1;stick(S,g,p,g.b,false,speed);
   if(dist(g.b,p)<1.09&&g.b.y<2.92&&g.b.vy<0&&!p.busy&&g.shot?.age>.74)act(S,g,'main');
   return
  }
  if(g.turn===0){
   shot=-1;const d=Math.max(.5,Math.hypot(q.x,q.z)),speedNow=speed*(g.left>16?.6:1);
   stick(S,g,p,{x:q.x*(1-1.07/d)+aim*.35,z:q.z*(1-1.07/d)},false,speedNow);
   if(p.busy<=0&&dist(p,q)<1.427&&g.t>=wait){
    wait=g.t+.52+random()*.43;
    if(q.charge>.22&&random()<.46)act(S,g,'main');
    else if(!p.cool&&random()<.173+.138*mood)act(S,g,'soft')
   }
   return
  }
  if(p.charge>=0){
   if(shot<0)shot=g.meter.centre+(random()*2-1)*g.meter.width*[2.62,1.92,1.31][mood];
   if(g.meter.at>=shot){act(S,g,'release');shot=-1}
   return
  }
  if(g.clear){
   stick(S,g,p,{x:aim*2.2,z:7.66},false,.965);return
  }
  const d=Math.hypot(p.x,p.z);
  if(g.t>wait&&((d<2.862||d<5.65&&attack<.334||g.meter.three&&attack>.84)||g.left<4.15)){
   stick(S,g,p,null,false);act(S,g,'main');return
  }
  const dest=d>4.46?{x:aim*2.71,z:2.56}:{x:.46*aim,z:.943};
  stick(S,g,p,dest,false,.86+.06*mood);
  if(!p.cool&&dist(p,q)<1.51&&d>3&&g.t>wait)act(S,g,'soft')
 }
 function step(g){
  if(g.kind==='full'){g.control[1]=-1;g.level=mood;return}
  if(g!==game||g.serial!==serial){
   game=g;serial=g.serial;frame=leg=shot=-1;
   aim=random()>.5?1:-1;attack=random();wait=g.t+(g.kind==='hoops'?.81:1.22)+random()*.565
  }
  if(g.t<frame)return;frame=g.t+(g.kind==='hoops'?.021:.036);
  if(g.kind==='hoops')hoops(g);else net(g)
 }
 function gomoku(g){
  const color=1+(g.first^g.turn),board=g.board;
  const score=(k,c)=>{
   const xx=k%15,yy=k/15|0;
   let total=0,lines=0;
   for(const [dx,dy] of [[1,0],[0,1],[1,1],[-1,1]]){
    let size=1,open=0,gaps=0;
    for(const sg of [-1,1]){
     for(let t=1;t<=5;t++){
      const x=xx+dx*sg*t,y=yy+dy*sg*t;
      if(x<0||x>=15||y<0||y>=15)break;
      if(board[y*15+x]===c){size++;continue}
      if(!board[y*15+x]){
       open++;
       const u=x+dx*sg,v=y+dy*sg;if(u>=0&&u<15&&v>=0&&v<15&&board[u+15*v]===c)gaps++
      }
      break
     }
    }
    if(size>=5)return 1e7;
    if(!open)continue;
    if(size>=3&&open===2)lines++;
    total+=[0,1,15,315,6450][size]*(open===2?3.23:1)+gaps*[0,2,65,900,5][size]
   }
   return total+(lines>1?5729:0)
  };
  let best=-1,rating=-Infinity;
  for(let i=0;i<225;i++)if(!board[i]){
   const rank=score(i,color)+[.591,.919,.95][mood]*score(i,3-color)-Math.hypot(i%15-7,(i/15|0)-7)*.876+random()*[99,4.8,1][mood];
   if(rank>rating){rating=rank;best=i}
  }
  return {op:'put',at:best}
 }
 const price=[0,10000,22,23,44,97,48,12];
 function chinese(g){
  const b=g.board,s=R.side(g);
  const opts=(c,budget=1000)=>{
   const pos=[];
   for(let a=0;a<90;a++)if(b[a]*c>0)for(let j=0;j<90;j++)if(R.legal(b,a,j,c)){
    const prev=b[j],piece=b[a],d=Math.abs(piece);
    b[j]=piece;b[a]=0;
    const push=c*((a/9|0)-(j/9|0)),central=Math.abs(a%9-4)-Math.abs(j%9-4);
    const value=price[Math.abs(prev)]+(d===7?push*1.47:push*.132)+central*.197+(R.danger(b,-c)?2.1:0);
    pos.push({from:a,to:j,value});
    b[a]=piece;b[j]=prev
   }
   return pos.sort((a,b)=>b.value-a.value).slice(0,budget)
  };
  let pick,top=-Infinity;
  for(const a of opts(s,48)){
   const old=b[a.to],p=b[a.from];b[a.to]=p;b[a.from]=0;
   const q=opts(-s,1)[0];
   const score=q?a.value-q.value*[.246,.762,.976][mood]+random()*[6.2,1.8,.72][mood]:20000;
   if(score>top){top=score;pick=a}
   b[a.from]=p;b[a.to]=old
  }
  return pick?{op:'move',from:pick.from,to:pick.to}:null
 }
 function tabletop(g){
  if(g.kind==='gomoku')return gomoku(g);
  if(g.kind==='chess')return chinese(g);
  const hand=g.hands[1];
  if(g.phase==='bid'){
   const points=hand.reduce((n,c)=>n+Math.max(0,R.rank(c)-9),0);
   const n=points>=12?3:points>=8?2:1;
   return {op:'bid',value:n>g.stake?n:0}
  }
  const options=R.hints(hand,g.lead?.pattern);
  if(!options.length)return {op:'pass'};
  let best=0,top=-1e6;
  for(let n=0;n<options.length;n++){
   const cards=options[n],p=R.pattern(cards);
   const urgent=g.counts?.[0]<=2||g.hands[0].length<=2;
   const score=cards.length===hand.length?1e8:cards.length*2.3-p.value*.369-(p.type>=12&&!urgent?9:0)-n*.6+random()*[2.8,.8,.15][mood];
   if(score>top){top=score;best=n}
  }
  return {op:'play',cards:options[best]}
 }
 return {setup,step,tabletop,get level(){return mood}}
}
