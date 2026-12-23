import { useEffect, useState } from 'react'
import { generateTwChains, type GeneratedTw } from './wotsTw.ts'
import { hex } from './wots.ts'
import { TOP_LEAVES, XMSS_HEIGHT, type XmssLevels } from './xmss.ts'

type Progress = { count:number, levels?:XmssLevels, failed?:boolean }
let completed: XmssLevels | undefined
function useTopTree(expected?:string) {
  const [state, update] = useState<Progress>({count:completed ? TOP_LEAVES : 0, levels:completed})
  useEffect(() => {
    if (!expected || completed) return
    const worker = new Worker(new URL('./xmss.worker.ts', import.meta.url), {type:'module'})
    const fail = () => { worker.terminate(); update({count:0, failed:true}) }
    worker.onerror = fail
    worker.onmessage = ({data}) => {
      if (data.failed) return fail()
      if (!data.levels) {
        if (data.count%64===0) update({count:data.count})
        return
      }
      if (hex(data.levels[XMSS_HEIGHT][0]) !== expected) return fail()
      completed = data.levels
      update({count:TOP_LEAVES, levels:completed})
      worker.terminate()
    }
    return () => worker.terminate()
  }, [expected])
  return state
}

// A single WOTS-TW key is quick to derive. It can be inspected while the
// worker is still calculating the rest of the tree. Never show an older
// leaf's bytes while the user moves through the leaf numbers.
export function useTopKey(expected:string|undefined, slot:number) {
  const {levels,count,failed}=useTopTree(expected)
  const [result,save]=useState<{slot:number,key?:GeneratedTw}>()
  useEffect(()=>{
    if(!expected)return
    let live=true
    generateTwChains(slot).then(
      key=>{ if(live)save({slot,key}) },
      ()=>{ if(live)save({slot}) },
    )
    return ()=>{live=false}
  },[slot,expected])
  const current=result?.slot===slot?result:undefined
  const key=current?.key
  const mismatch=key&&levels&&key.publicKey!==hex(levels[0][slot])
  return {
    levels,count,key:mismatch?undefined:key,
    failed:failed||mismatch,leafFailed:!!current&&!key||mismatch,
  }
}
