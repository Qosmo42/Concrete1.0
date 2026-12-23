import { treeBits, treeBytes, leafBytes, digestWidth } from './digest.ts'
export { digestByte, digestFields, digestWidth } from './digest.ts'
import { FORS_COUNT, FORS_HEIGHT, FORS_DIGEST_BYTES, FORS_BYTES, FORS_BITS } from './fors.ts'
import { NODE_BYTES, WOTS_BYTES } from './fxmss.ts'
import { N_LAYERS, HYPER_BYTES, LAYER_BYTES } from './hyperPath.ts'
import { TIP } from './proofSteps.ts'
import { MESSAGE_DIGITS } from './wotsTw.ts'
import { TW_CHAINS, XMSS_HEIGHT } from './xmss.ts'

// Same order and identifiers as the two tables in BIP 363. An entry named
// n or h has only a FIPS 205 symbol. Neither is a named SHRINCS constant.
export { rootHeight, indexBits, statefulBytes } from './signatureFormat.ts'
import { rootHeight, indexBits, statefulBytes } from './signatureFormat.ts'
export const balancedLimit = 32
const chainBits = Math.log2(TIP + 1)
const cSize = WOTS_BYTES - 2
const cCount = cSize / NODE_BYTES
const twSize = TW_CHAINS * NODE_BYTES
const checksumMax = MESSAGE_DIGITS * TIP
const sphxSize = NODE_BYTES + FORS_BYTES + HYPER_BYTES

const min = statefulBytes(1)
const max = statefulBytes(rootHeight)
export const sections = {
  c: ['WOTS+C', 'wots-c'],
  fx: ['FXMSS', 'fxmss'],
  sf: ['Stateful signature', 'signing'],
  hash: ['Hash output', 'adrs'],
  tw: ['WOTS-TW', 'wots-tw'],
  ht: ['Hypertree', 'hypertree'],
  fors: ['FORS', 'fors'],
  sl: ['Stateless signature', 'signing/stateless'],
  digest: ['Message digest', 'adrs/digest'],
} as const
export type Section = keyof typeof sections
export type Entry = {
  name: string
  value: number
  unit: string
  section: Section
  meaning: string
  equation: string
  fips?: string
  formula?: string
}

export const parameters: Entry[] = [
  { name:'WOTS_C_CHAIN_BITS', value:chainBits, unit:'bits', section:'c',
    meaning:'Each group of four bits picks a position on one WOTS+C chain.',
    equation:'2⁴ = 16 positions' },
  { name:'WOTS_C_CHAIN_COUNT', value:cCount, unit:'chains', section:'c',
    meaning:'Each row is one chain. The signer sends one value from each row.',
    equation:'32 × 4 bits = 128 bits' },
  { name:'FXMSS_HEIGHT', value:rootHeight, unit:'', section:'fx',
    meaning:'The root always has height 255. Every edge down subtracts one, so a leaf can be at most 255 edges deep.',
    equation:'255 − leaf depth = leaf height' },
  { name:'BXMSS_MAX_DEPTH', value:balancedLimit, unit:'levels', section:'fx',
    meaning:'Only balanced trees have this limit. Each extra level doubles the number of one-time keys.',
    equation:'2³² = 4,294,967,296 leaves' },
  { name:'FXMSS_INDEX_BITS', value:indexBits, unit:'bits', section:'fx',
    meaning:'The index numbers nodes from the left at a given depth. The signature reserves at most four bytes for it.',
    equation:'32 bits ÷ 8 = 4 bytes' },
  { name:'n', fips:'n', value:NODE_BYTES, unit:'bytes', section:'hash',
    meaning:'Both paths keep the first 16 bytes of each tweakable hash. Only FIPS 205 gives this width a name.',
    equation:'16 bytes × 8 = 128 bits' },
  { name:'WOTS_TW_CHAIN_BITS', fips:'lg_w', value:chainBits, unit:'bits', section:'tw',
    meaning:'One four-bit digit picks a position on a message chain or a checksum chain.',
    equation:'2⁴ = 16 positions' },
  { name:'SPHX_LAYER_COUNT', fips:'d', value:N_LAYERS, unit:'layers', section:'ht',
    meaning:'The proof crosses one XMSS tree in each layer. Each upper layer signs the root from the layer below.',
    equation:'5 layers × 9 levels = 45 levels' },
  { name:'SPHX_XMSS_HEIGHT', fips:"h'", value:XMSS_HEIGHT, unit:'levels', section:'ht',
    meaning:'Inside one XMSS tree, nine sibling hashes connect the chosen leaf to its root.',
    equation:'2⁹ = 512 leaves per tree' },
  { name:'SPHX_FORS_HEIGHT', fips:'a', value:FORS_HEIGHT, unit:'levels', section:'fors',
    meaning:'Thirteen digest bits choose one leaf in each tree. Its proof needs one sibling per level.',
    equation:'2¹³ = 8,192 leaves per tree' },
  { name:'SPHX_FORS_COUNT', fips:'k', value:FORS_COUNT, unit:'trees', section:'fors',
    meaning:'Each tree proves one selection. Hash the ten roots together to get the FORS public key.',
    equation:'10 trees × 13 bits = 130 bits' },
]

export const constants: Entry[] = [
  { name:'WOTS_C_CHAINS_SIZE', value:cSize, unit:'bytes', section:'c',
    meaning:'Count one 16-byte signature value per chain. The two-byte counter is separate.',
    formula:'WOTS_C_CHAIN_COUNT × 16', equation:'32 × 16 = 512 bytes' },
  { name:'WOTS_C_CONSTANT_SUM', value:cCount * TIP / 2, unit:'', section:'c',
    meaning:'The signer tries counters until the 32 selected positions add up to this target.',
    formula:'ceildiv((WOTS_C_CHAIN_COUNT − 1) × (2^WOTS_C_CHAIN_BITS − 1) + 2^WOTS_C_CHAIN_BITS − 2^(WOTS_C_CHAIN_BITS × WOTS_C_CHAIN_COUNT − 128), 2)',
    equation:'⌈(31 × 15 + 16 − 1) / 2⌉ = 240' },
  { name:'FXMSS_SIGNATURE_SIZE_MIN', value:min.proof, unit:'bytes', section:'fx',
    meaning:'The shallowest leaf needs only one sibling next to its WOTS+C signature.',
    formula:'2 + WOTS_C_CHAINS_SIZE + 16', equation:'2 + 512 + 16 = 530 bytes' },
  { name:'FXMSS_SIGNATURE_SIZE_MAX', value:max.proof, unit:'bytes', section:'fx',
    meaning:'The deepest unbalanced leaf needs 255 sibling hashes.',
    formula:'2 + WOTS_C_CHAINS_SIZE + 16 × FXMSS_HEIGHT', equation:'2 + 512 + 16 × 255 = 4,594 bytes' },
  { name:'SHRINCS_SF_SIGNATURE_SIZE_MIN', value:min.total, unit:'bytes', section:'sf',
    meaning:'A depth-one signature has a one-byte index and the shortest FXMSS proof.',
    formula:'1 + 16 + 1 + FXMSS_SIGNATURE_SIZE_MIN', equation:'1 + 16 + 1 + 530 = 548 bytes' },
  { name:'SHRINCS_SF_SIGNATURE_SIZE_MAX', value:max.total, unit:'bytes', section:'sf',
    meaning:'At depth 255 the index takes four bytes even when its value is small.',
    formula:'1 + 16 + ceildiv(FXMSS_INDEX_BITS, 8) + FXMSS_SIGNATURE_SIZE_MAX',
    equation:'1 + 16 + 4 + 4,594 = 4,615 bytes' },
  { name:'WOTS_TW_CHAIN_COUNT1', fips:'len1', value:MESSAGE_DIGITS, unit:'chains', section:'tw',
    meaning:'The first 32 chains carry the 128-bit message, four bits at a time.',
    formula:'ceildiv(128, WOTS_TW_CHAIN_BITS)', equation:'128 ÷ 4 = 32 chains' },
  { name:'WOTS_TW_CHECKSUM_MAX', fips:'max_checksum', value:checksumMax, unit:'', section:'tw',
    meaning:'Each digit contributes 15 minus its value. The checksum peaks when all message digits are zero.',
    formula:'WOTS_TW_CHAIN_COUNT1 × (2^WOTS_TW_CHAIN_BITS − 1)', equation:'32 × (2⁴ − 1) = 480' },
  { name:'WOTS_TW_CHAIN_COUNT2', fips:'len2', value:TW_CHAINS - MESSAGE_DIGITS, unit:'chains', section:'tw',
    meaning:'The largest checksum, 480, needs nine bits. Two chains hold only eight, so a third is needed.',
    formula:'ceildiv(bit_length(WOTS_TW_CHECKSUM_MAX), WOTS_TW_CHAIN_BITS)', equation:'⌈9 bits ÷ 4 bits per chain⌉ = 3 chains' },
  { name:'WOTS_TW_CHAIN_COUNT', fips:'len', value:TW_CHAINS, unit:'chains', section:'tw',
    meaning:'Combine the message chains and the three checksum chains into one key.',
    formula:'WOTS_TW_CHAIN_COUNT1 + WOTS_TW_CHAIN_COUNT2', equation:'32 + 3 = 35 chains' },
  { name:'WOTS_TW_CHAINS_SIZE', value:twSize, unit:'bytes', section:'tw',
    meaning:'A WOTS-TW signature carries one 16-byte value from every chain.',
    formula:'WOTS_TW_CHAIN_COUNT × 16', equation:'35 × 16 = 560 bytes' },
  { name:'SPHX_XMSS_SIGNATURE_SIZE', value:LAYER_BYTES, unit:'bytes', section:'ht',
    meaning:'One XMSS proof joins a WOTS-TW signature with nine sibling hashes.',
    formula:'WOTS_TW_CHAINS_SIZE + 16 × SPHX_XMSS_HEIGHT', equation:'560 + 16 × 9 = 704 bytes' },
  { name:'HYPERTREE_SIGNATURE_SIZE', value:HYPER_BYTES, unit:'bytes', section:'ht',
    meaning:'The hypertree carries five XMSS proofs in order from layer 0 to layer 4.',
    formula:'SPHX_LAYER_COUNT × SPHX_XMSS_SIGNATURE_SIZE', equation:'5 × 704 = 3,520 bytes' },
  { name:'FORS_DIGEST_SIZE', value:FORS_DIGEST_BYTES, unit:'bytes', section:'digest',
    meaning:'Ten selections need 130 bits. The last six bits of byte 16 are unused.',
    formula:'ceildiv(SPHX_FORS_COUNT × SPHX_FORS_HEIGHT, 8)', equation:'⌈(10 × 13) ÷ 8⌉ = 17 bytes' },
  { name:'FORS_SIGNATURE_SIZE', value:FORS_BYTES, unit:'bytes', section:'fors',
    meaning:'For each tree the signer sends one secret value and thirteen sibling hashes.',
    formula:'16 × SPHX_FORS_COUNT × (SPHX_FORS_HEIGHT + 1)', equation:'16 × 10 × (13 + 1) = 2,240 bytes' },
  { name:'SPHX_SIGNATURE_SIZE', value:sphxSize, unit:'bytes', section:'sl',
    meaning:'The stateless payload joins the randomizer, the FORS proof and the hypertree proof.',
    formula:'16 + FORS_SIGNATURE_SIZE + HYPERTREE_SIGNATURE_SIZE', equation:'16 + 2,240 + 3,520 = 5,776 bytes' },
  { name:'SHRINCS_SL_SIGNATURE_SIZE', value:sphxSize + 1, unit:'bytes', section:'sl',
    meaning:'One leading byte, 0xff, identifies the stateless path. All remaining bytes belong to its payload.',
    formula:'1 + SPHX_SIGNATURE_SIZE', equation:'1 + 5,776 = 5,777 bytes' },
  { name:'SPHX_TREE_INDEX_BITS', value:treeBits, unit:'bits', section:'ht',
    meaning:'Four groups of nine bits locate the bottom tree. Each group selects a leaf in a higher layer.',
    formula:'SPHX_XMSS_HEIGHT × (SPHX_LAYER_COUNT − 1)', equation:'9 × (5 − 1) = 36 bits' },
  { name:'SPHX_DIGEST_TREE_INDEX_SIZE', value:treeBytes, unit:'bytes', section:'digest',
    meaning:'The bottom tree index uses the low 36 bits of this five-byte field.',
    formula:'ceildiv(SPHX_TREE_INDEX_BITS, 8)', equation:'⌈36 ÷ 8⌉ = 5 bytes' },
  { name:'SPHX_DIGEST_LEAF_INDEX_SIZE', value:leafBytes, unit:'bytes', section:'digest',
    meaning:'The low nine bits select one of 512 leaves in the bottom tree.',
    formula:'ceildiv(SPHX_XMSS_HEIGHT, 8)', equation:'⌈9 ÷ 8⌉ = 2 bytes' },
  { name:'h', fips:'h', value:N_LAYERS * XMSS_HEIGHT, unit:'levels', section:'ht',
    meaning:'FIPS 205 calls the total height h. Count the nine Merkle levels inside each of five layers.',
    formula:'SPHX_LAYER_COUNT × SPHX_XMSS_HEIGHT', equation:'5 × 9 = 45 levels' },
  { name:'SPHX_DIGEST_PREFIX_SIZE', fips:'m', value:digestWidth, unit:'bytes', section:'digest',
    meaning:'The stateless path reads three fields from the front of the digest. Each rounds up to whole bytes separately.',
    formula:'FORS_DIGEST_SIZE + SPHX_DIGEST_TREE_INDEX_SIZE + SPHX_DIGEST_LEAF_INDEX_SIZE',
    equation:'17 + 5 + 2 = 24 bytes' },
]

export const entries = [...parameters, ...constants]
export function isStateful(entry: Entry) {
  return entry.section === 'c' || entry.section === 'sf' || entry.section === 'fx'
}
export const formatNumber = (value: number) => value.toLocaleString('en-US')
export const parameterLink = (name: string) => '#parameters/' + name

const normalize = (s:string) => s.toLowerCase().replace(/[′’]/g,"'").replace(/[\s_`,+−–‑-]+/g,'')
export function lookup(name: string) {
  const query = normalize(name)
  return entries.find(e => normalize(e.name) === query || (e.fips && normalize(e.fips) === query))
}

export function searchEntries(query:string) {
  const term = normalize(query.trim())
  const exact = lookup(term)
  if (exact) return [exact]
  return entries.filter(e => normalize([e.name, e.fips, sections[e.section][0], e.value, e.unit].join(' ')).includes(term))
}

type Part = {label:string, size:number, detail:string, ref?:string}
export function signatureParts(name:string):Part[] {
  const maxDepth = name.endsWith('_MAX')
  const depth = maxDepth ? rootHeight : 1
  const fxName = maxDepth ? 'FXMSS_SIGNATURE_SIZE_MAX' : 'FXMSS_SIGNATURE_SIZE_MIN'
  const randomizer = {label:'R', size:NODE_BYTES, detail:'The message randomizer.'}
  switch (name) {
    case 'FXMSS_SIGNATURE_SIZE_MIN':
    case 'FXMSS_SIGNATURE_SIZE_MAX':
      return [
        {label:'Counter',size:2,detail:'The WOTS+C counter used to find the target sum.',ref:'WOTS_C_CONSTANT_SUM'},
        {label:'Chain values',size:cSize,detail:'One value from each of 32 chains.',ref:'WOTS_C_CHAINS_SIZE'},
        {label:'Siblings',size:NODE_BYTES*depth,detail:maxDepth?'255 sibling hashes, one for each level.':'One sibling hash for the shortest path.',ref:'FXMSS_HEIGHT'},
      ]
    case 'SHRINCS_SF_SIGNATURE_SIZE_MIN':
    case 'SHRINCS_SF_SIGNATURE_SIZE_MAX':
      return [
        {label:'Height',size:1,detail:'The leaf height is '+(rootHeight-depth)+' at depth '+depth+'.',ref:'FXMSS_HEIGHT'},
        randomizer,
        {label:'Index',size:statefulBytes(depth).index,detail:'The byte width depends on leaf depth, capped at four bytes.',ref:'FXMSS_INDEX_BITS'},
        {label:'FXMSS',size:statefulBytes(depth).proof,detail:'The WOTS+C signature and its authentication path.',ref:fxName},
      ]
    case 'SPHX_XMSS_SIGNATURE_SIZE':
      return [
        {label:'WOTS-TW',size:twSize,detail:'35 chain values, each 16 bytes.',ref:'WOTS_TW_CHAINS_SIZE'},
        {label:'Siblings',size:XMSS_HEIGHT*NODE_BYTES,detail:'One 16-byte sibling for every XMSS level.',ref:'SPHX_XMSS_HEIGHT'},
      ]
    case 'HYPERTREE_SIGNATURE_SIZE':
      return Array.from({length:N_LAYERS},(_,i)=>({
        label:'Layer '+i,size:LAYER_BYTES,ref:'SPHX_XMSS_SIGNATURE_SIZE',
        detail:i===0?'Layer 0 signs the FORS public key.':`Layer ${i} signs the root of layer ${i-1}.`,
      }))
    case 'FORS_SIGNATURE_SIZE':
      return Array.from({length:FORS_COUNT},(_,i)=>({
        label:'Tree '+i,size:FORS_BYTES/FORS_COUNT,ref:'SPHX_FORS_HEIGHT',
        detail:'One secret value and 13 sibling hashes. Each is 16 bytes.',
      }))
    case 'SPHX_SIGNATURE_SIZE':
      return [randomizer,
        {label:'FORS',size:FORS_BYTES,detail:'Ten selections and their proofs.',ref:'FORS_SIGNATURE_SIZE'},
        {label:'Hypertree',size:HYPER_BYTES,detail:'Five XMSS proofs above the FORS public key.',ref:'HYPERTREE_SIGNATURE_SIZE'},
      ]
    case 'SHRINCS_SL_SIGNATURE_SIZE':
      return [
        {label:'Indicator',size:1,detail:'0xff marks a stateless signature.'},
        {label:'SLH-DSA',size:sphxSize,detail:'The randomizer, FORS and hypertree signatures.',ref:'SPHX_SIGNATURE_SIZE'},
      ]
    default: throw new Error('Unknown signature size')
  }
}
