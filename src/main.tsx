import { home, pageForHash, routeUrl, shareUrl } from './sitePages.ts'
import { showPage } from './siteHead.ts'
import { familyExample } from './hashFamilies.ts'
import { blocks } from './Blocks.tsx'
import { BlockFocus } from './BlockFocus.tsx'
import { CalculationProvider } from './Calculation.tsx'
import { BipNamesProvider } from './BipNames.tsx'
import type { ReactNode } from 'react'
import { WalkthroughProvider } from './WalkthroughControls.tsx'
import { createRoot } from 'react-dom/client'
import { Header, Lesson } from './Lesson.tsx'
import { messageLabTarget } from './flowDetail.ts'
import { verificationHref, verificationLocation } from './VerificationNavigation.ts'
import { verificationExamples } from './verification.ts'
import { decoderLocation } from './decoder.ts'
import { stateLocation } from './signingState.ts'
import { signingHref, signingLocation, signingSamples } from './signing.ts'
import { hyperExample, loadHypertree } from './hyperPath.ts'
import { Introduction } from './Introduction.tsx'
import { createExample, createLetterExample, initialLetters } from './merkle.ts'
import { initialState } from './navigation.ts'
import { ExampleContext } from './ExampleContext.ts'
import { exampleSelection, exampleUrl, type ExampleSelection } from './exampleRoute.ts'
import { createStatefulExample } from './wots.ts'
import { createFxmssExamples, type FxTree } from './fxmss.ts'
import './styles.css'

const root = createRoot(document.getElementById('root')!)

// The stateless digest binds sf_root. Cache complete traces per shape so a
// different key never inherits the other key's FORS or hypertree proof.
function lessonsFor(tree:FxTree) {
  let forest:ReturnType<typeof hyperExample>|undefined
  let hyper:ReturnType<typeof loadHypertree>|undefined
  let signatures:ReturnType<typeof signingSamples>|undefined
  const sample=()=>forest??=hyperExample(tree)
  const data=()=>hyper??=loadHypertree(tree,sample())
  return {tree,sample,data,checks:verificationExamples(tree),
    signing:()=>signatures??=signingSamples(tree,data())}
}

Promise.all([createExample(), createStatefulExample()]).then(
  async ([simple, { example, chains }]) => {
    const examples=await createFxmssExamples(example,chains)
    const lessons={balanced:lessonsFor(examples.balanced),unbalanced:lessonsFor(examples.unbalanced)}
    let displayedHref=location.href
    let activeUrl=routeUrl(new URL(displayedHref))
    let active=exampleSelection(activeUrl)
    let guide:Promise<import('./learn/course.ts').Examples>|undefined
    function openPractice(url:string,visit:import('./learn/practice.ts').Visit){
      // A normal link, bookmark or new tab never inherits practice UI.
      history.pushState({learnPractice:visit,exampleLeaf:0},'',url)
      navigate()
    }
    let revision=0
    let lessonKey=activeUrl.hash
    async function showLesson(selection:ExampleSelection,fragment?:string) {
      const id=++revision
      const source=routeUrl(new URL(location.href))
      if (fragment) source.hash=fragment
      const url=exampleUrl(source,selection)
      const displayed=shareUrl(url)
      history.replaceState({...history.state,exampleLeaf:selection.slot},'',displayed)
      displayedHref=displayed.href
      activeUrl=url
      active=selection
      const {shape,slot}=selection
      const {hash}=url
      const lesson=lessons[shape]
      const current=()=>id===revision&&displayed.href===location.href
      function update(next:ExampleSelection,fragment?:string) {
        if (!current() || next.shape===shape && next.slot===slot && (!fragment||fragment===hash)) return
        showLesson(next,fragment).catch(renderError)
      }
      const practice=history.state?.learnPractice
      const Practice=practice?(await import('./learn/Practice.tsx')).Practice:null
      function render(content:ReactNode) {
        if (!current()) return
        showPage(pageForHash(hash))
        const page=<CalculationProvider lesson={lessonKey}>{content}</CalculationProvider>
        const section=hash.split('/')[0].toLowerCase()
        const block=blocks.some(({href})=>href===section)
        root.render(<BipNamesProvider><WalkthroughProvider section={section}>
          <ExampleContext.Provider value={{shape,slot,
            setShape:shape=>update({shape,slot}),setSlot:(slot,hash)=>update({shape,slot},hash)}}>
            {Practice&&<Practice visit={practice}/>}
            {block?<BlockFocus key={lessonKey}>{page}</BlockFocus>:page}
          </ExampleContext.Provider>
        </WalkthroughProvider></BipNamesProvider>)
      }
      if(/^#learn(?:\/|$)/.test(hash)){
        const [{Learn},{learnLocation,lessonExamples}]=await Promise.all([import('./learn/Learn.tsx'),import('./learn/course.ts')])
        const data=await (guide??=lessonExamples(lessons.balanced.tree,lessons.balanced.checks))
        if(!current())return
        const route=learnLocation(hash)
        document.title=route.chapter.name+' · Learn · SHRINCS Explained'
        render(<Learn {...route} data={data} openPractice={openPractice}/>)
        return
      }
      const exampleFunction = familyExample(hash)
      const message = messageLabTarget(hash)
      const adrs = /^#adrs(?:\/(?:digest|([a-f\d]{20}|[a-f\d]{44})))?$/i.exec(hash)
      if (adrs || exampleFunction || message) {
        const [{AddressLesson},samples] = await Promise.all([import('./AddressLesson.tsx'),lesson.signing()])
        if (!current()) return
        document.title = 'ADRS & hashes · SHRINCS Explained'
        render(<AddressLesson key={lessonKey} samples={samples} address={adrs?.[1]}
          messageTarget={message}
          exampleFunction={exampleFunction} split={hash.toLowerCase()==='#adrs/digest'}/>)
        return
      }
      const params = /^#parameters(?:\/([^/]+))?$/.exec(hash)
      if (params) {
        const [{ParameterLesson}, sample, {keys}] = await Promise.all([import('./ParameterLesson.tsx'), lesson.sample(), lesson.data()])
        if (!current()) return
        let symbol=params[1] ?? ''
        try { symbol=decodeURIComponent(symbol) } catch { symbol='' }
        render(<ParameterLesson symbol={symbol}
          chains={lesson.tree.proofs[slot].chains} sample={sample} tw={keys.at(-1)!}/>)
        return
      }
      if (hash === '#wots-tw') {
        const [{ChainLesson},data] = await Promise.all([import('./ChainLesson.tsx'),lesson.data()])
        const key = data.keys.at(-1)!
        if (!current()) return
        document.title = 'WOTS-TW · SHRINCS Explained'
        render(<ChainLesson key={lessonKey} chains={key}
          header={pause => <Header pause={pause} page="wots-tw" />} />)
        return
      }
      const fxRoute = /^#fxmss(?:\/([0-7]|spend|keygen))?(?:\/unbalanced)?$/.exec(hash)
      const forsRoute = /^#fors(?:\/([0-9]))?$/.exec(hash)
      const hyperRoute = /^#hypertree(?:\/(fors|[0-4]))?$/.exec(hash)
      const paths = hash === '#paths' || hash === '#paths/spent' || hash === '#paths/spent/unbalanced'
      const generation = /^#key-generation(?:\/(stateless(?:\/tree)?|fxmss))?$/.exec(hash)
      const tracePath = hash === '#signing/stateless/path'
      const decoder=decoderLocation(hash,shape)
      if (decoder) {
        const [{DecoderLesson},samples]=await Promise.all([import('./DecoderLesson.tsx'),lesson.checks(slot,decoder.edit)])
        if (!current()) return
        document.title='Signature decoder · SHRINCS Explained'
        render(<DecoderLesson key={lessonKey} route={decoder} samples={samples}/>)
        return
      }
      const start=stateLocation(hash)
      if (start!==undefined) {
        const [{StateLesson},samples]=await Promise.all([import('./StateLesson.tsx'),lesson.signing()])
        if (!current()) return
        document.title='State management · SHRINCS Explained'
        render(<StateLesson key={lessonKey} start={start} tree={lesson.tree} examples={samples}/>)
        return
      }
      const signing = signingLocation(hash,shape)
      const scheme = verificationLocation(hash,shape)
      if (fxRoute || forsRoute || hyperRoute || paths || scheme || generation || signing || tracePath) {
        if (forsRoute) {
          const [sample,{ForsLesson}] = await Promise.all([lesson.sample(),import('./ForsLesson.tsx')])
          if (!current()) return
          document.title = 'FORS · SHRINCS Explained'
          render(<ForsLesson key={lessonKey} sample={sample}
            initialTree={forsRoute[1] === undefined ? undefined : Number(forsRoute[1])}/>)
          return
        }
        if (hyperRoute) {
          const [data,{HyperLesson}] = await Promise.all([lesson.data(),import('./HyperLesson.tsx')])
          if (!current()) return
          document.title = 'Hypertree · SHRINCS Explained'
          render(<HyperLesson key={lessonKey} tree={lesson.tree} data={data}
            initialForest={hyperRoute[1]==='fors'}
            initialLayer={hyperRoute[1] && hyperRoute[1]!=='fors' ? Number(hyperRoute[1]) : undefined}/>)
          return
        }
        if (generation) {
          const view = generation[1]?.startsWith('stateless') ? 'stateless' : generation[1] ? 'fxmss' : undefined
          // Open the top tree on the leaf used by this example's stateless signature.
          const [{KeyLesson},sample]=await Promise.all([
            import('./KeyLesson.tsx'), view==='stateless' ? lesson.sample() : undefined
          ])
          const topLeaf=sample?.proof.layers.at(-1)!.key
          if (!current()) return
          document.title = (view==='fxmss'?'FXMSS root':view?'Top XMSS tree':'Key generation') + ' · SHRINCS Explained'
          render(<KeyLesson examples={examples} view={view} topLeaf={topLeaf}/>)
          return
        }
        if (signing) {
          const [samples,{SigningLesson}] = await Promise.all([lesson.signing(),import('./SigningLesson.tsx')])
          if (!current()) return
          document.title = 'Signing · SHRINCS Explained'
          render(<SigningLesson tree={lesson.tree} examples={samples} {...signing}/>)
          return
        }
        if (tracePath) {
          const {Hypertree}=await import('./Hypertree.tsx')
          if (!current()) return
          document.title = 'Stateless hypertree · SHRINCS Explained'
          render(<><Header page="signing" path="stateless" />
            <Hypertree key={lessonKey} tree={lesson.tree} signature/></>)
          return
        }
        if (scheme) {
          const [{Scheme},samples] = await Promise.all([import('./Scheme.tsx'),lesson.checks(slot,scheme.edit)])
          if (!current()) return
          document.title = 'Verification · SHRINCS Explained'
          render(<Scheme tree={lesson.tree} samples={samples} route={{...scheme,slot}}/>)
          return
        }
        if (!fxRoute) {
          const {SigningPaths}=await import('./Overview.tsx')
          if (!current()) return
          document.title = 'Two signing paths · SHRINCS Explained'
          render(<><Header page="paths" /><SigningPaths key={lessonKey} exhausted={hash !== '#paths'} tree={examples[shape]} /></>)
          return
        }
        const {FxmssLesson}=await import('./FxmssLesson.tsx')
        if (!current()) return
        document.title = 'FXMSS · SHRINCS Explained'
        const startBuilding = fxRoute[1] === 'keygen'
        render(<FxmssLesson key={lessonKey} examples={examples} startBuilding={startBuilding} startLeaf={slot} />)
        return
      }
      const route = /^#(wots-c|merkle|merkle-simple)(?:\/([0-7])(?:\/([A-Ha-h]{8}))?)?$/.exec(hash)
      const letters = route?.[3]
      if (!route || (letters && (route[1] !== 'merkle-simple' || letters.toUpperCase() !== initialLetters))) {
        const sample = await lesson.sample()
        if (!current()) return
        document.title = home.title
        render(<Introduction tree={lesson.tree} sample={sample}/>)
        return
      }
      if (route[1] === 'wots-c') {
        const {ChainLesson}=await import('./ChainLesson.tsx')
        if (!current()) return
        document.title = 'WOTS+C hash chains · SHRINCS Explained'
        render(<ChainLesson key={lessonKey} chains={lesson.tree.proofs[slot].chains}
          header={pause => <Header pause={pause} page="wots" leaf={slot} />} />)
        return
      }
      const leaf = Number(route[2] ?? initialState.leaf)
      const tree = letters ? await createLetterExample(letters) : route[1] === 'merkle-simple' ? simple : example
      if (!current()) return
      document.title = 'Merkle trees · SHRINCS Explained'
      render(<Lesson key={lessonKey} startLeaf={leaf} example={tree} keys={tree === example ? chains : undefined} />)
    }
    // Back and Forward can also change ?leaf or ?tree. In that case a
    // browser may fire only popstate. Handle either event once per URL.
    function navigate() {
      if (location.href===displayedHref) return
      const destination=routeUrl(new URL(location.href))
      lessonKey=destination.hash
      const next=exampleSelection(destination,history.state?.exampleLeaf??active.slot)
      const previous=activeUrl.hash
      if (!history.state && previous.split('/')[0]==='#fxmss' && stateLocation(destination.hash)!==undefined) {
        history.replaceState({fromFx:true},'')
      }
      const before=verificationLocation(previous,active.shape)
      const after=verificationLocation(destination.hash,next.shape)
      // Only a detour into the same proof's chains changes the Back button.
      // Use the normal link builders so explicit leaf 0 and edited proofs work too.
      if (!history.state && destination.hash.endsWith('/wots-c')) {
        const signing=signingLocation(previous,active.shape)
        const chains=before?.view==='fxmss' ? verificationHref({...before,view:'wots-c',value:undefined})
          : signing?.view==='fxmss' ? signingHref(signing.counter,'wots-c') : undefined
        if (chains===destination.hash) history.replaceState({fromFxProof:true},'')
      }
      showLesson(next).catch(renderError)
      // Keep the calculation in view when comparing examples or changing
      // just one bit. Larger, optional proof diagrams still open at the top.
      if(before&&after&&!before.view&&!after.view)return
      window.scrollTo(0, 0)
    }
    window.addEventListener('popstate',navigate)
    window.addEventListener('hashchange',navigate)
    return showLesson(active)
  },
).catch(renderError)

function renderError() {
  root.render(<main role="alert">
    <h1>Unable to compute the example</h1>
    <p>Open this example on localhost in a browser with Web Crypto enabled.</p>
  </main>)
}
