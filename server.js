const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static("public"));
app.get("/health", (_, res) => res.json({ ok: true, app: "MONOPOLY UZ" }));

const START_CASH = 1500;
const MAX_PLAYERS = 4;
const BOARDS = { uzbekistan: [
  {name:"START",type:"start"},
  {name:"Toshkent ko‘chasi",type:"property",price:60,rent:2,color:"#8b6b4a"},
  {name:"Community Chest",type:"chest"},
  {name:"Samarqand ko‘chasi",type:"property",price:60,rent:4,color:"#8b6b4a"},
  {name:"Daromad solig‘i",type:"tax",amount:200},
  {name:"Toshkent vokzali",type:"rail",price:200,rent:25},
  {name:"Buxoro ko‘chasi",type:"property",price:100,rent:6,color:"#9bc7df"},
  {name:"Chance",type:"chance"},
  {name:"Xiva ko‘chasi",type:"property",price:100,rent:6,color:"#9bc7df"},
  {name:"Nukus ko‘chasi",type:"property",price:120,rent:8,color:"#9bc7df"},
  {name:"Qamoqxona / Mehmon",type:"jail"},
  {name:"Andijon ko‘chasi",type:"property",price:140,rent:10,color:"#d94b55"},
  {name:"Elektr stansiyasi",type:"utility",price:150,rent:0},
  {name:"Namangan ko‘chasi",type:"property",price:140,rent:10,color:"#d94b55"},
  {name:"Farg‘ona ko‘chasi",type:"property",price:160,rent:12,color:"#d94b55"},
  {name:"Samarqand vokzali",type:"rail",price:200,rent:25},
  {name:"Qarshi ko‘chasi",type:"property",price:180,rent:14,color:"#f29b45"},
  {name:"Community Chest",type:"chest"},
  {name:"Termiz ko‘chasi",type:"property",price:180,rent:14,color:"#f29b45"},
  {name:"Jizzax ko‘chasi",type:"property",price:200,rent:16,color:"#f29b45"},
  {name:"Bepul to‘xtash",type:"parking"},
  {name:"Guliston ko‘chasi",type:"property",price:220,rent:18,color:"#e65d9e"},
  {name:"Chance",type:"chance"},
  {name:"Urganch ko‘chasi",type:"property",price:220,rent:18,color:"#e65d9e"},
  {name:"Navoiy ko‘chasi",type:"property",price:240,rent:20,color:"#e65d9e"},
  {name:"Buxoro vokzali",type:"rail",price:200,rent:25},
  {name:"Olmaliq ko‘chasi",type:"property",price:260,rent:22,color:"#e54b45"},
  {name:"Angren ko‘chasi",type:"property",price:260,rent:22,color:"#e54b45"},
  {name:"Suv ta’minoti",type:"utility",price:150,rent:0},
  {name:"Chirchiq ko‘chasi",type:"property",price:280,rent:24,color:"#e54b45"},
  {name:"Qamoqxonaga boring",type:"gotojail"},
  {name:"Yunusobod ko‘chasi",type:"property",price:300,rent:26,color:"#b5a0df"},
  {name:"Chilonzor ko‘chasi",type:"property",price:300,rent:26,color:"#b5a0df"},
  {name:"Community Chest",type:"chest"},
  {name:"Mirzo Ulug‘bek ko‘chasi",type:"property",price:320,rent:28,color:"#b5a0df"},
  {name:"Toshkent City vokzali",type:"rail",price:200,rent:25},
  {name:"Chance",type:"chance"},
  {name:"Amir Temur xiyoboni",type:"property",price:350,rent:35,color:"#343a63"},
  {name:"Hashamat solig‘i",type:"tax",amount:100},
  {name:"Mustaqillik maydoni",type:"property",price:400,rent:50,color:"#343a63"}
], classic: [
{name:"GO",type:"start"},{name:"Mediterranean Avenue",type:"property",price:60,rent:2,color:"#8b6b4a"},{name:"Community Chest",type:"chest"},{name:"Baltic Avenue",type:"property",price:60,rent:4,color:"#8b6b4a"},{name:"Income Tax",type:"tax",amount:200},{name:"Reading Railroad",type:"rail",price:200,rent:25},{name:"Oriental Avenue",type:"property",price:100,rent:6,color:"#9bc7df"},{name:"Chance",type:"chance"},{name:"Vermont Avenue",type:"property",price:100,rent:6,color:"#9bc7df"},{name:"Connecticut Avenue",type:"property",price:120,rent:8,color:"#9bc7df"},
{name:"Jail / Just Visiting",type:"jail"},{name:"St. Charles Place",type:"property",price:140,rent:10,color:"#d94b55"},{name:"Electric Company",type:"utility",price:150,rent:0},{name:"States Avenue",type:"property",price:140,rent:10,color:"#d94b55"},{name:"Virginia Avenue",type:"property",price:160,rent:12,color:"#d94b55"},{name:"Pennsylvania Railroad",type:"rail",price:200,rent:25},{name:"St. James Place",type:"property",price:180,rent:14,color:"#f29b45"},{name:"Community Chest",type:"chest"},{name:"Tennessee Avenue",type:"property",price:180,rent:14,color:"#f29b45"},{name:"New York Avenue",type:"property",price:200,rent:16,color:"#f29b45"},
{name:"Free Parking",type:"parking"},{name:"Kentucky Avenue",type:"property",price:220,rent:18,color:"#e65d9e"},{name:"Chance",type:"chance"},{name:"Indiana Avenue",type:"property",price:220,rent:18,color:"#e65d9e"},{name:"Illinois Avenue",type:"property",price:240,rent:20,color:"#e65d9e"},{name:"B. & O. Railroad",type:"rail",price:200,rent:25},{name:"Atlantic Avenue",type:"property",price:260,rent:22,color:"#e4d34a"},{name:"Ventnor Avenue",type:"property",price:260,rent:22,color:"#e4d34a"},{name:"Water Works",type:"utility",price:150,rent:0},{name:"Marvin Gardens",type:"property",price:280,rent:24,color:"#e4d34a"},
{name:"Go To Jail",type:"gotojail"},{name:"Pacific Avenue",type:"property",price:300,rent:26,color:"#269b58"},{name:"North Carolina Avenue",type:"property",price:300,rent:26,color:"#269b58"},{name:"Community Chest",type:"chest"},{name:"Pennsylvania Avenue",type:"property",price:320,rent:28,color:"#269b58"},{name:"Short Line",type:"rail",price:200,rent:25},{name:"Chance",type:"chance"},{name:"Park Place",type:"property",price:350,rent:35,color:"#2876c7"},{name:"Luxury Tax",type:"tax",amount:100},{name:"Boardwalk",type:"property",price:400,rent:50,color:"#2876c7"}
] };
const board = BOARDS.uzbekistan;

const rooms = new Map();
const randCode = () => crypto.randomBytes(3).toString("hex").toUpperCase();
const pub = room => ({
  code: room.code, players: room.players, board: room.board, mapId: room.mapId,
  owners: room.owners, current: room.current, started: room.started,
  log: room.log.slice(-30), pending: room.pending, winner: room.winner, lastDice: room.lastDice || null
});
function log(room, msg) { room.log.push(msg); if(room.log.length>80) room.log.shift(); }
function broadcast(room) { io.to(room.code).emit("state", pub(room)); }
function player(room, id) { return room.players.find(p=>p.id===id); }
function nextTurn(room) {
  if(room.winner) return;
  let alive = room.players.filter(p=>!p.bankrupt);
  if(alive.length===1) { room.winner=alive[0].id; log(room, `${alive[0].name} g‘olib bo‘ldi!`); return; }
  for(let n=0;n<room.players.length;n++){
    room.current=(room.current+1)%room.players.length;
    if(!room.players[room.current].bankrupt) break;
  }
  room.pending=null;
}
function pay(room, from, to, amount) {
  const p=player(room,from);
  if(!p || p.bankrupt) return;
  p.cash-=amount;
  if(to==="bank") { log(room, `${p.name} bankka ${amount} to‘ladi.`); }
  else {
    const receiver=player(room,to);
    if(receiver) { receiver.cash+=amount; log(room, `${p.name} ${receiver.name}ga ${amount} to‘ladi.`); }
  }
  if(p.cash<0){ p.bankrupt=true; log(room, `${p.name} bankrot bo‘ldi.`); }
}
function resolveSquare(room,p){
  const sq=room.board[p.pos], owner=room.owners[p.pos];
  if(sq.type==="property"||sq.type==="rail"||sq.type==="utility"){
    if(owner===undefined){
      room.pending={type:"buy",player:p.id,index:p.pos,price:sq.price};
      log(room, `${p.name} ${sq.name} katagiga tushdi. Sotib olish mumkin.`);
    } else if(owner!==p.id){
      let rent=sq.rent;
      if(sq.type==="rail"){
        const count=room.owners.filter((o,i)=>o===owner&&room.board[i].type==="rail").length;
        rent=25*Math.pow(2,count-1);
      } else if(sq.type==="utility"){
        const count=room.owners.filter((o,i)=>o===owner&&room.board[i].type==="utility").length;
        rent=(room.lastRoll||7)*(count===2?10:4);
      }
      pay(room,p.id,owner,rent);
    } else log(room, `${p.name} o‘z mulkiga tushdi.`);
  } else if(sq.type==="tax") pay(room,p.id,"bank",sq.amount);
  else if(sq.type==="gotojail"){ p.pos=10;p.inJail=true;p.jailTurns=0;log(room,`${p.name} qamoqxonaga yuborildi.`); }
  else if(sq.type==="chance"||sq.type==="chest"){
    const cards=sq.type==="chance"?[
      {t:"Oldinga 3 katak",v:3},{t:"Bankdan 100 bonus",cash:100},{t:"Jarima: 50",cash:-50},{t:"START ga qayting",pos:0}
    ]:[
      {t:"Sovg‘a: 100",cash:100},{t:"Ta’mirlash xarajati: 50",cash:-50},{t:"Bankdan 50 bonus",cash:50},{t:"Xayriya: 25",cash:-25}
    ];
    const c=cards[Math.floor(Math.random()*cards.length)];
    log(room, `${sq.type==="chance"?"Chance":"Community Chest"}: ${c.t}.`);
    if(c.cash){ if(c.cash>0)p.cash+=c.cash;else pay(room,p.id,"bank",-c.cash); }
    if(c.pos!==undefined)p.pos=c.pos;
    if(c.v){const old=p.pos;p.pos=(p.pos+c.v)%40;if(p.pos<old)p.cash+=200;resolveSquare(room,p);}
  } else if(sq.type==="start") p.cash+=200;
}
io.on("connection", socket=>{
  socket.on("createRoom", ({name,mapId,token,color}, cb)=>{
    const code=randCode();
    const selectedMap = BOARDS[mapId] ? mapId : "uzbekistan";
    const room={code,mapId:selectedMap,board:BOARDS[selectedMap],players:[{id:socket.id,name:(name||"O‘yinchi 1").slice(0,18),cash:START_CASH,pos:0,color:/^#[0-9a-fA-F]{6}$/.test(color||"")?color:"#7868ff",token:["dog","hat","car","ship","boot","wheel","thimble","iron"].includes(token)?token:"dog",bankrupt:false,inJail:false,connected:true}],owners:Array(40).fill(undefined),current:0,started:false,log:[],pending:null,winner:null};
    rooms.set(code,room);socket.join(code);cb({ok:true,code,state:pub(room)});
  });
  socket.on("joinRoom", ({code,name,token,color}, cb)=>{
    const room=rooms.get((code||"").toUpperCase());
    if(!room)return cb({ok:false,error:"Xona topilmadi."});
    if(room.started)return cb({ok:false,error:"O‘yin boshlangan."});
    if(room.players.length>=MAX_PLAYERS)return cb({ok:false,error:"Xona to‘la."});
    const colors=["#20b8a6","#f59e0b","#ef5b75","#3987e8"];
    room.players.push({id:socket.id,name:(name||`O‘yinchi ${room.players.length+1}`).slice(0,18),cash:START_CASH,pos:0,color:/^#[0-9a-fA-F]{6}$/.test(color||"")?color:colors[room.players.length%4],token:["dog","hat","car","ship","boot","wheel","thimble","iron"].includes(token)?token:"dog",bankrupt:false,inJail:false,connected:true});
    socket.join(room.code);log(room,`${room.players.at(-1).name} xonaga qo‘shildi.`);
    broadcast(room);cb({ok:true,code:room.code,state:pub(room)});
  });
  socket.on("startGame",({code},cb)=>{
    const room=rooms.get(code);if(!room)return cb?.({ok:false,error:"Xona topilmadi."});
    if(room.players[0].id!==socket.id)return cb?.({ok:false,error:"Faqat xona egasi boshlashi mumkin."});
    if(room.players.length<2)return cb?.({ok:false,error:"Kamida 2 o‘yinchi kerak."});
    room.started=true;log(room,"O‘yin boshlandi!");broadcast(room);cb?.({ok:true});
  });
  socket.on("roll",({code})=>{
    const room=rooms.get(code),p=room&&room.players[room.current];
    if(!room||!room.started||!p||p.id!==socket.id||room.pending||room.winner||p.bankrupt)return;
    if(p.inJail){p.jailTurns++;if(p.jailTurns<3){log(room,`${p.name} qamoqda. Navbat o‘tkazildi.`);nextTurn(room);broadcast(room);return;}p.inJail=false;log(room,`${p.name} qamoqdan chiqdi.`);}
    const a=crypto.randomInt(1,7),b=crypto.randomInt(1,7),steps=a+b;
    room.lastDice=[a,b];room.lastRoll=steps;const old=p.pos;p.pos=(p.pos+steps)%40;
    if(p.pos<old){p.cash+=200;log(room,`${p.name} START dan o‘tdi: +200.`);}
    log(room,`${p.name} ${a}+${b}=${steps} tashladi.`);
    resolveSquare(room,p);if(!room.pending)nextTurn(room);broadcast(room);
  });
  socket.on("buy",({code},cb)=>{
    const room=rooms.get(code),q=room&&room.pending,p=room&&player(room,socket.id);
    if(!room||!q||q.player!==socket.id||!p)return cb?.({ok:false});
    if(p.cash<q.price)return cb?.({ok:false,error:"Mablag‘ yetarli emas."});
    p.cash-=q.price;room.owners[q.index]=p.id;log(room,`${p.name} ${room.board[q.index].name}ni ${q.price} ga sotib oldi.`);room.pending=null;nextTurn(room);broadcast(room);cb?.({ok:true});
  });
  socket.on("skipBuy",({code})=>{
    const room=rooms.get(code);if(!room||!room.pending||room.pending.player!==socket.id)return;
    const q=room.pending;log(room,`${player(room,socket.id).name} xaridni rad etdi.`);
    // Simple auction: property remains available; next turn begins.
    room.pending=null;nextTurn(room);broadcast(room);
  });
  socket.on("endTurn",({code})=>{
    const room=rooms.get(code);if(!room||!room.started||room.pending||room.players[room.current]?.id!==socket.id)return;
    nextTurn(room);broadcast(room);
  });
  socket.on("disconnect",()=>{
    for(const room of rooms.values()){
      const p=player(room,socket.id);if(p){p.connected=false;log(room,`${p.name} aloqadan uzildi.`);broadcast(room);}
    }
  });
});
const PORT=process.env.PORT||3000;
server.listen(PORT, "0.0.0.0", ()=>console.log(`MONOPOLY UZ running on ${PORT}`));
