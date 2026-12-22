# @voxsplit/score-core

Browser-only TypeScript editing model. ESM, no runtime dependencies. Use a local tarball during the alpha.

```ts
import { ScoreDocument, History, newScoreXml } from '@voxsplit/score-core'

const score = ScoreDocument.fromXML(newScoreXml('jianpu', 8))
const history = new History()
history.execute(score.setScoreInfo({ title: '练习页' }))
history.undo()
history.redo()
const xml = score.toXML()
const reopened = ScoreDocument.fromXML(xml)
console.log(reopened.score.title)
```

Use a separate History per open document. Pass commands through History.execute to support undo. Read scoreKinds to enumerate template identifiers. fromXML expects a score-partwise document and a browser DOM. The serializer preserves editor extensions, so validate interoperability with your target application. Never inject score XML into HTML.
