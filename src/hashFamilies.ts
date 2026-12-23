import type { AddressKind } from './AddressView.tsx'

// The three sections of BIP 363, "Hash and Pseudorandom Functions".
// Group by the job in SHRINCS. H_msg_sf also has a tweak and H_msg_sl is
// keyed by R, but the BIP presents both under message digests.
export const families = {
  tweak: {
    label: 'Tweakable hash', title: 'Tweakable hashes',
    clue: 'ADRS ties the hash to a location.',
    who: 'Signer and verifier', bytes: 16,
  },
  prf: {
    label: 'Pseudorandom function', title: 'Pseudorandom functions',
    clue: 'A secret key makes the output unpredictable.',
    who: 'Signer only', bytes: 16,
  },
  digest: {
    label: 'Message digest', title: 'Message digest functions',
    clue: 'Hash message M with randomizer R.',
    who: 'Signer and verifier', bytes: 32,
  },
} as const

type Family = keyof typeof families
type Role = {family:Family, purpose:string, explanation:string}

export const functions = {
  F: {
    family:'tweak', purpose:'Hash one value',
    explanation:'F advances a chain by one step or turns a FORS secret into a leaf. Change the address and the same input hashes differently.',
  },
  H: {
    family:'tweak', purpose:'Hash two children',
    explanation:'H hashes the left child followed by the right child. The address identifies their parent.',
  },
  T_sf: {
    family:'tweak', purpose:'Combine 32 WOTS+C tips',
    explanation:'Hash the tips in chain order at the selected FXMSS leaf. The result is its WOTS+C public key.',
  },
  T_sl: {
    family:'tweak', purpose:'Combine 35 WOTS-TW tips',
    explanation:'Hash the 32 message tips and three checksum tips in order to get one XMSS leaf at this address.',
  },
  T_k: {
    family:'tweak', purpose:'Combine ten FORS roots',
    explanation:'Hash the roots in tree order at the FORS address. The resulting public key is the message for layer 0 of the hypertree.',
  },
  H_grind: {
    family:'tweak', purpose:'Test a WOTS+C counter',
    explanation:'The signer tries counters until the 32 digits sum to 240. The verifier checks the supplied counter once. Both use just the first ten ADRS bytes.',
  },
  PRF: {
    family:'prf', purpose:'Derive a secret',
    explanation:'ADRS selects a chain start or a FORS secret. Deriving it requires the signer’s secret seed, sk_seed.',
  },
  PRF_msg_sf: {
    family:'prf', purpose:'Make R for stateful signing',
    explanation:'The HMAC-SHA256 key is sk_prf followed by 48 bytes of 0xff. The signer includes the leaf in the data and sends R in the signature.',
  },
  PRF_msg_sl: {
    family:'prf', purpose:'Make R for stateless signing',
    explanation:'The signer uses sk_prf as the HMAC-SHA256 key and hashes opt_rand followed by M. The signature carries R.',
  },
  H_msg_sf: {
    family:'digest', purpose:'Digest a stateful message',
    explanation:'The first hash includes M. Its result, inner, goes into the second hash. The leaf height and index act as a tweak in both hashes.',
  },
  H_msg_sl: {
    family:'digest', purpose:'Digest a stateless message',
    explanation:'The first hash includes M. Its result, inner, goes into the second hash. The verifier gets R, the key for this digest, from the signature.',
  },
} as const satisfies Record<string,Role>
export type FunctionName = keyof typeof functions

export const groups = (Object.keys(families) as Family[]).map(id=>({
  id, ...families[id],
  members:(Object.keys(functions) as FunctionName[]).filter(name=>functions[name].family===id),
}))

// Highlight the part of the formula that explains the role. In the
// second message hash, the message is already inside the inner digest.
export function isRoleInput(name:FunctionName,label:string) {
  switch(functions[name].family) {
    case 'prf': return label===(name==='PRF'?'sk_seed':'sk_prf')
    case 'digest': return label==='R'||label==='M'||label==='inner'
    case 'tweak': return label==='ADRS'||label==='ADRS[:10]'
  }
}

// FORS gives leaf F and parent H the same address type. The number of
// child inputs distinguishes the two operations.
export function addressedFunction(kind:AddressKind, children:number):FunctionName {
  const names:Record<AddressKind,FunctionName> = {
    WotsTwPrf:'PRF', WotsCPrf:'PRF', ForsPrf:'PRF', WotsCHash:'F', WotsTwHash:'F',
    WotsCPk:'T_sf', WotsTwPk:'T_sl', FxmssTree:'H', XmssTree:'H', ForsRoots:'T_k',
    ForsTree:children===2?'H':'F', WotsCGrind:'H_grind',
  }
  return names[kind]
}

export function familyLink(name:FunctionName) {
  return '#adrs/functions/'+name
}

export function familyExample(hash:string):FunctionName | undefined {
  if(hash==='#adrs/functions')return 'PRF'
  const name=/^#adrs\/functions\/(\w+)$/.exec(hash)?.[1]
  return name && Object.hasOwn(functions,name) ? name as FunctionName : undefined
}
