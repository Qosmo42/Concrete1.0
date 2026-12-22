const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const express = require('express');
const root = path.resolve(__dirname, '../.flotza-demo');
const secret = n => crypto.randomBytes(n).toString('hex');
const visitor = secret(6), cookie = secret(32);
const password = 'Fz!9'+secret(10);
const email = 'demo-admin@example.com';
const session = fs.mkdtempSync(path.join(root,'session-'));
process.chdir(session);
Object.assign(process.env, { NODE_ENV:'production', JWT_SECRET:secret(48), DB_HOST:'127.0.0.1', DB_PORT:'1',
  ADMIN_EMAIL:email, ADMIN_PASSWORD:password, ADMIN_FIRST_NAME:'Demo', ADMIN_LAST_NAME:'Administrator', ADMIN_MOBILE:'9000000001',
  BASE_URL:'/', FRONTEND_URL:'https://demo.invalid' });
async function start() {
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(__dirname,'init_db.sql'),'utf8'));
  const pool = require('./config/db');
  pool.query = (sql,args) => db.query(sql,args);
  pool.connect = async () => ({query:pool.query,release(){}});
  await require('./create-admin')();
  const api = require('./server');
  const app = express();
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    next();
  });
  app.post('/demo-access',express.urlencoded({extended:false,limit:'1kb'}),(req,res)=>{
    if(req.body?.code!==visitor) return res.status(403).send('Incorrect code. <a href="/">Try again</a>');
    res.cookie('__Host-demo',cookie,{secure:true,httpOnly:true,sameSite:'lax',path:'/'});
    res.redirect(303,'/');
  });
  app.use((req,res,next)=>{
    if(req.headers.cookie?.split(/; */).includes('__Host-demo='+cookie)) return next();
    if(req.path.startsWith('/api') || req.method!=='GET') return res.sendStatus(401);
    res.send(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Flotza demo</title>
    <style>body{font:17px system-ui;background:#eef3fa;color:#172435;margin:0;padding:12vh 5vw}form{max-width:370px;padding:32px;background:white;border-radius:18px;margin:auto;box-shadow:0 16px 50px #14233a18}input,button{display:block;font:inherit;width:100%;padding:14px;box-sizing:border-box;border:1px solid #bbc6d4;border-radius:8px;margin:12px 0}button{background:#162636;color:white;cursor:pointer}</style>
    <form action="/demo-access" method="post"><h1>Flotza demo</h1><p>Temporary preview. Use fictional details only. No real payments or identity documents.</p><label>Visitor code<input name="code" type="password" required autocomplete="off"></label><button>Open demo</button></form>`);
  });
  let queue = Promise.resolve();
  app.use((req,res,next)=>{
    if(!req.path.toLowerCase().startsWith('/api/')) return next();
    queue = queue.then(()=>new Promise(done=>{
      if(res.destroyed) return done();
      res.once('finish',done);
      res.once('close',done);
      api(req,res,()=>res.sendStatus(404));
    }));
  });
  for(const folder of ['landing','dashboard']) app.use(express.static(path.join(root,folder),{index:false,redirect:false}));
  app.get('*',(req,res)=>res.sendFile(path.join(root,/^\/(career\/?)?$/.test(req.path)?'landing':'dashboard','index.html')));
  app.listen(18437,'127.0.0.1',()=>{
    fs.writeFileSync(path.join(root,'access.txt'),'Visitor code = '+visitor+'\nAdmin email = '+email+'\nAdmin password = '+password+'\n',{mode:0o600});
    console.log('Demo ready');
  });
}
start().catch(e=>{console.error(e.message);process.exit(1)});
