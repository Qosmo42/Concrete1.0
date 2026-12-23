import type { Chapter } from './course.ts'

type Check={ask:string,options:[string,string],answer:0|1,why:string}

export const questions:Record<Exclude<Chapter['id'],'complete'>,Check>={
  signatures:{
    ask:'Can Bob sign for Alice with her public key?',
    options:['Yes','No'],answer:1,
    why:'Bob can check Alice’s signature with her public key. To sign for her, he’d need her secret key.'
  },
  hashes:{
    ask:'If you flip the same bit twice, which hash do you get?',
    options:['The original','A new one'],answer:0,
    why:'Restoring the exact text restores the hash. SHA-256 always gives the same result for the same input.'
  },
  chains:{
    ask:'How many hashes take Bob from position 6 to the tip at 15?',
    options:['6 hashes','9 hashes'],answer:1,
    why:'Each hash moves Bob one position forward. From 6 to 15, that takes 15 − 6 = 9 hashes.'
  },
  addresses:{
    ask:'What changes when Alice starts the next chain?',
    options:['The address','The secret seed'],answer:0,
    why:'Alice keeps the seed and changes the chain number in the address. Each chain gets its own starting value.'
  },
  'one-time':{
    ask:'Alice stops at position 6. What does she send for that chain?',
    options:['The number 6','The value at 6'],answer:1,
    why:'Bob works out the position from the message hash and trial number. He needs the value there to finish the chain.'
  },
  trees:{
    ask:'After one round of pairing eight leaves, how many parents are there?',
    options:['Four','Eight'],answer:0,
    why:'Each pair makes one parent. Eight leaves make four parents, then two, then one root.'
  },
  fxmss:{
    ask:'Which hashes does Alice send to help Bob climb the tree?',
    options:['The parents','The siblings'],answer:1,
    why:'Alice sends the missing half of each pair, called a sibling. Bob hashes the pair to get its parent.'
  },
  state:{
    ask:'If Alice loses count, could she reuse a key by mistake?',
    options:['Yes','No'],answer:0,
    why:'She might have used key 0 already. Restoring the secret key alone won’t tell her which keys she spent.'
  },
  fors:{
    ask:'How does Bob find the same FORS leaves as Alice?',
    options:['Read her seed','Use the digest'],answer:1,
    why:'Each tree reads its own 13 bits of the digest. The same bits point Bob to the same leaf.'
  },
  'wots-tw':{
    ask:'What do the three extra chains in WOTS-TW record?',
    options:['Steps left','A trial number'],answer:0,
    why:'The checksum counts the steps left across the first 32 chains. Three extra digits encode that total.'
  },
  stateless:{
    ask:'What picks the route through the stateless trees?',
    options:['A saved counter','The message hash'],answer:1,
    why:'Bits of the hash choose the leaves and the path up the five layers. Alice can sign without a saved count.'
  },
  shrincs:{
    ask:'If Alice switches paths, does Bob need a new public key?',
    options:['Yes','No'],answer:1,
    why:'The same public key holds both roots. The first signature byte tells Bob which root to check.'
  },
  'key-generation':{
    ask:'What does Bob use to repeat the hashes on both paths?',
    options:['The public seed','The saved counter'],answer:0,
    why:'Alice shares the public seed as part of her public key. She keeps the counter separately to track unused keys.'
  },
  signing:{
    ask:'Which number travels with the WOTS+C chain values?',
    options:['Trial number','Next key number'],answer:0,
    why:'Bob uses the trial number to recover the 32 positions. Alice saves the next unused key number locally.'
  },
  verification:{
    ask:'Bob has rebuilt the FORS key. Can he accept the signature yet?',
    options:['Yes','No'],answer:1,
    why:'He still has to follow all five layers and match the stateless root in Alice’s public key.'
  }
}
