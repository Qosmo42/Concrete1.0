import { buildTopTree } from './xmss.ts'

// Only run when the stateless root lesson opens.
buildTopTree(count => self.postMessage({count})).then(
  levels => self.postMessage({levels}),
  () => self.postMessage({failed:true}),
)
