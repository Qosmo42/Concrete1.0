'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {performance}=require('node:perf_hooks');
const {randomInt,randomBytes}=require('node:crypto');
const {WebSocketServer}=require('./ws');
const {spawn}=require('node:child_process');
const R=require('./rules.js'),S=require('./sports.js'),F=require('./full.cjs'),N=require('./netgames.cjs');
const argv=process.argv.slice(2),dev=argv.includes('--test');
const files=path.join(__dirname,'public'),campusFile=path.join(__dirname,'..','index.html');
const hostIP=x=>x.startsWith('::ffff:')?x.slice(7):x;
const ipInt=s=>s.split('.').reduce((v,c)=>v*256+Number(c),0)>>>0;
function interfaces(){
 if(dev)return [];
 const list=[];
 for(const [name,arr] of Object.entries(os.networkInterfaces()))for(const a of arr||[]){
  if(a.internal||a.family!=='IPv4'||a.address.startsWith('169.254.'))continue;
  // Prefer the wireless address on laptops with Ethernet and virtual adapters.
  const order=/virtual|vethernet|wsl|vpn|loopback|vmware|docker|tunnel|虚拟/i.test(name)?3:/wi-?fi|wlan|无线/i.test(name)?0:1;
  list.push({name,ip:a.address,net:a.netmask,order})
 }
 return list.sort((a,b)=>a.order-b.order)
}
let links=interfaces();
function allowed(ip){
 if(ip==='127.0.0.1')return true;
 if(dev)return links.some(a=>a.ip===ip);
 return links.some(a=>(ipInt(a.ip)&ipInt(a.net))===(ipInt(ip)&ipInt(a.net)))
}
let port=Number(argv.find(q=>q.startsWith('--port='))?.slice(7))||8186;
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.glb':'model/gltf-binary','.svg':'image/svg+xml','.ico':'image/x-icon'};
const publicFiles=new Map();
for(const f of fs.readdirSync(files)){
 if(/^[a-z0-9_.-]+$/.test(f)&&types[path.extname(f)])publicFiles.set('/'+f,path.join(files,f))
}
publicFiles.set('/',path.join(files,'index.html'));
publicFiles.set('/campus',campusFile);
const acceptedHost=s=>s===('127.0.0.1:'+port)||s==='localhost:'+port||links.some(a=>s===a.ip+':'+port);
const srv=http.createServer((req,res)=>{
 const ip=hostIP(req.socket.remoteAddress||'');
 if(!allowed(ip)||!acceptedHost(req.headers.host)){res.writeHead(403).end();return}
 const file=publicFiles.get(req.url.split('?')[0]);
 if(!file||!['GET','HEAD'].includes(req.method)){res.writeHead(404).end();return}
 let src=file,zip=false;
 if(/\bgzip\b/.test(req.headers['accept-encoding']||'')&&fs.existsSync(file+'.gz')){src+='.gz';zip=true}
 fs.stat(src,(err,info)=>{
  if(err||!info.isFile()){res.writeHead(404).end();return}
  const tag='"'+info.size.toString(16)+'-'+Math.trunc(info.mtimeMs).toString(16)+'"';
  const type=types[path.extname(file)];
  res.setHeader('Cache-Control','no-cache');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','SAMEORIGIN');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Vary','Accept-Encoding');
  res.setHeader('ETag',tag);
  if(req.headers['if-none-match']===tag){res.writeHead(304).end();return}
  if(zip)res.setHeader('Content-Encoding','gzip');
  res.writeHead(200,{'Content-Length':info.size,'Content-Type':type});
  if(req.method==='HEAD'){res.end();return}
  const stream=fs.createReadStream(src);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res)
 })
});
srv.headersTimeout=10000;srv.requestTimeout=15000;srv.keepAliveTimeout=5500;
const wss=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
srv.on('upgrade',(req,socket,head)=>{
 const ip=hostIP(req.socket.remoteAddress||'');
 if(!allowed(ip)||!acceptedHost(req.headers.host)||req.headers.origin!=='http://'+req.headers.host||
  req.url!=='/play'||wss.clients.size>=64){socket.destroy();return}
 wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,ip))
});
const createRoom=require('./room.cjs');
const room=createRoom({R,S,F,N,grounds:require('./grounds.js'),randomBytes,randomInt,getLinks:()=>links,getPort:()=>port,hasMap:()=>fs.existsSync(campusFile)});
const {onMessage,close,seated,sync,remove,seats,tries}=room;
function error(ws,txt,code='invalid'){if(ws.readyState===1)ws.send(JSON.stringify({type:'error',txt,code}))}
wss.on('connection',(ws,ip)=>{
 ws.ip=ip;ws.index=-1;ws.alive=true;ws.start=Date.now();ws.count=0;ws.since=Date.now();
 ws.on('error',()=>{});ws.on('close',()=>close(ws));ws.on('pong',()=>{ws.alive=true});
 ws.on('message',(bytes,binary)=>{
  if(binary)return;
  const now=Date.now();if(now-ws.since>1000){ws.since=now;ws.count=0}
  if(++ws.count>135){ws.close(1008);return}
  let m;try{m=JSON.parse(bytes.toString())}catch{return}
  try{onMessage(ws,m)}catch(e){console.error('Command rejected',e);error(ws,'请求未生效，请刷新恢复对局。')}
 })
});
setInterval(()=>{
 const now=Date.now();
 for(const ws of wss.clients){
  if(!ws.alive||!seated(ws)&&now-ws.start>300000){ws.terminate();continue}
  ws.alive=false;ws.ping()
 }
 if(seats[1]?.gone&&now-seats[1].gone>300000)remove(1,'朋友席已超时');
 const curr=interfaces();
 if(JSON.stringify(curr)!==JSON.stringify(links)){links=curr;sync()}
 for(const [ip,list] of tries)if(now-list.at(-1)>30000)tries.delete(ip)
},5000);
setInterval(()=>room.pump(),8);
srv.on('error',e=>{
 if(e.code==='EADDRINUSE'&&port<8216){port++;serve();return}
 console.error('无法开启房间。',e.message);process.exitCode=1;process.exit(1)
});
function serve(){srv.listen(dev?0:port,dev?'127.0.0.1':'0.0.0.0')}
srv.on('listening',()=>{
 port=srv.address().port;
 if(dev){console.log('TEST_PORT='+port);return;}
 const home='http://127.0.0.1:'+port+'/?host=1';
 console.log('\n    榆中校区   /   双人局域网\n');
 console.log('    房主在本机打开   '+home);
 console.log('    房间码           '+room.pin+'\n');
 for(const a of links)console.log('    朋友访问         http://'+a.ip+':'+port+'/    '+a.name);
 if(!links.length)console.log('    暂时没有网络地址，请先连接同一个 Wi-Fi 或热点。');
 console.log('\n    以房主页面上的最新二维码和房间码为准。');
 console.log('    仅在可信的同一网络中使用。游戏期间请保留此窗口。');
 console.log('    关闭此窗口或按 Ctrl+C 结束本次房间。\n');
 if(!dev&&process.platform==='win32')spawn('rundll32.exe',['url.dll,FileProtocolHandler',home],{windowsHide:true,stdio:'ignore'}).on('error',()=>console.log('    请手动打开房主地址。'))
});
serve();

