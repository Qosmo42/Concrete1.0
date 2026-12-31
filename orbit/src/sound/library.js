import {read} from '../source.js'
import {prepare} from './dilate.js'

// Slow takes were resynthesised on the event clock, with the same material
// sources and machine motion. FLAC contains five channel data, not a 5.0
// surround mix. Validate sample order and independently route W, X and Z.
export function shelf(data){
  const key=data.key.slice(4)
  return read('rates-'+key).catch(e=>{
    console.warn('Acoustic detail',key,e.message)
    return null
  })
}
function slotMap(buf,v){
  if(buf.length!==v.length||buf.numberOfChannels!==5)throw Error('unexpected channel dimensions')
  const channels=Array.from({length:5},(_,i)=>buf.getChannelData(i))
  return v.calibration.map(samples=>{
    let match=-1,err=Infinity
    for(let j=0;j<channels.length;j++){
      if(!channels[j])continue
      let delta=0
      for(let i=0;i<v.slots.length;i++){
        const d=channels[j][v.slots[i]]*32768-samples[i]
        delta+=d*d
      }
      if(delta<err){match=j;err=delta}
    }
    if(match<0||Math.sqrt(err/v.slots.length)>1.2)throw Error('channel calibration')
    const ch=channels[match];channels[match]=null
    return ch
  })
}
export function adaptation(d,rate){
  const factor=rate===.5?1.5:rate===.25?2.5:4
  let cancelled=false,work=null
  const job={rate,cancel(){cancelled=true;work?.cancel()}}
  job.ready=(d.scores??=shelf(d.raw)).then(async sheet=>{
    if(cancelled)return
    if(sheet){
      try{
        const v=sheet.meta.variants.find(v=>v.ratio===factor)
        const track=sheet[v.key]
        const buffer=await d.ctx.decodeAudioData(track.buffer.slice(track.byteOffset,track.byteOffset+track.byteLength))
        if(cancelled)return
        const channels=slotMap(buffer,v)
        job.method='clock'
        return [{factor,channels:channels.slice(0,3)},{factor,channels:channels.slice(3)}]
      }catch(e){console.warn('Slow take',rate,e.message)}
    }
    if(cancelled)return
    // A fallback for browsers unable to decode 5-channel lossless audio.
    job.method='spectral'
    work=prepare(d.raw,rate)
    return work.ready
  })
  return job
}
