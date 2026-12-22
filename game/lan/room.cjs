/* Local room logic. Shared between the Windows service and the portable HTML.
   Wrappers own transport, credentials and optional practice opponents. */
'use strict';
module.exports=function createRoom({R,S,F,N,grounds,randomBytes,randomInt,getLinks,getPort,hasMap,beforeStep}){
const newPin=()=>String(randomInt(100000,1000000));
const actors=['frog','mouse','little','pink','soy'],heights=[1.62,1.36,1.21,1.61,1.52];
const seats=[null,null];
let pin=newPin(),kind='badminton',stage='lobby',game=null,ask=null,pauseBy=-1,mid=0,delay=0,version=0;
let first=0,log=[],suggestion=null,suggestionCourt=0,records={},rewind=[],lastNetwork=0;
const live=()=>stage==='play'&&!game.end;
let court=0;
let fullMode='versus',fullLength=60;
const netFormats={volleyball:15,tennis:7,pingpong:11};
const sport=()=>R.GAMES[kind].sport;
const engine=()=>kind==='full'?F:R.GAMES[kind].net?N:S;
const recKey=()=>kind==='full'&&fullMode==='coop'?'fullCoop':kind;
const stopped=()=>pauseBy>=0||!seats.every(p=>p?.ws&&p?.awake);
const safeName=(s,i)=>typeof s==='string'&&s.trim()?Array.from(s.trim().replace(/[\u0000-\u001F\u007F-\u009F<>/&"'\\\u202a-\u202e\u2066-\u2069]/g,'')).slice(0,10).join('')||('同学 '+(i+1)):('同学 '+(i+1));
function send(ws,data){
 if(ws?.readyState===1)ws.send(JSON.stringify(data,(_,v)=>typeof v==='number'&&!Number.isInteger(v)?Math.round(v*10000)/10000:v))
}
function error(ws,txt,code='invalid'){send(ws,{type:'error',txt,code})}
function say(txt,i=-1){
 log.push({txt,i,t:Date.now()});if(log.length>4)log.shift()
}
function state(i){
 const players=seats.map(p=>p?{name:p.name,avatar:p.avatar,online:!!p.ws,ready:p.ready,awake:p.awake,score:p.score,wins:p.wins}:null);
 return {type:'room',version,players,seat:i,kind,stage,court,fullMode,fullLength,netFormat:netFormats[kind],mid,delay,suggestion,suggestionCourt,pauseBy,ask,log,records,hasMap:hasMap(),
  ...(i===0?{pin,links:getLinks().map(a=>({name:a.name,addr:'http://'+a.ip+':'+getPort()+'/'}))}:{}),
  game:game?(sport()?engine().view(game):R.view(game,i)):null}
}
function sync(){
 version++;
 for(let i=0;i<2;i++)if(seats[i]?.ws)send(seats[i].ws,state(i))
}
function syncSport(){
 const payload={type:'frame',mid,delay,game:engine().view(game)};
 for(const p of seats)if(p?.ws&&p.ws.bufferedAmount<32000)send(p.ws,payload)
}
function seated(ws){return ws.index>=0&&seats[ws.index]?.ws===ws}
function start(){
 first=records[recKey()]?.rounds%2||0;mid++;ask=null;pauseBy=-1;rewind=[];stage='play';suggestion=null;suggestionCourt=0;
 game=kind==='full'?F.start(first,seats.map(p=>p.avatar),fullMode,fullLength,randomInt(1,2147483647)):
  R.GAMES[kind].net?N.start(kind,first,seats.map(p=>p.avatar),netFormats[kind]):
  sport()?S.start(kind,first,seats.map(p=>heights[actors.indexOf(p.avatar)])):
  kind==='landlord'?R.deal(first,randomInt):kind==='chess'?R.chess(first):R.gomoku(first);
 delay=sport()?3:0;
 for(let p of seats){p.ready=false;p.awake=!sport()}
 say(R.GAMES[kind].title+'开局');sync()
}
function finish(){
 if(!live()&&stage==='play'&&game.end){
  const {winner,why,points}=game.end;stage='result';ask=null;pauseBy=-1;delay=0;
  const key=recKey();
  if(!records[key])records[key]={rounds:0,wins:[0,0]};
  const r=records[key];r.rounds++;
  if(winner>=0){
   r.wins[winner]++;
   for(let j=0;j<2;j++)if((kind==='full'?game.teams[j]:j)===winner){seats[j].score+=points;seats[j].wins++}
  }
  say(why,winner);sync();return true
 }
 return false
}
function lobby(next=kind){
 if(next!==kind&&!(next==='full'&&kind==='hoops')&&!(next==='hoops'&&kind==='full'))court=0;
 kind=next;stage='lobby';game=null;ask=null;pauseBy=-1;delay=0;rewind=[];suggestion=null;suggestionCourt=0;
 for(const p of seats)if(p){p.ready=false;p.awake=true}
}
function remove(i,txt){
 const p=seats[i];if(!p)return;
 const ws=p.ws;seats[i]=null;
 if(ws){ws.index=-1;send(ws,{type:'bye',txt});ws.close(1000)}
 if(i===1)pin=newPin();
 records={};for(const p of seats)if(p){p.score=0;p.wins=0}
 lobby();say('座位已空出',i);sync()
}
const tries=new Map();
function join(ws,m){
 if(seated(ws))return;
 let i=seats.findIndex(p=>p&&p.token===m.token);
 if(i===0&&ws.ip!=='127.0.0.1')return error(ws,'请在开房电脑上恢复房主座位','closed');
 if(i<0){
  if(m.token)return error(ws,'原房间已关闭或座位已释放，请重新加入。','expired');
  if(m.host&&ws.ip==='127.0.0.1'){
   if(seats[0]?.ws)return error(ws,'本机已有房主窗口，请回到该窗口，或选择朋友席加入。','busy');
   i=0
  }else{
   const now=Date.now();
   const recent=(tries.get(ws.ip)||[]).filter(t=>now-t<30000);
   if(recent.length>=8)return error(ws,'输入次数较多，请稍后再试。','wait');
   if(m.pin!==pin){recent.push(now);tries.set(ws.ip,recent);return error(ws,'房间码不正确，请让房主核对当前六位数字。','pin')}
   if(!seats[0])return error(ws,'请等待开房电脑进入大厅。','busy');
   if(seats[1])return error(ws,'两席已满。请在原窗口重连，或让房主释放朋友席。','busy');
   i=1
  }
 }
 let p=seats[i];
 if(!p){
  const avatar=actors.includes(m.avatar)?m.avatar:actors[i];
  p=seats[i]={ws:null,name:safeName(m.name,i),avatar,token:randomBytes(24).toString('hex'),ready:false,awake:true,score:0,wins:0,chatAt:0};
  say(p.name+' 已入座',i)
 }else{
  if(p.ws){p.ws.index=-1;send(p.ws,{type:'bye',txt:'这个座位已在另一个窗口恢复。'});p.ws.close(1000)}
  p.awake=!(live()&&sport());if(!p.awake)delay=2.3
 }
 ws.index=i;p.ws=ws;p.gone=0;ws.joined=true;
 send(ws,{type:'welcome',token:p.token,seat:i});sync()
}
function close(ws){
 if(!seated(ws))return;
 const i=ws.index,p=seats[i];
 p.ws=null;p.gone=Date.now();p.ready=false;p.awake=false;
 if(live()&&sport()){engine().clear(game,0);engine().clear(game,1);delay=2.3}
 say('正在重连',i);sync()
}
function onMessage(ws,m){
 if(!m||typeof m!=='object'||Array.isArray(m))return;
 if(m.op==='ping'){send(ws,{type:'pong',time:m.time});return}
 if(m.op==='join'){join(ws,m);return}
 if(!seated(ws))return;
 const i=ws.index,p=seats[i],q=seats[1-i],fail=txt=>error(ws,txt);
 if(m.op==='sync'){send(ws,state(i));return}
 if(m.op==='wake'&&m.mid===mid&&live()&&!p.awake){p.awake=true;sync();return}
 if(m.op==='leave'){remove(i,'已离开房间');return}
 if(m.op==='resetGuest'&&i===0){if(q)remove(1,'房主已释放这个座位。');else{pin=newPin();sync()}return}
 if(m.op==='say'&&R.valid(m.id,8)&&Date.now()-p.chatAt>1300){
  p.chatAt=Date.now();for(const seat of seats)send(seat?.ws,{type:'say',id:m.id,i});return
 }
 if(m.op==='pose'&&stage==='lobby'&&q?.ws&&m.pose&&(!p.poseAt||performance.now()-p.poseAt>40)){
  const {x,y,z,r,mode,actor}=m.pose;
  if(![x,y,z,r].every(Number.isFinite)||Math.abs(x)>1400||Math.abs(z)>1200||y< -25||y>240||Math.abs(r)>1e5||
   !actors.includes(actor)||!['Idle','Wave','Walk','Run','Fly','Hover'].includes(mode))return;
  p.poseAt=performance.now();send(q.ws,{type:'peer',pose:{x,y,z,r,mode,actor},name:p.name});return
 }
 if(m.op==='lobby'&&stage==='result'&&m.mid===mid){lobby();sync();return}
 if(stage!=='play'){
  if(m.op==='profile'&&stage==='lobby'&&!p.ready){
   if(actors.includes(m.avatar))p.avatar=m.avatar;
   if(typeof m.name==='string')p.name=safeName(m.name,i);
   if(q)q.ready=false;
   sync();return
  }
  if(m.op==='netMode'&&stage==='lobby'&&R.GAMES[kind].net&&i===0&&m.kind===kind){
   if(!R.GAMES[kind].formats.some(([n])=>n===m.format))return;
   if(netFormats[kind]!==m.format){netFormats[kind]=m.format;lobby(kind);say('已更换赛制',0)}
   sync();return
  }
  if(m.op==='teamMode'&&stage==='lobby'&&kind==='full'&&i===0){
   if(!['versus','coop'].includes(m.mode)||![60,120,180].includes(m.length))return;
   if(fullMode!==m.mode||fullLength!==m.length){
    fullMode=m.mode;fullLength=m.length;lobby('full');say(fullMode==='coop'?'同队合作':'各带一队',0)
   }
   sync();return
  }
  if(m.op==='pick'&&stage==='lobby'&&Object.hasOwn(R.GAMES,m.kind)){
   if(i===1){
    const desired=grounds.valid(m.kind,m.court)?m.court:kind===m.kind?court:0;
    if(kind!==m.kind||court!==desired){suggestion=m.kind;suggestionCourt=desired;say('想玩'+R.GAMES[m.kind].title,i)}
    else {suggestion=null;suggestionCourt=0}
   }else{lobby(m.kind);if(grounds.valid(kind,m.court))court=m.court}
   sync();return
  }
  if(m.op==='ready'&&m.kind===kind&&m.mid===mid&&m.stage===stage){
   if(m.court!=null&&m.court!==court){sync();return}
   if(R.GAMES[kind].net&&m.format!==netFormats[kind]){sync();return}
   if(kind==='full'&&(m.mode!==fullMode||m.length!==fullLength)){sync();return}
   p.ready=m.on===true;
   if(p.ready&&q?.ready&&q.ws)start();else sync();return
  }
  return
 }
 if(m.mid!==mid)return;
 if(m.op==='quit'){
  R.finish(game,kind==='full'?1-game.teams[i]:1-i,kind==='full'?(game.mode==='coop'?'我方认输':'一方认输'):'一方认输',kind==='landlord'?Math.max(1,game.stake)*game.mult:1);
  game.end.resigned=i;finish();return
 }
 if(m.op==='pause'&&sport()){
  if(pauseBy===-1){pauseBy=i;engine().clear(game,0);engine().clear(game,1)}
  else {pauseBy=-1;delay=2.3}
  sync();return
 }
 if(stopped()||delay>0)return;
 if(sport()){
  if(m.op==='input')engine().steer(game,i,m);
  if(m.op==='act')engine().action(game,i,m);
  if(m.op==='stop')engine().clear(game,i);
  return
 }
 if(m.op==='answer'&&ask&&ask.by!==i&&m.ask===ask.id){
  const {what,by}=ask;ask=null;
  if(m.ok===true){
   if(what==='draw'){R.finish(game,-1,'双方同意和棋');finish();return}
   const n=rewind.findLastIndex(r=>r.turn===by);
   if(n>=0){
    const old=game.step;game=rewind[n];game.step=old+1;rewind.length=n;
    say('已撤回至上次落子前',by)
   }
  }else say('对方保留当前局面',i);
  sync();return
 }
 if(m.op==='cancelAsk'&&ask?.by===i){ask=null;sync();return}
 if(ask)return fail('请先处理对方的申请');
 if(m.step!==game.step)return fail('局面已更新，请重新选择');
 if(m.op==='ask'&&kind!=='landlord'&&['undo','draw'].includes(m.what)){
  if(m.what==='undo'&&!rewind.some(r=>r.turn===i))return fail('你还没有走棋');
  ask={by:i,what:m.what,id:version+1};sync();return
 }
 const prev=kind==='landlord'?null:structuredClone(game);
 const msg=R.action(game,i,m,randomInt);
 if(msg)return fail(msg);
 if(prev){rewind.push(prev);if(rewind.length>16)rewind.shift()}
 if(!finish())sync()
}
let last=performance.now(),acc=0;
const step=1/90;
function pump(now=performance.now()){
 const delta=Math.min(.2,(now-last)/1000);last=now;
 if(!live()||!sport()||stopped()){acc=0;return}
 acc+=delta;
 while(acc>=step){
  acc-=step;
  if(delay>0)delay=delay<=step+1e-8?0:delay-step;else {beforeStep?.(game,step);engine().tick(game,step)}
  if(game.end){finish();return}
 }
 if(now-lastNetwork>=30){lastNetwork=now;syncSport()}
}

return {onMessage,close,seated,sync,remove,pump,lobby,tries,seats,
 get pin(){return pin},get mid(){return mid},get stage(){return stage},
 get game(){return game},get ask(){return ask},get kind(){return kind},
 get mode(){return fullMode},get length(){return fullLength},get format(){return netFormats[kind]},
 get delay(){return delay},get paused(){return live()&&stopped()}};
};
