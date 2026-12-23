import { Calculation } from './Calculation.tsx'
import { BipCode } from './BipCode.tsx'
import { ChainHash } from './ChainInspector.tsx'
import { TipHash, Field } from './Equation.tsx'
import type { FormulaChoice } from './FormulaLink.tsx'
import { HashChoice, HashFlow, addressTopic } from './HashFlow.tsx'
import { chainSteps, step, tipSteps, type CodeStep } from './bipSteps.ts'
import { TIP } from './proofSteps.ts'
import { hex } from './wots.ts'
import { inspectOperation, type ChainData } from './wotsTw.ts'
import { parentHash, type RootPath } from './rootPath.ts'
import type { useTopKey } from './useTopKey.ts'

type Readout = {
  path:RootPath, data:ReturnType<typeof useTopKey>, frame:number, chain:number, choice:FormulaChoice,
  playing:boolean, pause:()=>void
}

function PairHash({path,round,data,hash}:Pick<Readout,'path'|'data'> & {round:number,hash:ReturnType<typeof parentHash>}){
  if(!hash)return <p role="status">{data.failed?'The top tree could not be checked. Reload to try again.'
    :`Building the tree locally · ${data.count} of ${path.leaves} leaves`}</p>
  const {parts,height,index,result,left,right}=hash
  const final=round===path.depth
  return <HashFlow parts={parts} result={result} caption={final?path.root:'Parent '+round}
    address={addressTopic(parts[1],path.top?'XmssTree':'FxmssTree',`Height ${height} · index ${index}`)}
    input={{
      label:'Children',symbol:'M_2',preview:'Left then right',meta:'2 × 16 bytes',
      content:<>
        <p>The left child comes first. The parent address has height {height} and index {index}.</p>
        <Field label={'Left · '+left} value={hex(parts[2])}/>
        <Field label={'Right · '+right} value={hex(parts[3])}/>
      </>,
    }}
    operand="left ∥ right"/>
}

function StartOrChain({chains,chain,position}:{chains?:ChainData,chain:number,position:number}){
  if(!chains)return <p role="status">Deriving the chain starts…</p>
  const operation=inspectOperation(chains,chain,position)
  return <ChainHash operation={operation} cell={{chain,position}} generating/>
}

export function RootCalculation({path,data,frame,chain,choice,playing,pause}:Readout){
  const {slot,tree,top,steps,chains:n,depth}=path
  const position=Math.max(0,frame-steps.first)
  const round=frame-steps.leaf
  const chains=top?data.key:tree.proofs[slot].chains
  const source=step('keys','Key generation',undefined,top?1724:1725)
  let title,flow,code:CodeStep[]
  if(round<0){
    const tip=position===TIP
    title=frame===0
      ? <>The tree uses the <strong>secret seed</strong> and <strong>public seed</strong>. The signer saves sk_prf for later.</>
      :position===0
        ? <><strong>Leaf {slot} · Chain {chain}.</strong> The PRF derives a 16-byte secret from both seeds and this chain’s address.</>
        : <><strong>Leaf {slot} · Chain {chain} · {position-1} → {position}.</strong> F hashes the previous 16 bytes with a new step address.{tip?' This is the tip.':''}</>
    flow=<StartOrChain chains={chains} chain={chain} position={position}/>
    code=frame===0?[step('seeds','Split seed'),source,step('PRF','PRF')]:[...chainSteps(top,chain,position),source]
  }else if(round===0){
    title=<><strong>Leaf {slot}.</strong> Join {n} tips in order ({n} × 16 = {n*16} bytes). {path.compression} hashes them into one {path.scheme} public key.</>
    flow=chains?<TipHash chains={chains}/>:<p role="status">Calculating the tips…</p>
    code=tipSteps(top,true)
  }else{
    const hash=parentHash(path,round,data.levels)
    const nodeIndex=hash?.index??(slot>>round)
    const height=hash?.height??round
    const final=round===depth
    title=final?<><strong>{top?'Stateless':'Stateful'} root.</strong> Copy these 16 bytes into both keys. They occupy public key bytes {top?'16–31':'32–47'}.</>
      :<><strong>Pair {round} of {depth} on this path.</strong> {top&&hash
        ? `H combines ${hash.left.toLowerCase()} with ${hash.right.toLowerCase()} to make one parent.`
        : 'H hashes two children, left first. The result goes into the next pair.'}</>
    flow=<PairHash path={path} data={data} hash={hash} round={round}/>
    code=[step(top?'xmssNode':'fxNode','Parent',`node_height = ${height}   ·   node_index = ${nodeIndex}`),
      step('H','H'),step(top?'XmssTree':'FxmssTree','ADRS'),source]
  }
  return <Calculation title={title} className="rt-calculation" quiet={playing} pause={pause}>
    <HashChoice.Provider value={choice}>
      {top&&data.leafFailed&&round<=0?<p role="status">Couldn’t check this leaf. Reload to try again.</p>:flow}
    </HashChoice.Provider>
    <BipCode steps={code} pause={pause}/>
  </Calculation>
}
