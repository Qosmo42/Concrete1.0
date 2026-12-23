import assert from 'node:assert/strict'
import test from 'node:test'
import { routeDigits, TOP } from '../src/hyperPath.ts'
import { childTree, layerSizes, leafWindow, levelsFor, subtree, treeCount, treeLevels } from '../src/hyperStructure.ts'
import { forestIndex, FORS_HEIGHT, FORS_LEAVES, treeNumbers } from '../src/fors.ts'

test('four transitions from the single top tree give 36 bits of bottom tree indices', () => {
  assert.deepEqual(layerSizes, [
    {layer:4, count:1},
    {layer:3, count:512},
    {layer:2, count:262_144},
    {layer:1, count:134_217_728},
    {layer:0, count:68_719_476_736},
  ])
  for (let layer=TOP; layer>0; layer--) {
    const lastParent=treeCount(layer)-1
    assert.equal(childTree(layer,0,0),0)
    assert.equal(childTree(layer,lastParent,511),treeCount(layer-1)-1)
    if(lastParent>0) assert.equal(childTree(layer,lastParent-1,511)+1,childTree(layer,lastParent,0))
  }
  assert.equal(treeCount(0)*512,2**45)
})

test('the tree and leaf displayed in a parent invert the signature address exactly', () => {
  for (const tree of [0, 511, 512, 317_327_035, 2**32, 2**36-1]) {
    const route=routeDigits(tree,414)
    for (const parent of route.slice(1)) {
      assert.equal(childTree(parent.layer,parent.tree,parent.key),route[parent.layer-1].tree)
    }
  }
  assert.equal(childTree(1,619_779,187),317_327_035)
  assert.equal(childTree(1,619_779,188),317_327_036)
  assert.throws(()=>childTree(0,0,0),RangeError)
  assert.throws(()=>childTree(4,1,0),RangeError)
  assert.throws(()=>childTree(1,0,512),RangeError)
  assert.throws(()=>treeCount(5),RangeError)
})

test('every leaf is at depth nine with exactly two equal subtrees at every fork', () => {
  assert.deepEqual(treeLevels.map(row=>row.count),[1,2,4,8,16,32,64,128,256,512])
  assert.equal(treeLevels.reduce((total,row)=>total+row.count,0),1023)
  for (let leaf=0; leaf<512; leaf++) {
    for (const level of treeLevels) {
      const node=subtree(leaf,level)
      assert.equal(node.index,leaf >> level.height)
      assert.ok(node.start<=leaf && node.end>=leaf)
      assert.equal(node.end-node.start+1,level.span)
      assert.equal(node.center,(node.start+node.end+1)/1024)
      if (level.depth===0) continue
      const parent=subtree(leaf,treeLevels[level.depth-1])
      const sibling=subtree(leaf ^ level.span,level)
      assert.equal(parent.center,(node.center+sibling.center)/2)
      assert.equal(parent.start,Math.min(node.start,sibling.start))
      assert.equal(parent.end,Math.max(node.end,sibling.end))
    }
  }
  const {index,start,end}=subtree(414,treeLevels[6])
  assert.deepEqual([index,start,end],[51,408,415])
})

test('the magnified strip retains the selected position at both responsive sizes', () => {
  for (const size of [8,16]) {
    for (let leaf=0; leaf<512; leaf++) {
      const window=leafWindow(leaf,size)
      assert.equal(window.length,size)
      assert.equal(window[leaf%size],leaf)
      assert.ok(window[0]>=0 && window[size-1]<512)
      assert.equal(window[size-1]-window[0],size-1)
    }
  }
})

test('FORS level positions map to the forest-wide ADRS index at each height',()=>{
  const levels=levelsFor(FORS_HEIGHT)
  for(const tree of treeNumbers){
    for(const leaf of [0,1,781,1541,4095,4096,FORS_LEAVES-1]){
      for(const level of levels){
        const node=subtree(leaf,level)
        assert.equal(tree*level.count+node.index,forestIndex(tree,leaf,level.height))
        assert.ok(node.start<=leaf && leaf<=node.end)
        assert.equal(level.count*(node.end-node.start+1),FORS_LEAVES)
      }
    }
  }
})
