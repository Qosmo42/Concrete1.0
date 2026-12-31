import {T,smooth,clamp} from '../../../src/core.js'
import {macro} from './common.js'
import {timberBlocks} from './logs.js'
import {annualRings} from './timber-grain.js'
import {shavings} from './sawdust.js'
import {bast} from './bast.js'
import {axe} from './axe.js'
export function makeTimber(stage,d){
  const {meta:m}=d
  const blade=axe(stage,m)
  const pattern=annualRings(stage,m)
  const logs=timberBlocks(stage.rig.piece,d,pattern.mat)
  const drawBast=bast(stage,d,logs)
  const drawChips=shavings(stage,d)
  const camera=macro({width:m.white?263:282,end:m.white?429:418,
    y:m.height*.53,low:36.1,near:39,pitch:.259,final:m.white?.577:.484,
    yaw:m.white?-.411:-.303,turn:m.white?-.201:-.094,distance:923,range:[m.start-.211,m.start+.678]})
  return {height:m.height,radius:158,minWidth:.874,headRadius:m.halfWidth,shot:camera,
    draw(s){
      const f=logs.draw(s)
      pattern.update(f);blade.set(f);drawBast(f);drawChips(f)
    },
    dispose(){blade.dispose()}}
}
