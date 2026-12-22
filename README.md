# VoxSplit Score — Sheet music editor SDK for TypeScript and React

[简体中文](README.zh-CN.md) · [Developer guide](https://www.voxsplit.com/developers/score) · [API reference](https://www.voxsplit.com/developers/score#api) · [Editor guide](docs/editor.md) · [Download v0.1.0-alpha.2](https://github.com/choui666/voxsplit-score/releases/tag/v0.1.0-alpha.2)

**VoxSplit Score** lets you build a browser-based sheet music editor, add an interactive score to a React app, or render MusicXML as SVG. Bring your own interface with the TypeScript editing engine, or embed a ready-made editor with 15 score templates.

声分宝·乐谱支持简谱、五线谱、钢琴谱、吉他六线谱、和弦谱和鼓谱编辑。[查看中文功能介绍](README.zh-CN.md) · [查询乐谱记号](https://www.voxsplit.com/zh-CN/developers/score#symbols)

## Which package should I use?

| Your project | Package | What you get |
| --- | --- | --- |
| A custom notation editor or MusicXML tool | [Core](packages/core/README.md) | Parse, edit, validate and serialize scores. Command history with undo and redo. No runtime dependencies or UI. |
| A compact numbered notation input for music lessons | [React Lite](packages/react/README.md) | Single-part C-key Jianpu, chords, tuplets, meter changes, lyrics and XML import/export. Requires Core and React 19. |
| A full score editor or read-only sheet music viewer | [Studio](packages/studio/README.md) | All 15 templates, instrument-specific input, engraving controls, playback, print and export. Requires Core, React Lite, React 19 and React DOM 19. |

Core and React Lite are open source under [Apache-2.0](LICENSE). Studio and its SVG renderer are source-available under [separate preview terms](packages/studio/LICENSE).

## Music notation and instruments

| Notation | Studio templates | Input and editing |
| --- | --- | --- |
| Numbered notation and chords | Jianpu (简谱), functional notation, chord sheets | Enter scale degrees, align lyrics or place chord symbols on beats. |
| Staff notation | Single staff, piano grand staff | Enter notes on a virtual piano, switch voices and adjust clefs. |
| Guitar tablature (TAB) and strings | Fingerstyle guitar, guitar with vocals, electric guitar, ukulele, bass | Choose strings and frets, set a capo and add playing techniques. |
| Drums and percussion | Drum kit, Chinese gongs and drums, Chinese percussion ensemble, djembe, handpan | Use drum pads and instrument-specific marks. |

Studio adapts the toolbar to the active notation and instrument. [Browse symbols by score type](https://www.voxsplit.com/developers/score#symbols) to see which marks are available. Some techniques use text abbreviations in this alpha.

## What can I build with Studio?

- **A songwriting editor.** Align multiple verses with notes, split or merge syllables and edit chord diagrams. Switch structured chords between note names and scale degrees. [Lyrics API](https://www.voxsplit.com/developers/score#api-lyrics) · [Chord API](https://www.voxsplit.com/developers/score#api-chords)
- **A practice tool.** Adjust tempo, use the metronome and play back a score with synthesized sounds. Connect a MIDI keyboard where the browser supports Web MIDI and the user grants access.
- **A score layout and printing tool.** Adjust fonts, spacing, measures per line and manual breaks. Preview pages before printing or exporting to PDF. [Layout API](https://www.voxsplit.com/developers/score#api-layout)
- **A sheet music library.** Open a score in read-only mode or generate a scalable SVG thumbnail with `renderScoreSvg`. Connect `onSave` and `onImport` to your own storage. [Embedding examples](https://www.voxsplit.com/developers/score#render)

### File formats

| Task | Studio support |
| --- | --- |
| Open a score | MusicXML (`.musicxml`, `.xml`), compressed MusicXML (`.mxl`), MIDI (`.mid`, `.midi`), Guitar Pro (`.gp`, `.gpx`, `.gp3`, `.gp4`, `.gp5`) |
| Export editable data | MusicXML, MIDI |
| Publish or preview | PDF, PNG, print, WAV audio and SVG via `@voxsplit/score-studio/render` |

Use trusted files up to 8 MB. Keep the original file because conversion can lose layout or performance details. Other editors may discard custom MusicXML fields. The demo stores drafts in the current browser. [Security notes](SECURITY.md)

## Quick start

Download the `.tgz` archives from the [GitHub pre-release](https://github.com/choui666/voxsplit-score/releases/tag/v0.1.0-alpha.2) into your React 19 project. Install all three for Studio, the first two for Lite, or just the first for Core.

```sh
npm install ./voxsplit-score-core-0.1.0-alpha.2.tgz ./voxsplit-score-react-0.1.0-alpha.2.tgz ./voxsplit-score-studio-0.1.0-alpha.2.tgz
```

### Embed a React sheet music editor

Open a blank piano score and save drafts in the browser. Replace the storage callback for a hosted app.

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

### Edit MusicXML in TypeScript without React

Core needs a browser XML DOM. Use a separate `History` for each document. Pass commands to `execute` to apply them.

```ts
import { ScoreDocument, History, newScoreXml } from '@voxsplit/score-core'

const score = ScoreDocument.fromXML(newScoreXml('jianpu', 8))
const history = new History()
history.execute(score.setScoreInfo({ title: 'Practice' }))
history.undo()
history.redo()
const xml = score.toXML()
const reopened = ScoreDocument.fromXML(xml)
console.log(reopened.score.title)
```

Explore [188 API entries across 20 categories](https://www.voxsplit.com/developers/score#api), including [transposition](https://www.voxsplit.com/developers/score#api-pitch), [rhythm](https://www.voxsplit.com/developers/score#api-rhythm) and [parts](https://www.voxsplit.com/developers/score#api-parts).

## Run the playground from source

Use Node.js 24 and npm 11 in the repository root.

```sh
npm ci
npm run dev
```

Open [Studio](http://127.0.0.1:5188/) or [React Lite](http://127.0.0.1:5188/?lite) locally. Run `npm run build` after editing package sources and `npm run demo` to bundle the playground.

Use Chrome on macOS or run `npx playwright install chromium` on Linux. Run `npm test` to build and check packages, `npm run test:consumer` to compile the examples, and `npm run test:studio` for the editor suite. For cross-engine tests, install Firefox and WebKit via Playwright and run `npm run test:engines`.

[User guide](docs/usage.md) · [Browser coverage and upgrades](docs/upgrade.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Release checklist](docs/release.md)

## Licensing

Studio is free for personal use and development. Under the preview terms, a production product exceeding 1,000 monthly active users for two consecutive calendar months enters a 30-day grace period to obtain an annual license. The SDK does not upload usage automatically. See the [Studio license](packages/studio/LICENSE), [usage guide](docs/licensing.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

Maintained by 杨树云科技（深圳）有限责任公司.
