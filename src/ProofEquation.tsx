import { checkSteps, step as code } from './bipSteps.ts'
import { MESSAGE_DIGITS, type ChainSet, type TwChains } from './wotsTw.ts'
import { hashInput, hex, type Chains } from './wots.ts'
import { addressTopic, HashFlow } from './HashFlow.tsx'
import { SignatureSize } from './SignatureSize.tsx'
import { NODE_BYTES } from './fxmss.ts'
import { GRIND, POSITIONS, SUM, TIP, progressAt, type Timeline } from './proofSteps.ts'
import { Equation, Field, KeyEquation } from './Equation.tsx'

export type TreeTrace = {
  hashes: string[], siblings: string[], expected: string, wrongAt: number
}

export function GrindHash({ chains, counter, mapped }: { chains: Pick<Chains,'keyIndex'|'leafHeight'|'leaf'|'treeShape'|'treeDepth'|'digest'|'counter'>, counter: number, mapped: string }) {
  const parts = hashInput.grind(chains, counter)
  return <HashFlow parts={parts} result={mapped} caption="32 digits"
    address={addressTopic(parts[1], 'WotsCGrind', 'Leaf ' + chains.leaf)}
    input={{
      label: 'Message', preview: 'Counter ' + counter, meta: '32 + 8 + 2 bytes',
      content: <>
        <p>The verifier combines the message digest with counter {chains.counter} from the signature.</p>
        <Field label="Message digest · message_digest" value={hex(parts[2])} />
        <div className="counter-bytes">
          <Field label="Eight zero bytes" value={hex(parts[3])} />
          <Field label={'Counter ' + counter + ' · big-endian'} value={hex(parts[4])} />
        </div>
      </>,
    }}
    operand="digest ∥ 8 zeros ∥ counter"
    explanation="Each hexadecimal digit selects a starting position from 0 to 15." />
}

function Mapping({ chains, index, frame, pause }: {
  chains: Chains, index: number, frame: number, pause: () => void
}) {
  const { mapped, counter, rows, sum } = chains
  const positions = rows.map(row => row.start)
  const digits = <div className="digit-table">{positions.map((d, i) =>
    <div key={i} aria-current={i === index ? 'true' : undefined}><span>{mapped[i]}</span><b>{d}</b></div>)}</div>
  if (frame === GRIND) {
    const formula = <><i>G</i> = <i>H</i><sub>grind</sub>(pk_seed, ADRS, digest, {counter})</>
    return <Equation title="Find the starting positions" symbol="indexes"
      steps={[code('H_grind','Hash','counter = '+counter),code('wots_c_map_digest','Digits',undefined,849)]} cycle={mapped} pause={pause}
      trigger={<>Counter {counter}</>} formula={formula}
      flow={<GrindHash chains={chains} counter={counter} mapped={mapped} />} />
  }
  if (frame === POSITIONS) return <Equation title="Read one digit per chain"
    steps={[code('wots_c_map_digest','Digits','indexes['+index+'] = '+positions[index],849),code('base_2b','Read bits','b = 4')]} cycle={index} pause={pause}
    trigger="32 positions"
    summary={<>
      <p>Each hexadecimal digit gives a position from 0 to 15. Chain {index} starts at {positions[index]}.</p>{digits}
    </>}
    formula={<><i>d</i> = base_2b(<i>G</i>, 4, 32)</>}>
    <Field label="G · 16 bytes in hex" value={mapped} />
    <p>Take four bits at a time, high bits first. The upper number is hexadecimal and the lower one is decimal. Each digit picks a position from 0 to 15.</p>
    <p>Chain {index} starts at {positions[index]}. Its supplied value occupies bytes {2 + 16 * index}–{17 + 16 * index} of WOTS+C, counting from zero.</p>
    <Field label={'Supplied value for chain ' + index} value={rows[index].values[0]} />
  </Equation>
  return <Equation title="Check all 32 starting positions"
    steps={[code('wots_c_map_digest','Check','sum(indexes) = '+sum),code('H_grind','Hash')]} cycle={mapped} pause={pause}
    trigger={<>Sum {sum} ✓</>}
    summary={<>
      <p>The 32 positions add up to {sum}. That leaves 32 × 15 − {sum} = {32 * TIP - sum} forward hashes.</p>{digits}
    </>}
    formula={<>Σ <i>d</i><sub>i</sub> = 240</>}>
    <p>The signer searches from zero for the first counter that works. The verifier tests it once and stops if the sum differs from 240.</p>
    <p>{positions.join(' + ')} = <b>{sum}</b></p>
    <p>Each chain ends at 15. The verifier performs 32 × 15 − {sum} = 240 forward hashes, then one hash to combine all tips.</p>
    <p>Any increase in one start would require decreasing at least one other. Moving backwards along that chain requires an earlier hash input.</p>
  </Equation>
}

function TwMapping({ chains, index, frame, pause }: {
  chains: TwChains, index: number, frame: number, pause: () => void
}) {
  const { message, rows, sum, checksum } = chains
  const checks = rows.slice(MESSAGE_DIGITS).map(row => row.start)
  const hexSum = checksum.toString(16).padStart(3, '0')
  if (frame === SUM) return <Equation title="Three checksum chains" symbol="checksum_indexes"
    steps={[code('wots_tw_message_to_indexes','Checksum','checksum = '+checksum),code('base_2b','Digits','b = 4')]}
    cycle={checksum} pause={pause} trigger={'Checksum ' + checksum}
    summary={<>
      <p>The 32 message positions add up to {sum}. Subtract that from the largest possible sum, 32 × 15.</p>
      <div className="checksum-value">480 − {sum} = {checksum} = <code>0x{hexSum}</code></div>
      <div className="checksum-columns">{checks.map((n,i) =>
        <div key={i}><span>Chain {32+i}</span><code>{hexSum[i]} → {n}</code></div>)}</div>
    </>}
    formula={<>{checks[0]} × 16² + {checks[1]} × 16 + {checks[2]} = {checksum}</>}>
    <p>Use three hexadecimal digits, keeping any leading zeros. Each digit selects a position on a separate checksum chain.</p>
    <p>Increasing a message digit reduces the checksum. At least one checksum chain would need an earlier value, which forward hashing cannot give you.</p>
  </Equation>
  const digit = index < MESSAGE_DIGITS ? index : 0
  return <Equation title={frame === GRIND ? 'Read the 16-byte message' : 'One digit per chain'}
    steps={[code('wots_tw_message_to_indexes','Digits','msg_indexes['+digit+'] = '+rows[digit].start,699),code('base_2b','Read bits','b = 4')]}
    cycle={digit} pause={pause} trigger={frame === GRIND ? '16 B message' : '32 positions'}
    summary={<>
      <p>Each byte gives two positions. Read the left hexadecimal digit first, then the right.</p>
      <div className="digit-table">{rows.slice(0, MESSAGE_DIGITS).map((row,i) =>
        <div key={i} aria-current={i === digit ? 'true' : undefined}><span>{message[i]}</span><b>{row.start}</b></div>)}</div>
      <p>Digit {digit} is <code>0x{message[digit]}</code>, so chain {digit} starts at {rows[digit].start}.</p>
    </>}
    formula={<>d = base_2b(message, 4, 32)</>}>
    <Field label={(chains.layer === 0 ? 'FORS public key' : 'Layer ' + (chains.layer-1) + ' root') + ' · 16 bytes'} value={message} />
    <p>Layer {chains.layer} signs these 16 bytes. Each group of four bits gives a position from 0 to 15. The final three positions come from the checksum.</p>
  </Equation>
}

export function ProofEquation({ chains, frame, steps, index, pinned, pause, siblings }: {
  chains: ChainSet, frame: number, steps: Timeline, index: number, pinned: number | null,
  pause: () => void, siblings?: string[]
}) {
  const { rounds, level } = progressAt(frame, steps)
  const { rows } = chains
  if (frame === 0) return <SignatureSize chains={chains} index={index} pause={pause} siblings={siblings} />
  if (pinned !== null || (frame > SUM && frame < steps.tips)) {
    const count = rows.reduce((n,r) => n + Math.min(rounds, TIP - r.start), 0)
    const total = rows.reduce((n,r) => n + TIP - r.start, 0)
    return <span><b>{count}</b> / {total} hashes</span>
  }
  if (frame === steps.tips) return <span>{rows.length} tips · {rows.length * NODE_BYTES} B</span>
  if (level === 0) return <KeyEquation chains={chains} pause={pause} trigger={rows.length + ' tips → 1 key'} />
  if (chains.scheme === 'WOTS-TW') return <TwMapping chains={chains} frame={frame} index={index} pause={pause} />
  return <Mapping chains={chains} index={index} frame={frame} pause={pause} />
}

export function CompareRoot({ tree, pause }: { tree: TreeTrace, pause: () => void }) {
  const { hashes, wrongAt, expected } = tree
  const last = hashes.at(-1)!
  const matches = last === expected
  return <Equation title="Compare all 16 bytes" symbol="sf_root" steps={checkSteps(true,matches)} pause={pause} cycle={last}
    trigger={<strong className={matches ? 'sum-ok' : 'sum-bad'}>{matches ? 'Roots match ✓' : 'Roots differ'}</strong>}
    summary={<>
      <Field label="Rebuilt root · root" value={last} />
      <Field label="Expected root · sf_root" value={expected} />
      <p>{matches ? 'The leaf and its sibling hashes reconstruct the expected root.' : wrongAt === 0 ? 'Changing a chain changed the leaf and every parent.' : 'The first different parent is at level ' + wrongAt + '.'}</p>
    </>}
    formula={<><i>Root</i><sub>rebuilt</sub> {matches ? '=' : '≠'} <i>Root</i><sub>expected</sub></>}>
    <p>A SHRINCS verifier compares all 16 bytes with the stateful root in the public key.</p>
  </Equation>
}
