import {clamp,smooth} from '../../../src/core.js'
import {columns} from './columns.js'

// The recorded endpoint is the load limit of the original solver, including
// the tooling. Only compliant stock may settle further, and only inside the
// remaining void space under the face. Never substitute tool-on-table contact
// for the solver endpoint, even for a missing or obsolete measurement.
//
// Final loading time (s), fraction of void that can close, maximum extra
// strain, recovery of THIS increment and radial response. Folded walls resist
// densification. A soft filling can flow, fractured grains mostly roll.
const bedding={
  can:     [.55,.23,.072,.38,.14],
  flask:   [.61,.16,.054,.23,.09],
  helmet:  [.59,.18,.052,.27,.11],
  cups:    [.52,.58,.103,.19,.39],
  dragee:  [.43,.48,.076,.15,.22],
  crayons: [.61,.42,.059,.11,.29],
  chips:   [.54,.37,.076,.25,.08],
  gummy:   [.62,.46,.061,.32,0]
}
const fixed=[.48,0,0,0,0]
function shoe(m){
  if(m.id==='gummy')return m.plate
  if(m.id==='forge')return 12
  if(m.id==='studs')return m.Y
  if(m.id==='bearing'&&!m.hard)return m.padHeight
  return 0
}

// The profile stores bulk volume including the voids in each loaded column,
// not a claim of measuring the density of the constituent material. Weight
// by column volume so the last tall folds still support the upper die. The
// flat layer V/A is a lower bound. A free chip outside the die has no vote.
export function supportLimit(d,tick,profile=columns[d.key]){
  const m=d.meta,bed=shoe(m),stock=d.clock[tick+1],h=stock-bed
  const [duration,settle,cap,rebound,spread]=bedding[m.id]||fixed
  let mean=h,bearing=h,bulk=0,area=0,contact=0
  if(profile&&Math.abs(profile[0]-h)<.002&&profile[1]>0&&profile[2]>0){
    const [,A,V,J,F]=profile
    bulk=V;area=A;contact=clamp(A/F)
    mean=clamp(V/A,0,h)
    bearing=clamp(J/V,mean,h)
  }
  // Springs stop at coil bind, punched blocks at the embedded fastener
  // height and folded paper at its loaded caliper. Forged stocks and coin
  // stacks have their own finite-strain, volume-conserving solve. For loose
  // fragments the recorded contact path already includes outward escape.
  const voidHeight=Math.max(0,h-bearing)
  const drop=Math.min(h*cap,voidHeight*settle*smooth(.025,.48,contact))
  const layer=Math.max(mean,h-drop)
  return {stock,bed,layer,limit:bed+layer,extra:h-layer,mean,bearing,bulk,area,contact,
    duration,rebound,spread}
}

export function travel(d){
  const c=d.clock
  let tick=0
  for(let i=4;i<c.length;i+=4)if(c[i+1]<c[tick+1])tick=i
  const support=supportLimit(d,tick)
  const {stock,bed,limit,layer,extra,duration,rebound,spread}=support
  const top=c[1],bottom=c[tick],begin=bottom-duration
  function die(t,base,lift=0){
    if(!extra)return Math.max(limit,base+lift)
    // Catch and raise the loaded plate continuously, without reversing
    // fracture. The small bedding correction vanishes at full extension.
    const y=base+lift
    const seated=smooth(begin,bottom,t)
    const ramp=t<=bottom?1-clamp(lift/Math.max(.001,top-base)):1-smooth(stock,top,y)
    return Math.max(limit,y-extra*seated*ramp)
  }
  function state(t,h,lift,enabled){
    const base=h-lift,face=enabled?die(t,base,lift):h
    const closure=enabled?smooth(begin,bottom,t):0
    const clearance=face-bed
    const drop=h-face
    const release=Math.max(0,t>=bottom?face-limit:lift)
    const recovery=smooth(0,Math.max(.42,extra*2.39),release)
    // Only the fraction actually compressed by the die is applied in the
    // renderer. Spring-back is a fraction of that small increment as well.
    const carried=t<bottom?Math.max(stock,base):stock
    const strain=closure*extra/Math.max(.001,carried-bed)
    const set=strain*(1.-rebound*recovery)
    return {bed,face,clearance,closure,set,flow:strain*(1.-.19*rebound*recovery),
      stock,drop,extra,layer,release,spread}
  }
  return {...support,begin,bottom,top,die,state}
}
