# @voxsplit/score-react

React 19 component for a basic numbered-notation workflow. Install the local Core and React tarballs together. Import styles explicitly and give the parent a height.

```tsx
import { ScoreEditor } from '@voxsplit/score-react'
import '@voxsplit/score-react/style.css'

export function App() {
  return <div style={{height:'100dvh'}}><ScoreEditor /></div>
}
```

The component creates an empty score by default. initialXml is read once on mount. Provide a new React key when switching documents. Optional onChange receives serialized XML. Optional onSave handles persistence and may return a promise. Without it, the export button downloads MusicXML. This alpha supports a single numbered part in C, with chord symbols, meter changes, tuplets and basic articulations. Use trusted files and retain originals.

The optional @voxsplit/score-react/layout entry exposes the migrated lyric sizing, SVG LyricText, staff row clearance and mark collision utilities. These helpers do not include the complete legacy renderer.
