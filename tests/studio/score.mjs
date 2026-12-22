import { compare } from './baseline.mjs'
import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { withEditor } from './browser.mjs'
await withEditor(async ({ folder, evaluate, send, click }) => {
  const ratios = '3代2 5代4 6代4 7代4 9代8 10代8 11代8 2代3 4代3 5代6 7代6'.split(' ')
  const results = {}
  try {
    const geometry = await evaluate('qa.markGeometry()')
    console.log(geometry)
    for (const [name, ok] of Object.entries(geometry)) assert.ok(ok, name)
    const kinds = await evaluate('qa.kinds')
    for (let [i, kind] of kinds.entries()) {
      const scenarios = {
        meter: ['3/4单', '3/4全', '6/8单', '6/8全'],
        ending: [true, false],
        tuple: ratios,
        mark: i === 2 ? [] : ['改颜色', '改大小', '上移', '下移', '删除'],
        reserve: ratios,
      }
      for (const [mode, values] of Object.entries(scenarios))
        for (const v of values) {
          let key = [kind, mode, v].join(':')
          const r = await evaluate(
            'qa.' +
              (mode === 'reserve' ? 'reserve' : 'run') +
              '(...' +
              JSON.stringify(mode === 'reserve' ? [i, v] : [i, mode, v]) +
              ')',
          )
          results[key] = r
          if (mode === 'ending') {
            assert.deepEqual(r, [{ label: '1.', length: 2, closed: v, stop: false }], key)
            continue
          }
          assert.ok(r.undo, key)
          if (mode === 'tuple' || mode === 'reserve') {
            const [actual, normal] = v.split('代').map(Number)
            assert.ok(Math.abs(r.beats - normal / 4) < 1e-6, key)
            assert.ok(
              mode === 'reserve' ? r.blank && r.filled && r.redo : r.n === actual && r.ratio && r.span === actual,
              key,
            )
          } else if (mode === 'meter') {
            for (const list of r.after)
              assert.deepEqual(
                list,
                list.map((_, j) => (j === 1 || (j > 1 && v.endsWith('全')) ? v.slice(0, 3) : '4/4')),
                key,
              )
          } else if (v === '改颜色') assert.equal(r.styles.accent.color, '#c02142', key)
          else if (v === '改大小') assert.equal(r.styles.accent.size, 1.3, key)
          else assert.deepEqual(r.order, v === '删除' ? ['trill'] : ['trill', 'accent'], key)
        }
      await evaluate(`qa.setup(${i},'tuple');qa.tool('多连音');qa.press('.popup-tuplet-grid button','11代8');true`)
      await sleep(200)
      const points = await evaluate(
        `qa.all('.score-note,.chord-melody-note').map(e=>{const r=(e.querySelector('.note-number,.tab-fret,.staff-head,.chord-melody-bg')||e).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})`,
      )
      assert.equal(points.length, 11, kind)
      for (const [j, point] of points.entries()) {
        await click(...point)
        assert.equal(
          await evaluate(
            `qa.all('.score-note,.chord-melody-note').findIndex(e=>e.classList.contains('selected')||e.querySelector('.chord-melody-bg')?.style.opacity==='1')`,
          ),
          j,
          kind,
        )
      }
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(folder, kind + '.png'), Buffer.from(data, 'base64'))
      console.log(kind, '✓')
    }
    compare('score', results)
    console.log(Object.keys(results).length, '组操作')
  } finally {
    writeFileSync(join(folder, 'results.json'), JSON.stringify(results, null, 2))
  }
})
