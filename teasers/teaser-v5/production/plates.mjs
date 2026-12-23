// Validate the source plates independently of their projection into either film.
import { readFile, readdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chainRows, chainColumns, tipRail } from '../../src/chainLayout.ts'
const read=(file)=>readFile(new URL('../capture/'+file, import.meta.url))
const all=(await readdir(new URL('../capture/', import.meta.url))).filter(k=>k.endsWith('.json'))
const captures={}
for(const file of all){
    const data=JSON.parse(await read(file))
    captures[file.slice(0,-5)]=data
    const png=await read(file.replace(/json$/,'png'))
    assert.deepEqual(data.viewport,[1280,832])
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1280*data.dpr,832*data.dpr])
}
const {home,stateless,forest5,ten,hyper,menu,menufx,leaf,focus,grid,tips,key,plain}=captures
const screens=new Set(['home','homehover','stateless','forest','forest5','ten','hyper','isolated','layer4',
    'menu','menufx','balanced','leaf','focus','grid','tips','key','plain',
    ...Array.from({length:14},(_,i)=>'step'+(4+i))])
const g=(d,k)=>d.geometry[k][0]
for(const name of screens)assert.equal(captures[name].dpr,3,name)
assert.match(home.body,/One public key/)
assert.deepEqual(home.geometry['.start-choice'].map(e=>e.text),['Stateful','Stateless'])
assert.equal(g(ten,'dialog[open]').w,514)
assert.match(g(ten,'dialog[open]').text,/hashes the ten roots in order/)
assert.match(g(ten,'dialog[open]').text,/leaf 414/)
assert.equal(g(menu,'.block-menu').w,296)
assert.match(g(menufx,'.block-menu').text,/A tree of one-time keys/)
assert.equal(leaf.geometry['.fx-key'].length,8)
assert.match(focus.geometry['.fx-key'][3].text,/Open chains for leaf 3/)
const matrix=g(key,'.chain-map')
const leftEdge=matrix.x-matrix.w/2
const topEdge=matrix.y-matrix.h/2
const {dy,y,center}=chainRows(matrix.h,32)
const {left,tipX}=chainColumns(matrix.w,false)
assert.equal(leftEdge+left,212)
assert.equal(leftEdge+tipX,910)
assert.equal(topEdge+y(0),390.109375)
assert.equal(dy,12.21875)
assert.equal(topEdge+center,579.5)
assert.equal(leftEdge+tipRail(matrix.w),1094)
assert.equal(g(tips,'.hash-tips').x,1094)
assert.equal(g(tips,'.hash-tips').y,579.5)
assert.equal(key.geometry['.fx-key'][3].x,709.75)
assert.equal(grid.starts.length,32)
const ordered = [grid,...Array.from({length:14},(_,i)=>captures['step'+(4+i)]),tips]
for(let i=0;i<ordered.length;i++){
  const snap=ordered[i]
  assert.deepEqual(snap.starts,grid.starts)
  const col=snap.geometry['.matrix-node[aria-colindex="16"]']
  const n=col.filter(c=>c.text.includes('computed')||c.text.includes('supplied')).length
  assert.equal(n,grid.starts.filter(k=>k+i>=15).length)
}
assert.match(key.body,/Public key · leaf 3/)
assert.match(plain.body,/Valid signature/)
console.log('All '+all.length+' desktop captures checked. Film uses '+screens.size+' distinct 3840 × 2496 plates, including every WOTS+C round.')
console.log('Checked both screen-space overlays, key positions and the number of finished tips at each round.')
