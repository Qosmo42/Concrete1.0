import {group,smooth} from '../../../src/core.js'
import {shopProbe} from '../studio/probe.js'
import {macro} from './common.js'
import {candyRopes} from './spun.js'
import {gummies,layers} from './stock.js'
import {extruder,sugar} from './gelatine.js'

import {opticalField} from './nectar.js'

export function makeGummy(stage,data){
  const {meta}=data,bears=!!meta.bearCount
  const probe=shopProbe(stage,[0,meta.plate*.918,0],384)
  const press=extruder(stage,meta,probe)
  const content=group(press.up)
  content.name='Gummy feed'
  const medium=bears?opticalField(56,72,1.67,meta.plate-3.84,.619):null
  const material=sugar(stage,probe,null,medium)
  const fill=bears?gummies(content,data,material,medium):layers(content,data,material)
  const emit=candyRopes(stage,stage.rig.piece,data,probe)
  const shot=bears?
    macro({width:268,end:234,y:134,low:37.61,pitch:.104,final:.018,yaw:-.287,distance:742,near:31,range:[1.292,3.423]}):
    macro({width:293,end:254,y:92,low:39.3,pitch:.097,final:.087,yaw:-.347,distance:733,near:28,range:[.684,2.092]})
  const subject={shot(s){
      const v=shot(s)
      const shift=s.finishStroke.closure*(1.-smooth(meta.cues.at(-1).t,meta.cues.at(-1).t+.61,s.t))
      for(const p of [v.eye,v.target,v.focal])p[1]+=19.3*shift
      v.lens*=1.-.119*shift
      return v
    },maxToolPitch:.617,radius:110,height:meta.height,minWidth:.63,headRadius:meta.die,
    centerOnSeat:false,
    draw(s){fill(s);emit.draw(s)},
    close(s,p,enabled){
      const ratio=enabled?Math.max(.00013,1.-p.set):1
      content.scale.y=ratio
      content.position.y=meta.plate*(1.-ratio)
    },
    afterFrame(s,w){
      // Looking down the tube can hide the piston. The perforated
      // plate, the transparent barrel and both supports remain fixed
      // so a hanging strand never appears to be suspended in space.
      if(w.pitch>.617)stage.rig.head.visible=false
    },
    dispose(){medium?.dispose();probe.dispose();emit.dispose()}}
  return subject
}
