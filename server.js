// Tiny static server: node server.js  ->  http://localhost:8123
const http=require("http"),fs=require("fs"),path=require("path");
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css"};
const port=process.env.PORT||8123;
http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split("?")[0]); if(p==="/")p="/index.html";
  const f=path.join(__dirname,path.normalize(p));
  if(!f.startsWith(__dirname))return res.writeHead(403).end();
  fs.readFile(f,(e,d)=>{ if(e)return res.writeHead(404).end("not found");
    res.writeHead(200,{"Content-Type":types[path.extname(f)]||"application/octet-stream"}).end(d); });
}).listen(port,()=>console.log("Thai TV 90s–2000s on http://localhost:"+port));
