import program from '../../geometry/shuttle.wasm'

// Serialized as one dedicated worker to keep FFTs, memory growth and all
// sample conversions out of the display loop. No fetch or cross-origin
// isolation is needed for this worker, even in the self-contained file build.
export function boot(){
  self.onmessage=({data:{program,piece,machine,rate,custom}})=>{
    try{
      const p=new WebAssembly.Instance(new WebAssembly.Module(program)).exports
      const angles=new Float32Array(p.memory.buffer,p.angles(),2048)
      for(let j=0;j<1024;j++){
        const phi=j*(Math.PI/-512)
        angles[2*j]=Math.cos(phi)
        angles[2*j+1]=Math.sin(phi)
      }
      const transfer=[]
      function expand(src,n,factor,hop,size,shocks){
        const base=p.base(),dest=Math.ceil((base+src.byteLength)/16)*16
        const count=src.length/n
        const frames=Math.floor(count*factor)
        const pages=Math.ceil((dest+frames*16-p.memory.buffer.byteLength)/65536)
        if(pages>0)p.memory.grow(pages)
        new Int16Array(p.memory.buffer,base,src.length).set(src)
        const code=p.run(base,dest,count,n,size,hop,factor*2,shocks?1:0)
        if(code)throw Error('Audio expansion '+code)
        const input=new Float32Array(p.memory.buffer,dest,frames*4)
        const channels=Array.from({length:n},()=>new Float32Array(frames))
        for(let j=0;j<n;j++){
          const ch=channels[j]
          for(let i=0;i<frames;i++)ch[i]=input[i*4+j]
          transfer.push(ch.buffer)
        }
        return {factor,channels}
      }
      const spec=custom||({
        .5:[[1.5,128,1024,true],[1.5,128,1024,false]],
        .25:[[2.5,96,1024,true],[3,80,1024,false]],
        .125:[[4,64,1024,true],[5,48,1024,false]]
      })[rate]
      const high=expand(piece,3,...spec[0])
      const low=expand(machine,2,...spec[1])
      self.postMessage({buffers:[high,low]},transfer)
    }catch(e){self.postMessage({error:e.message})}
  }
}
export function prepare(raw,rate){
  const src='('+boot.toString()+')()'
  const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}))
  const worker=new Worker(url)
  let finish
  const ready=new Promise(resolve=>{finish=resolve})
  function end(data,err){
    URL.revokeObjectURL(url)
    worker.terminate()
    if(err)console.warn('Slow motion audio',err)
    finish(data)
  }
  worker.onmessage=e=>end(e.data.buffers,e.data.error)
  worker.onerror=e=>{e.preventDefault();end(null,e.message)}
  const {piece,machine}=raw
  worker.postMessage({program,piece,machine,rate})
  return {rate,ready,cancel:()=>end(null)}
}
