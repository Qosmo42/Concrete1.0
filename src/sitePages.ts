export const publicOrigin='https://shrincs.bitcoindevs.xyz'

// Section URLs are stable. A fragment can still point into a diagram.
function page(slug:string, name:string, title:string, description:string) {
  return {
    hash:slug ? '#'+slug : '#overview', path:slug ? '/'+slug+'/' : '/',
    name, title:slug ? title+' · SHRINCS Explained' : title, description
  }
}

export const home=page('', 'SHRINCS Explained', 'SHRINCS Explained · Post-quantum signatures for Bitcoin',
  'Explore SHRINCS, a proposed hash-based signature scheme for Bitcoin. See one public key support two signing paths through interactive diagrams and short lessons.')

export const pages=[
  home,
  page('learn','Learn from scratch','How Bitcoin hash-based signatures work',
    'Learn how digital signatures work in ten short, interactive lessons. Change one bit of a payment message and see how verification catches it.'),
  page('key-generation','Key generation','SHRINCS key generation',
    'Build the stateful and stateless roots from the same seeds. See how both roots and a public seed fit into one 48-byte SHRINCS public key.'),
  page('signing','Signing','Stateful and stateless signing',
    'Follow a Bitcoin payment example from the message to the signature. Compare the stateful FXMSS path with the stateless FORS and hypertree path.'),
  page('verification','Verification','Verify a SHRINCS signature',
    'Rebuild a root from the signature and compare it with the public key. Change the amount by one bit to see how the verifier detects the edit.'),
  page('adrs','ADRS and hashes','Hash functions and byte addresses',
    'Trace SHA-256 inputs through SHRINCS. Select a chain or tree node to inspect the address bytes, message digest and hash calculation.'),
  page('wots-c','WOTS+C','WOTS+C one-time signatures',
    'Explore 32 hash chains with 16 positions each. See how a trial counter picks the values to sign and how the verifier recovers the public key.'),
  page('fxmss','FXMSS','FXMSS and one-time keys',
    'Explore balanced and unbalanced Merkle trees. Pick a one-time key, trace its proof to the root and see how the path affects signature size.'),
  page('fors','FORS','FORS signatures and forest proofs',
    'See how the message digest selects one leaf in each of ten FORS trees. Follow the proofs and combine the ten roots into the FORS public key.'),
  page('wots-tw','WOTS-TW','WOTS-TW chains and checksum',
    'See how 32 message digits and three checksum digits set the positions on 35 WOTS-TW hash chains. Follow the chain tips to a hypertree leaf.'),
  page('hypertree','Hypertree','The five-layer SHRINCS hypertree',
    'Trace a stateless signature from the FORS public key through five XMSS layers. Explore the 512 leaves of each tree and follow the path to the top root.'),
  page('parameters','Parameters','SHRINCS parameters and signature sizes',
    'Connect the parameters in the SHRINCS proposal to their diagrams. See where each number comes from and how it affects key and signature sizes.'),
  page('merkle','Merkle trees','Merkle trees and proofs',
    'Explore an eight-leaf Merkle tree. Choose a leaf and see how the sibling hashes let a verifier rebuild the root.'),
  page('paths','Two signing paths','Two signing paths under one public key',
    'See why keeping track of one-time keys enables smaller signatures and how the stateless path works when the signer loses the counter.')
]

export type SitePage=typeof home

export function pageAtPath(path:string) {
  return pages.find(p=>p.path===path || p.path===path+'/')
}

export function pageForHash(hash:string) {
  const section=hash.split('/')[0].toLowerCase()
  if(section==='#merkle-simple')return pageAtPath('/merkle/')!
  return pages.find(p=>p.hash===section)??home
}

// Old fragment-only bookmarks and cross-section links take priority over
// the path. Keep the original fragment format inside the diagram router.
export function routeUrl(input:URL) {
  const url=new URL(input)
  if(!url.hash)url.hash=pageAtPath(url.pathname)?.hash??home.hash
  return url
}

export function shareUrl(input:URL) {
  const url=routeUrl(input)
  const page=pageForHash(url.hash)
  url.pathname=page.path
  if(url.hash===page.hash)url.hash=''
  return url
}
