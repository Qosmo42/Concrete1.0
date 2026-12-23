import { keyPosition, keySlot, type Shape } from './fxmss.ts'
import { HEIGHT, LEAVES } from './merkle.ts'

// Shared miniature of the actual tree. Levels run from the root down.
// Authentication steps run the other way, starting at the selected leaf.
export function fxSketch(shape:Shape, slot:number) {
  const {depth,index}=keyPosition(shape,slot)
  const balanced=shape==='balanced'
  const height=balanced?HEIGHT:LEAVES-1
  const rows=Array.from({length:height+1},(_,d)=>{
    const count=balanced?2**d:d?2:1
    const step=depth-d
    const current=step<0?undefined:index>>step
    return Array.from({length:count},(_,j)=>({
      x:balanced?(j+.5)/count:.775-.1*d+.25*j, y:d/height,
      depth:d, index:j, slot:keySlot(shape,d,j), on:j===current,
      sibling:d>0&&current!==undefined&&j===(current^1)?step:undefined,
    }))
  })
  const path=Array.from({length:depth+1},(_,i)=>rows[depth-i][index>>i])
  const siblings=path.slice(0,-1).map(n=>rows[n.depth][n.index^1])
  return {rows,path,siblings,depth,height,balanced}
}
