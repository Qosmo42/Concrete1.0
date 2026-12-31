import library from '../../assets/manifest.json' with {type:'json'}
import {decodePacket} from './codecs.js'

const {manifest,codecs}=library
const typed={i2:Int16Array,u2:Uint16Array,i4:Int32Array,u4:Uint32Array,u1:Uint8Array,f4:Float32Array}
const loading=new Map()
let meter
export function observeLoading(key,initial,onChange){
  const names=[key,'snd-'+key,...Object.values(companions(key))]
  if(initial)names.push('studio','hydraulic')
  const files=names.flatMap(n=>manifest[n]||[])
  const expected=new Map(files)
  const total=files.reduce((sum,[,size])=>sum+size,0)
  let loaded=0,last=0
  meter=(file,n)=>{
    if(!expected.has(file))return
    loaded+=n
    if(loaded-last>=total/200||loaded===total){
      last=loaded;onChange(Math.min(1,loaded/total))
    }
  }
}
export function stopLoading(){meter=null}
async function remoteChunk([file,size],signal,heartbeat){
  const subscriber=meter
  const response=await fetch('data/'+file,{signal})
  if(!response.ok)throw Error('Missing '+file)
  if(!response.body)throw Error('No body for '+file)
  const bytes=new Uint8Array(size)
  const reader=response.body.getReader()
  let index=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    if(index+value.length>size)throw Error('Unexpected size of '+file)
    bytes.set(value,index);index+=value.length
    heartbeat()
    if(subscriber===meter)subscriber?.(file,value.length)
  }
  if(index!==size)throw Error('Incomplete '+file)
  return bytes.buffer
}
export async function readArchive(name){
  if(!/^[a-z0-9-]+$/.test(name))throw new Error('Invalid scene name')
  const pages=manifest[name]
  if(!Array.isArray(pages)||!pages.length)throw Error('Unknown data '+name)
  const task=new AbortController()
  let timer,last=-Infinity
  const heartbeat=()=>{
    const now=performance.now()
    if(now-last<1000)return
    last=now
    clearTimeout(timer)
    timer=setTimeout(()=>task.abort(),45000)
  }
  heartbeat()
  try{
    const pieces=await Promise.all(pages.map(spec=>remoteChunk(spec,task.signal,heartbeat)))
    const stream=new Blob(pieces).stream().pipeThrough(new DecompressionStream('gzip'))
    const buffer=await new Response(stream).arrayBuffer()
    return codecs[name]?decodePacket(buffer,codecs[name]):buffer
  }catch(e){task.abort();throw e}
  finally{clearTimeout(timer)}
}
export async function read(name){
  if(loading.has(name))return loading.get(name)
  const promise=unpack(name).finally(()=>loading.delete(name))
  loading.set(name,promise)
  return promise
}
export function companions(name){
  if(/^(can|helmet|flask|bowling|claybrick)-[0-9]+$/.test(name)||name==='bearing-52')
    return name.startsWith('claybrick-')?{light:'light-'+name,dust:'dust-'+name}:{light:'light-'+name}
  if(/^chips-[0-9]+$/.test(name))return {fried:'fried-surface',light:'light-'+name,grease:'grease-'+name}
  if(/^marbles-[0-9]+$/.test(name))return {skin:'skin-'+name,beam:'beam-'+name}
  if(/^napkins-[0-9]+$/.test(name))return {unload:'unload-'+name,dwell:'dwell-'+name,response:'response-'+name}
  return {}
}
async function unpack(name){
  const extras=Object.entries(companions(name))
  const [buffer,...parts]=await Promise.all([readArchive(name),...extras.map(([,id])=>read(id))])
  const length=new DataView(buffer).getUint32(0,true)
  const {meta,tables}=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)))
  const start=(length+7)&~3
  const take={meta,tables,key:name}
  for(const [k,t] of Object.entries(tables)){
    const array=new typed[t.dtype](buffer,t.offset+start,t.length)
    if(t.stride)for(let i=t.stride;i<array.length;i++)array[i]+=array[i-t.stride]
    take[k]=array
  }
  for(let k=0;k<extras.length;k++)take[extras[k][0]]=parts[k]
  return take
}
// Each track owns a monotone physical clock independent of the display refresh rate.
export function sample({clock:c},t,state={}){
  let a=0,b=c.length/4
  while(b-a>1){const m=(a+b)>>1;if(c[m*4]<=t)a=m;else b=m}
  const lo=4*a,hi=Math.min(lo+4,c.length-4)
  const w=lo===hi?0:Math.min(1,Math.max(0,(t-c[lo])/(c[hi]-c[lo])))
  state.t=t;state.i=a+w;state.gap=c[lo+1]+w*(c[hi+1]-c[lo+1])
  state.force=c[lo+2]+w*(c[hi+2]-c[lo+2])
  state.work=c[lo+3]+w*(c[hi+3]-c[lo+3])
  return state
}
export function between(keys,t){
  let l=0,h=keys.length
  while(h-l>1){
    const j=(l+h)>>1
    if(keys[j]<=t)l=j
    else h=j
  }
  if(h===keys.length)return [l,l,0]
  return [l,h,Math.max(0,(t-keys[l])/(keys[h]-keys[l]))]
}
