export function shuffled(items){
  const a=[...items]
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[a[j],a[i]]=[a[i],a[j]]
  }
  return a
}

// Decode the same material microphone used by the scene at a fixed front
// orientation (W-X, W+X). Exclude the hydraulic circuit, room and controls.
// No normalization of playback gain. The visual trace has its own scale.
export function isolated(context,{meta:{rate},piece}){
  const n=piece.length/3
  let start=0,end=n
  const level=i=>Math.abs(piece[i])+Math.abs(piece[n+i])
  while(start<n&&level(start)<76)start++
  while(end>start&&level(end-1)<33)end--
  if(start===end)throw Error('未找到物品声')
  start=Math.max(0,start-Math.round(.126*rate))
  end=Math.min(n,end+Math.round(.249*rate))
  const length=end-start
  const buffer=context.createBuffer(2,length,rate)
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
  const bars=new Float32Array(168)
  let peak=.0001
  for(let i=0;i<length;i++){
    const j=start+i
    const envelope=Math.min(1,i/(.004*rate),(length-1-i)/(.019*rate))/32768
    left[i]=(piece[j]-piece[n+j])*envelope
    right[i]=(piece[j]+piece[n+j])*envelope
    const column=Math.floor(i*bars.length/length)
    const h=Math.max(Math.abs(left[i]),Math.abs(right[i]))
    bars[column]=Math.max(h,bars[column]);peak=Math.max(peak,h)
  }
  for(let j=0;j<bars.length;j++)bars[j]=Math.pow(bars[j]/peak,.49)
  return {buffer,bars}
}
