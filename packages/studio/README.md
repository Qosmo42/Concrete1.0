# @voxsplit/score-studio

Source available under the bundled Studio LICENSE. Personal use and development are free. Production products exceeding 1,000 MAU for two consecutive months enter a 30-day grace period for annual licensing. No automatic telemetry.

Full-screen editor. Provide React 19 and React DOM 19 as peers. Alpha release. Import the stylesheet once. The editor uses the same browser DOM model as @voxsplit/score-core and layout helpers from @voxsplit/score-react/layout.

```tsx
import Studio from '@voxsplit/score-studio'
import { newScoreXml } from '@voxsplit/score-core'
import '@voxsplit/score-studio/style.css'

export function App() {
  return <Studio initialXml={newScoreXml('grand')} initialNotation="staff"
    onSave={xml => localStorage.setItem('draft',xml)}
    onClose={() => history.back()} />
}
```

Mount with a fresh React key to switch files. onChange receives updated XML. onSave may return a Promise. Throw or reject on failure to keep the document open. Files and local sharing remain scoped to the host browser. Use trusted inputs. Some specialized symbols use text abbreviations. Public APIs and package names are provisional.

Pass onImport to open a validated import under a new document ID. If supplied, the previous document is saved through onSave before this callback runs. Without onImport the editor replaces the mounted document in place. onNew delegates blank document creation to the host after saving. The optional readOnly setting starts the preview. Use a new key for changes to the document or access mode.

Configure PLAYBACK_INSTRUMENTS before first use. Empty sample URL maps select synthesized sounds. Populate RHYTHM_TEMPLATES and GUITAR_RHYTHM_TEMPLATES with host-provided entries before mounting. Both lists start empty. Include the accompanying notices for the bundled font and chord data. See the workspace notices for dependencies.

### Browser adapter and SVG

Import the stylesheet once. The renderer uses the Studio preview implementation and requires DOM, React 19 and React DOM 19. Use trusted documents. Render the returned SVG as an image, never insert raw XML into HTML.

```ts
import { mountStudio, renderScoreSvg } from '@voxsplit/score-studio/render'
import '@voxsplit/score-studio/style.css'

export async function mount(container: HTMLElement, xml: string) {
  const preview = await renderScoreSvg(xml)
  const instance = mountStudio(container, {
    initialXml: xml,
    onClose: () => instance.destroy()
  })
  return { preview, snapshot: instance.snapshot, dispose: instance.destroy }
}
```

Call outside React render and lifecycle methods with an empty connected element. Unmount before removing it. snapshot() resolves to { xml, width, height }. The adapter still uses viewport-sized styles, and browser storage and audio are shared. Isolate the complete page in a frame if the host needs separate CSS and keyboard contexts.
