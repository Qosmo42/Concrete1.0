// WARZONE STUDIO content server — zero dependencies, Node >=18
// Auth: Bearer token = ADMIN_TOKEN env (change before any public deploy).
// Public read: /health, /api/content/manifest, /api/content/maps/:id, /api/config (game reads)
// Admin write: maps CRUD, publish, config PUT — requires token.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||8790, TOKEN=process.env.ADMIN_TOKEN||'change-me-admin';
const DB=path.join(__dirname,'data.json');
let db={maps:{},config:{matchMinutes:15,maxPlayers:16,botCount:15,respawnSeconds:5,mode:'conquest'},version:0,log:[]};
try{db={...db,...JSON.parse(fs.readFileSync(DB,'utf8'))}}catch(e){}
const save=()=>fs.writeFileSync(DB,JSON.stringify(db,null,1));
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function send(res,code,obj){const b=JSON.stringify(obj);res.writeHead(code,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'});res.end(b)}
function body(req){return new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch(e){r({})}})})}
const authed=req=>(req.headers.authorization||'')==='Bearer '+TOKEN;
const ASSETS=[
 {id:'building_destroyed',cat:'urban',ar:'مبنى مدمر',pack:'destroyed-building-kit-demo'},
 {id:'building_desert',cat:'urban',ar:'مبنى صحراوي',pack:'desert-buildings-modular'},
 {id:'factory_hall',cat:'urban',ar:'قاعة مصنع',pack:'abandoned-factory-lite'},
 {id:'bunker',cat:'military',ar:'مخبأ',pack:'military-assets'},
 {id:'watchtower',cat:'military',ar:'برج مراقبة',pack:'military-assets'},
 {id:'sandbags',cat:'military',ar:'أكياس رمل',pack:'military-assets'},
 {id:'tree_pine',cat:'nature',ar:'شجرة صنوبر',pack:'fantasy-worlds-forest-free'},
 {id:'palm',cat:'nature',ar:'نخلة',pack:'fantasy-landscape'},
 {id:'rock',cat:'nature',ar:'صخرة',pack:'fantasy-landscape'},
 {id:'container',cat:'infra',ar:'حاوية',pack:'industrial-set'},
 {id:'barrier',cat:'infra',ar:'حاجز',pack:'industrial-set'},
 {id:'vehicle_spawn',cat:'spawn',ar:'نقطة مركبة',pack:'runtime'},
 {id:'aircraft_spawn',cat:'spawn',ar:'نقطة طائرة',pack:'runtime'},
 {id:'spawn_ghost',cat:'spawn',ar:'بداية Ghost',pack:'runtime'},
 {id:'spawn_iron',cat:'spawn',ar:'بداية Iron',pack:'runtime'},
 {id:'objective',cat:'spawn',ar:'هدف A/B/C',pack:'runtime'}];
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x'),p=u.pathname;
 if(req.method==='OPTIONS')return send(res,200,{});
 if(p==='/health')return send(res,200,{ok:true,service:'warzone-studio',version:db.version,maps:Object.keys(db.maps).length,published:Object.values(db.maps).filter(m=>m.published).length});
 if(p==='/api/assets')return send(res,200,{assets:ASSETS});
 if(p==='/api/config'&&req.method==='GET')return send(res,200,db.config);
 if(p==='/api/content/manifest'){const maps=Object.values(db.maps).filter(m=>m.published).map(m=>({id:m.id,name:m.name,updated:m.updated,hash:sha(JSON.stringify(m.data)),objects:(m.data.objects||[]).length}));
   return send(res,200,{version:db.version,generated:new Date().toISOString(),maps,config:db.config});}
 let m=p.match(/^\/api\/content\/maps\/([\w-]+)$/);
 if(m&&req.method==='GET'){const map=db.maps[m[1]];if(!map||!map.published)return send(res,404,{error:'not published'});return send(res,200,map);}
 m=p.match(/^\/api\/maps(?:\/([\w-]+))?(\/publish)?$/);
 if(m){
   if(req.method==='GET'&&!m[1])return send(res,200,{maps:Object.values(db.maps).map(x=>({id:x.id,name:x.name,published:x.published,updated:x.updated,objects:(x.data.objects||[]).length}))});
   if(!authed(req))return send(res,401,{error:'admin token required'});
   const b=await body(req);
   if(req.method==='POST'&&!m[1]){const id='map-'+Date.now().toString(36);
     db.maps[id]={id,name:b.name||'خريطة جديدة',published:false,updated:Date.now(),data:b.data||{}};
     db.log.push({t:Date.now(),a:'create',id});save();return send(res,201,db.maps[id]);}
   const map=db.maps[m[1]];if(!map)return send(res,404,{error:'no map'});
   if(req.method==='GET')return send(res,200,map);
   if(req.method==='PUT'){if(b.name)map.name=b.name;if(b.data)map.data=b.data;map.updated=Date.now();save();return send(res,200,map);}
   if(req.method==='POST'&&m[2]){ // validation before publish
     const d=map.data||{},errs=[];
     if(!d.heights||d.heights.length<100)errs.push('terrain missing');
     const objs=d.objects||[];
     if(!objs.some(o=>o.type==='spawn_ghost'))errs.push('no Ghost spawn');
     if(!objs.some(o=>o.type==='spawn_iron'))errs.push('no Iron spawn');
     if(objs.length>2000)errs.push('too many objects');
     if(errs.length)return send(res,422,{error:'validation',errs});
     map.published=true;map.updated=Date.now();db.version++;
     db.log.push({t:Date.now(),a:'publish',id:map.id,v:db.version});save();
     return send(res,200,{ok:true,version:db.version,hash:sha(JSON.stringify(map.data))});}
   if(req.method==='DELETE'){delete db.maps[m[1]];save();return send(res,200,{ok:true});}
 }
 if(p==='/api/config'&&req.method==='PUT'){if(!authed(req))return send(res,401,{error:'admin token required'});
   db.config={...db.config,...await body(req)};db.version++;save();return send(res,200,db.config);}
 send(res,404,{error:'not found'});
}).listen(PORT,()=>console.log('WARZONE STUDIO server on',PORT));
