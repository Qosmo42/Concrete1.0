// The individual game views are read from the already decoded campus buffer.
window.CampusInline=(()=>{
 const assets='__ROOM_RECIPES__',frame='__ROOM_FRAME__';
 const crew=new Map();let data=null,doc=null;
 const engine={THREE,GLTFLoader,Reflector};
 async function venue(name){
  const cast=window.CampusInline.actors[name];
  if(cast){if(!crew.has(name))crew.set(name,unpack(cast.data));return await crew.get(name)}
  data??=unpack(assets).then(b=>JSON.parse(decoder.decode(b)));
  const list=await data;
  if(!Object.hasOwn(list,name))throw Error('场地暂不可用');
  const {header,size,spans}=list[name],head=atob(header),bytes=new Uint8Array(size);
  for(let j=0;j<head.length;j++)bytes[j]=head.charCodeAt(j);
  const raw=await model.parser.getDependency('buffer',0);
  for(const [begin,n,pos] of spans)bytes.set(new Uint8Array(raw,begin,n),head.length+pos);
  return bytes.buffer
 }
 async function mount(iframe,boot){
  doc??=unpack(frame).then(b=>decoder.decode(b));
  const source=await doc;
  iframe.srcdoc=source.replace('__BOOT_INFO__',()=>JSON.stringify(boot).replaceAll('<','\\u003c'))
 }
 return {mount,model:venue,engine}
})();
