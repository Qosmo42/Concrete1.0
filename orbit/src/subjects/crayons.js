import {coat} from './tint.js'
import {makePastels} from './pastel.js'
import {T,physical} from '../../../src/core.js'
import {fines} from './fines.js'
import {macro,ram} from './common.js'
import {colors,crayonFinish,traces} from './stationery.js'

export function makeCrayons(stage,data){
  if(data.pastel)return makePastels(stage,data)
  const {meta}=data
  ram(stage,meta.die,0,15.31,stage.rig.head,61.)
  const stock=crayonFinish(stage)
  const {draw,indirect}=coat(stage,data,stock)
  const fall=fines(stage.rig.piece,data,physical(0xffffff,.0,.663),(id,rnd)=>new T.Color(colors[id]).multiplyScalar(rnd(.68,1.09)))
  const mark=traces(stage,data)
  const shot=macro({width:209,end:284,y:48.2,low:5.92,pan:-13.5,pitch:.176,final:.368,yaw:2.19,turn:1.69,distance:684,
      near:19,range:[.914,2.712]})
  return {shot,radius:116,height:meta.height,minWidth:.849,headRadius:meta.die,
    indirect,
    draw(s){draw(s);mark(s.t,s.detached?.part);fall(s.t,s.detached?.fines,s)},dispose(){stock.dispose()}}
}
