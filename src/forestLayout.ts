import { FORS_COUNT, FORS_HEIGHT, FORS_LEAVES } from './fors.ts'

export type Point = {x:number,y:number}
type Area = {width:number,height:number}

// Read across a row of ten trees on a screen wide enough for ten
// independent hit targets. On narrow screens turn the forest sideways.
export function forestLayout({width:w,height:h}:Area,joined=false) {
  const sideways = w<650 || (!joined && w<860 && h>w*.68)
  const inset = joined ? 36 : 62
  const pitch = sideways ? (h-inset-3)/FORS_COUNT : w/FORS_COUNT
  const hub = sideways ? {x:w-26,y:(h+inset-3)/2} : {x:w/2,y:joined?32:65}
  const root = sideways ? Math.max(187,w*.635) : joined ? 91+(h-260)*.32 : 95+(h-186)*.32
  // Leave one column for the selectable leaf numbers beside the trees.
  const span = sideways ? root-Math.min(138,Math.max(98,w*.25)) : h-96-root
  const breadth = pitch*(sideways ? .78:.84)
  function column(i:number,position:number) {
    const center = (i+.5)*pitch+(sideways?inset:0)
    // Local coordinates are fractions of the crown width and tree height.
    function at(u:number,v:number):Point {
      return sideways
        ? {x:root-span*v,y:center+(u-.5)*breadth}
        : {x:center+(u-.5)*breadth,y:root+span*v}
    }
    const u = (position+.5)/FORS_LEAVES
    const port = (i+.5)/FORS_COUNT-.5
    const tip = at(u,1)
    return {
      at,center,tip,head:at(.5,0),
      start:sideways ? {x:root-span-10,y:center} : {x:center,y:h-76},
      end:sideways ? {x:hub.x-21,y:hub.y+port*35} : {x:hub.x+port*94,y:hub.y+17},
      bounds:sideways
        ? {top:center-pitch/2,left:root-span-5,width:span+21,height:pitch}
        : {top:root-20,left:center-pitch/2,width:pitch,height:span+36},
    }
  }
  return {sideways,pitch,hub,root,span,breadth,column}
}
export type ForestLayout = ReturnType<typeof forestLayout>
export type Column = ReturnType<ForestLayout['column']>

// One branch from each fork follows the chosen index. Keep that branch
// to the left for a 0 and to the right for a 1, including at the edges.
export function forsPath(position:number,{width,height}:Area, miniature=false) {
  const cols = [0]
  const sides:number[] = []
  for (let i=FORS_HEIGHT-1;i>=0;i--) {
    const side = (position>>i)&1 ? 1 : -1
    sides.unshift(cols[0]-side)
    cols.unshift(cols[0]+side)
  }
  const min = Math.min(...cols,...sides), max = Math.max(...cols,...sides)
  const narrow = width<450
  const pad = miniature ? 4 : narrow ? 38 : 106
  const unit = Math.min(miniature ? 9 : narrow ? 42:74,(width-2*pad)/(max-min))
  const x = (i:number)=>width/2 + (i-(min+max)/2)*unit
  const top = miniature ? 3 : 36
  const pitch = (height-top-(miniature ? 3 : 41))/FORS_HEIGHT
  const radius = Math.min(narrow?9.5:12,pitch*.375)
  const nodes = cols.map((c,h)=>({
    x:x(c),y:top+pitch*(FORS_HEIGHT-h),sibling:h===FORS_HEIGHT?null:x(sides[h]),
    bit:(position>>h)&1,height:h,
  }))
  return {nodes,pitch,radius}
}

export function connect(a:Point,b:Point,sideways=false,bend=.08) {
  const dx=(b.x-a.x)*(sideways ? .53:bend), dy=(b.y-a.y)*(sideways?bend:.53)
  return `M${a.x} ${a.y} C${a.x+dx} ${a.y+dy} ${b.x-dx} ${b.y-dy} ${b.x} ${b.y}`
}
