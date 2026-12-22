/* Original two-seat rules, shared by the authoritative host and the hint UI. */
'use strict';
const CampusRules=(()=>{
 const valid=(x,n)=>Number.isInteger(x)&&x>=0&&x<n;
 const GAMES={
  badminton:{title:'羽毛球',where:'羽乒馆 · 羽毛球区',site:'羽乒馆',place:'单打场',tag:'单打 · 先到 7 分',sport:true,
   help:['你始终在近端。方向键或左侧摇杆跑位。发球时按空格，球会斜飞到对面的发球区。','光圈是落点，脚边箭头指向接球位置。提示变绿时按空格回高远球，J 吊球，K 扣杀。可以提前小半拍按键。按 H 或在菜单里开关接球指引。击球时左右控制落点，前后微调深浅。','扣杀需要够高的来球。碰网未过、出界或漏接判对方得分。每球得分，胜方发球。7 分起净胜 2 分获胜，10 分封顶。']},
  hoops:{title:'篮球',where:'篮排馆 · 篮球场',site:'篮排馆',place:'主场东半场',tag:'半场 1 对 1 · 抢 11 分',sport:true,
   help:['方向键或摇杆运球。进攻时按住空格蓄力，指针进入绿区时松手投篮。越近越容易进，三分线外进球得 3 分，线内得 2 分。','防守时贴近按 J 抢断，按空格起跳干扰或盖帽。进攻时按 J 沿移动方向突破。球弹出后跑向球落点争抢篮板。','抢断或防守篮板后要先运出三分线。进攻限时 18 秒，球出界、超时或进球后交换球权。先得 11 分获胜。按 C 可切换场边视角，方向键跟随视角转向。']},
  full:{title:'全场篮球',where:'篮排馆 · 全场篮球',site:'篮排馆',place:'全场 5 对 5',tag:'5 对 5 · 对抗或合作',sport:true,
   help:['默认各带一队。房主也可选择同队合作，两人一起对阵电脑队。两队各有五名队员，未操作的队员自动跑位。','WASD 或方向键移动，Shift 加速。空格蓄力，在绿区松手投篮。冲进篮下可上篮或冲扣。J 突破或抢断，防守时空格盖帽和抢篮板。','K 向移动方向的队友传球，停住时自动找空位。无球时按 K 要球。按 X 再按 1 至 5 指定传球。F 叫队友掩护后顺下。','按 Q 切换到持球人或合适的防守人，直接按 1 至 5 切换指定队员。按 E 再按队友号码，交换跑位和防守任务。连按两次 E 再依次选两个号码，让任意两人换位。合作时不会接管朋友。','R 在四外一内与五外之间切换。C 依次切换场边、跟随与全景机位。黄圈代表自己，蓝圈代表同队朋友。号码下的亮线提示 K 的传球目标。','4 节比赛，半场换边。单次进攻 24 秒，8 秒内过半场，进攻篮板重置到至少 14 秒。三分线外进球得 3 分，线内得 2 分。平分时加时 30 秒。']},
  volleyball:{title:'排球',where:'篮排馆 · 排球场',site:'篮排馆',place:'北侧排球场',tag:'6 对 6 · 接传扣',sport:true,net:true,formats:[[15,'15 分制'],[25,'25 分制'],[7,'7 分快局']],
   help:['两队各六人。先到目标分且领先 2 分获胜，每球得分，接发方赢下回合后顺时针轮转。','WASD 或方向键移动，空格发球。接球时系统切到预计接球人，朝光圈跑，提示变绿时按空格垫球，再用空格二传，第三次触球自动攻过网。队友会跑位接应。','发球时 J 发短球，K 发大力球。回合中 J 轻吊过网，K 高点扣球。对面二传下落时按 K 预判拦网，也可在扣球过网前按 K 拦网。拦网触球不计入本方三次触球，不可拦发球。Q 切人，1 到 6 选队员。','左右控制斜线，前后调深浅。球落地、出界、触网未过、同一人连续触球或四次触球均判失分。H 开关接球指引。']},
  tennis:{title:'网球',where:'室外网球场',site:'室外网球场',place:'单打场',tag:'单打 · 抢七或盘赛',sport:true,net:true,formats:[[7,'抢七快局'],[3,'短盘 · 3 局'],[6,'标准盘 · 6 局']],
   help:['WASD 或方向键移动，空格发球或打上旋球，J 切削短球，K 大力平击。击球时左右控制落点，前后微调深浅。H 开关跑位指引。','对角发球，先落进发球区，接发球要等球弹起。一次失误后二发，双误丢分，擦网入区重发。回合中可截击或落地一次后回球，二跳、出界或不过网失分。','抢七先发一球，之后每人连发两球，先到 7 分并领先 2 分胜。盘赛按 15、30、40、平分、占先计分。短盘 2 比 2、标准盘 6 比 6 进入抢七。']},
  pingpong:{title:'乒乓球',where:'羽乒馆 · 乒乓球区',site:'羽乒馆',place:'乒乓球区',tag:'单打 · 11 分制',sport:true,net:true,formats:[[11,'11 分制'],[7,'7 分快局']],
   help:['WASD 或方向键移动。空格发球和攻球，J 搓球，K 快攻，高球可扣杀。左右键调方向，前后键改变长短。提示变绿时可提前按一次击球键。H 开关指引。','发球先在自己台面反弹，再过网落到对面台面。发球擦网入台重发。相持球等在己方台面反弹一次后击球，连续弹两次、未上台或下网失分。','默认先得 11 分且领先 2 分获胜。每两分换发，双方都到赛点分数以后每分换发。']},
  landlord:{title:'双人斗地主',where:'致真楼 · 117 · 公共教室',site:'致真楼',place:'117 公共教室',tag:'叫地主 · 亮底牌',
   help:['一副 54 张牌，每人发 17 张。另 17 张本局封存，3 张作为底牌。轮流叫分，每人一次，可不叫或加叫到 3 分。都不叫则换先手重发。','最高分者为地主，公开并收走 3 张底牌，先出牌。跟牌必须同牌型、同张数且点数更大，炸弹和王炸除外。对方不要就可重新领出。先出完手牌者胜。','支持单张、对子、三张、三带一或一对、顺子、连对、飞机及带单或带对、四带二单或两对、炸弹、王炸。顺子至少五张，连对至少三对，连续牌不含 2 和王。','点牌或滑过选牌，再次点可取消。提示可循环选出合法牌型。炸弹、王炸、春天或反春天各翻倍。分数只用于本房间。']},
  chess:{title:'中国象棋',where:'博雅楼 · 210 · 多媒体教室',site:'博雅楼',place:'210 多媒体教室',tag:'红方先行 · 将死胜',
   help:['你的棋子在下方，红方先走。点选棋子会显示合法去处，再点目标完成走子。','马走日、象走田，注意蹩马腿和塞象眼。象不过河，士和将帅不出九宫。炮隔一子吃子，兵卒过河可横走。不能送将或让将帅照面。','将死或困毙对方即胜。休闲规则采用同一局面第三次出现或连续 120 步未吃子判和，不另判长将长捉。可向对方申请悔棋或和棋。按 T 切换立体棋盘。']},
  gomoku:{title:'五子棋',where:'致善楼 · 102 · 研讨室',site:'致善楼',place:'102 研讨室',tag:'黑方先行 · 五连胜',
   help:['黑方先手，在 15 × 15 个交叉点上交替落子。点空位即可落子，细环标记最近一手。','横、竖、斜任一方向连成五枚及以上获胜。自由规则，无禁手。棋盘下满仍未决出胜负为和棋。','可申请悔棋或和棋，由对手确认。悔棋会回到申请人上一次落子之前。按 T 切换立体棋盘。']}
 };
 const positionNames=['控卫','分卫','小前','大前','中锋'];
 function rallyLineup(chosen){
  const all=['frog','mouse','little','pink','soy'];
  const order=chosen.map((p,t)=>[p,...all.filter(q=>q!==p),all[(t+2)%5]]);
  return Array.from({length:12},(_,j)=>order[j%2][j>>1])
 }
 function lineup(chosen,mode){
  const all=['frog','mouse','little','pink','soy'];
  const order=prefix=>{
   const set=prefix.map((x,k)=>all.includes(x)?x:all[k]);
   return [...set,...all.filter(a=>!set.includes(a))].slice(0,5)
  };
  return order(mode==='coop'?[chosen[0],chosen[1]]:[chosen[0]]).concat(order([mode==='coop'?'pink':chosen[1]||'mouse']))
 }
 const table=(kind,first)=>({kind,first,turn:first,step:0,last:null,end:null});
 function finish(g,winner,why,points=1){g.end={winner,why,points:winner<0?0:points}}
 function gomoku(first=0){return {...table('gomoku',first),board:Array(225).fill(0),line:null}}
 function put(g,p){
  if(!valid(p,225)||g.board[p])return '请在空的交叉点落子';
  const mark=1+(g.turn^g.first),x=p%15,y=p/15|0;
  g.board[p]=mark;g.last=p;g.step++;
  for(const [a,b] of [[1,0],[0,1],[1,1],[1,-1]]){
   const line=[p];
   for(const sign of [-1,1])for(let i=1;i<15;i++){
    const u=x+sign*i*a,v=y+sign*i*b,k=v*15+u;
    if(!valid(u,15)||!valid(v,15)||g.board[k]!==mark)break;
    if(sign<0)line.unshift(k);else line.push(k)
   }
   if(line.length>=5){g.line=line;finish(g,g.turn,'五子连珠');break}
  }
  if(!g.end&&!g.board.includes(0))finish(g,-1,'棋盘已满');g.turn^=1;
 }
 // Red pieces have positive signs. Coordinates are always in red's orientation.
 function chess(first=0){
  const board=Array(90).fill(0);
  for(let i=0;i<9;i++){
   const p=[5,4,3,2,1,2,3,4,5][i];
   board[i]=-p;board[81+i]=p;
   if(!(i%2)){board[27+i]=-7;board[54+i]=7}
   if(i===1||i===7){board[18+i]=-6;board[63+i]=6}
  }
  const g={...table('chess',first),board,plies:0,quiet:0,taken:[[],[]],check:false,history:{}};
  g.history[key(g)]=1;
  return g
 }
 const key=g=>g.turn+'|'+g.board.join(',');
 const side=g=>g.first===g.turn?1:-1;
 function path(b,a,t){
  const delta=a%9===t%9?9:1;
  let count=0;for(let j=Math.min(a,t)+delta;j<Math.max(a,t);j+=delta)if(b[j])count++;
  return count
 }
 function reachable(b,a,t,s){
  const u=a%9,v=a/9|0,x=t%9,y=t/9|0,dx=x-u,dy=y-v,ax=Math.abs(dx),ay=Math.abs(dy);
  const palace=x>=3&&x<=5&&(s===1?y>=7:y<=2);
  switch(Math.abs(b[a])){
   case 1:return (ax+ay===1&&palace)||(!ax&&b[t]===-s&&!path(b,a,t));
   case 2:return palace&&ax===1&&ay===1;
   case 3:return ax===2&&ay===2&&(s===1?y>=5:y<=4)&&!b[(a+t)/2];
   case 4:return (ax===2&&ay===1&&!b[a+dx/2])||(ay===2&&ax===1&&!b[a+9*dy/2]);
   case 5:return (!ax||!ay)&&!path(b,a,t);
   case 6:return (!ax||!ay)&&path(b,a,t)===(b[t]?1:0);
   case 7:return (!ax&&dy===-s)||(!ay&&ax===1&&(s===1?v<=4:v>=5));
  }
  return false
 }
 function danger(b,s){
  const t=b.indexOf(s);if(t<0)return true;
  for(let i=0;i<90;i++)if(b[i]*s<0&&reachable(b,i,t,-s))return true;
  return false
 }
 function legal(b,a,t,s){
  if(!valid(a,90)||!valid(t,90)||b[a]*s<=0||b[t]*s>0||!reachable(b,a,t,s)||b[t]===-s)return false;
  const old=b[t];b[t]=b[a];b[a]=0;const safe=!danger(b,s);b[a]=b[t];b[t]=old;return safe
 }
 function hasMove(b,s){
  for(let i=0;i<90;i++)if(b[i]*s>0)for(let t=0;t<90;t++)if(legal(b,i,t,s))return true;
  return false
 }
 function move(g,a,t){
  const b=g.board,s=side(g);
  if(!legal(b,a,t,s))return '这一步不合法，请检查走法和将帅安全';
  const old=b[t];if(old)g.taken[g.turn].push(old);
  b[t]=b[a];b[a]=0;g.last=[a,t];g.turn^=1;g.step++;g.plies++;
  g.quiet=old?0:g.quiet+1;g.check=danger(b,-s);
  const k=key(g);g.history[k]=(g.history[k]||0)+1;
  if(!hasMove(b,-s))finish(g,1-g.turn,g.check?'将死':'困毙');
  else if(g.history[k]>=3||g.quiet>=120)finish(g,-1,g.quiet>=120?'连续 120 步无吃子':'三次重复局面')
 }
 const rank=c=>c<52?c>>2:c-39;
 const order=(a,b)=>rank(b)-rank(a)||a-b;
 const ranks=['3','4','5','6','7','8','9','10','J','Q','K','A','2','小王','大王'];
 const patternNames=['单张','对子','三张','三带一','三带一对','顺子','连对','飞机','飞机带单','飞机带对','四带二','四带两对','炸弹','王炸'];
 function bins(cards){const groups=Array.from({length:15},()=>[]);for(const c of cards)groups[rank(c)].push(c);return groups}
 function pattern(cards){
  if(!Array.isArray(cards)||cards.length<1||cards.length>20||!cards.every(c=>valid(c,54))||new Set(cards).size!==cards.length)return null;
  const n=cards.length,g=bins(cards).map(a=>a.length),rs=g.flatMap((v,i)=>v?[i]:[]);
  const count=rs.length,max=rs[count-1],has=m=>g.indexOf(m),consecutive=max<12&&max-rs[0]===count-1;
  const make=(type,value=max)=>({type,name:patternNames[type],value,n});
  if(n===2&&g[13]&&g[14])return make(13);
  if(count===1)return make(n===4?12:n-1);
  if(n===4&&has(3)>=0)return make(3,has(3));
  if(n===5&&has(3)>=0&&has(2)>=0)return make(4,has(3));
  if(n===6&&has(4)>=0)return make(10,has(4));
  if(n===8&&has(4)>=0&&count===3&&rs.filter(x=>g[x]===2).length===2)return make(11,has(4));
  if(consecutive&&n>=5&&count===n)return make(5);
  if(consecutive&&count>=3&&rs.every(x=>g[x]===2))return make(6);
  if(consecutive&&count>=2&&rs.every(x=>g[x]===3))return make(7);
  for(const m of [4,5]){
   if(n%m||n/m<2)continue;
   const size=n/m;
   for(let hi=11;hi>=size-1;hi--){
    const lo=hi-size+1;
    if(g.slice(lo,hi+1).some(v=>v!==3))continue;
    const extra=rs.filter(r=>r<lo||r>hi);
    if(m===4&&extra.every(r=>g[r]<=3))return make(8,hi);
    if(m===5&&extra.every(r=>g[r]===2))return make(9,hi)
   }
  }
  return null
 }
 function beats(next,prev){
  if(!next)return false;
  if(!prev)return true;
  if(next.type===prev.type)return next.n===prev.n&&next.value>prev.value;
  return next.type>=12&&next.type>prev.type
 }
 // Generate legal suggestions by rank, keeping whole bombs whenever possible.
 function hints(hand,prev){
  const b=bins(hand),out=[],seen=new Set();
  const add=cards=>{
   const p=pattern(cards);if(!beats(p,prev))return;
   const k=p.type+':'+p.n+':'+p.value;if(seen.has(k))return;
   seen.add(k);
   const n=cards.length,small=bins(cards);
   let cuts=0;
   b.forEach((g,k)=>{if(small[k].length&&small[k].length<g.length)cuts+=g.length===4?12:g.length});
   out.push({cards:cards.slice().sort(order),p,cuts})
  };
  const attach=(cards,lo,hi,num,pairs)=>{
   const wings=[];
   const idx=b.map((_,i)=>i).filter(i=>i<lo||i>hi).sort((i,j)=>b[i].length-b[j].length||i-j);
   for(const i of idx){
    if(pairs&&b[i].length>=2)wings.push(...b[i].slice(0,2));
    if(!pairs)wings.push(...b[i].slice(0,Math.min(num-wings.length,3)));
    if(wings.length===num){add(cards.concat(wings));return}
   }
  };
  for(let i=0;i<15;i++){
   for(let m=1;m<=Math.min(b[i].length,4);m++){
    const cards=b[i].slice(0,m);add(cards);
    if(m>=3){attach(cards,i,i,m-2,false);attach(cards,i,i,2*(m-2),true)}
    if(m===4)continue;
    for(let j=i+1;j<12&&b[j].length>=m;j++){
     cards.push(...b[j].slice(0,m));add(cards);
     if(m===3){attach(cards,i,j,j-i+1,false);attach(cards,i,j,2*(j-i+1),true)}
    }
   }
  }
  if(b[13].length&&b[14].length)add([52,53]);
  const worth=a=>a.p.n===hand.length?-500:(a.p.type>=12?130:0)+a.p.value+a.cuts*3-(prev?0:a.p.n*2.9);
  return out.sort((a,b)=>worth(a)-worth(b)).map(a=>a.cards)
 }
 function deal(first,random,round=1){
  const deck=Array.from({length:54},(_,i)=>i);
  for(let i=53;i>0;i--){const j=random(i+1);[deck[i],deck[j]]=[deck[j],deck[i]]}
  return {...table('landlord',first),round,phase:'bid',hands:[deck.slice(0,17).sort(order),deck.slice(17,34).sort(order)],bottom:deck.slice(34,37).sort(order),bid:[null,null],lord:null,stake:0,mult:1,played:[0,0],lead:null,trail:[null,null],spring:'',discard:[]}
 }
 function bid(g,v,rand){
  if(!valid(v,4)||(v>0&&v<=g.stake))return '请叫更高分，或选择不叫';
  const i=g.turn;g.bid[i]=v;g.stake=Math.max(v,g.stake);g.step++;
  if(v!==3&&g.bid[1-i]===null){g.turn=1-i;return}
  if(!g.stake){const step=g.step;Object.assign(g,deal(1-g.first,rand,g.round+1));g.step=step;return}
  g.lord=g.bid.indexOf(g.stake);g.phase='play';g.turn=g.lord;
  g.hands[g.lord].push(...g.bottom);g.hands[g.lord].sort(order)
 }
 function play(g,m){
  const i=g.turn,h=g.hands[i];
  if(m.op==='pass'){
   if(!g.lead)return '轮到你领出，不能不要';
   g.trail[i]={pass:true};g.lead=null;g.turn=1-i;g.step++;return
  }
  const list=m.cards,p=pattern(list);
  if(!p||list.some(c=>!h.includes(c)))return '选中的牌不能组成合法牌型';
  if(!beats(p,g.lead?.pattern))return '需要更大的同型牌或炸弹';
  const pick=new Set(list);
  g.hands[i]=h.filter(c=>!pick.has(c));g.discard.push(...list);
  if(!g.lead)g.trail[1-i]=null;
  g.trail[i]=g.lead={pattern:p,cards:list.slice().sort(order),by:i};
  if(p.type>=12)g.mult*=2;
  g.played[i]++;g.step++;g.turn=1-i;
  if(!g.hands[i].length){
   if(i===g.lord&&g.played[1-i]===0)g.spring='春天';
   if(i!==g.lord&&g.played[g.lord]===1)g.spring='反春天';
   if(g.spring)g.mult*=2;
   finish(g,i,(i===g.lord?'地主':'农民')+'出完手牌'+(g.spring?' · '+g.spring:''),g.stake*g.mult)
  }
 }
 function action(g,i,m,rand){
  if(g.end)return '本局已结束';
  if(i!==g.turn)return '还没轮到你';
  if(g.kind==='chess'&&m.op==='move')return move(g,m.from,m.to);
  if(g.kind==='gomoku'&&m.op==='put')return put(g,m.at);
  if(g.kind==='landlord'){
   if(g.phase==='bid'&&m.op==='bid')return bid(g,m.value,rand);
   if(g.phase==='play'&&['play','pass'].includes(m.op))return play(g,m)
  }
  return '当前不支持这项操作'
 }
 function view(g,i){
  if(g.kind==='landlord'){
   const {hands,bottom,discard,...safe}=g;
   return {...safe,hand:hands[i],bottom:g.phase==='bid'?[]:bottom,counts:hands.map(h=>h.length),playedCards:discard}
  }
  const {history,...rest}=g;return rest
 }
 return {GAMES,lineup,rallyLineup,positionNames,table,finish,valid,chess,gomoku,deal,action,view,legal,danger,hasMove,side,rank,ranks,order,pattern,beats,hints}
})();
if(typeof module!=='undefined')module.exports=CampusRules;

