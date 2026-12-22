import assert from 'node:assert/strict'
import { test } from 'node:test'
import { split, UNITS, type SplitInput } from '../src/split.ts'

const run = (input: Partial<SplitInput>) =>
  split({
    total: 32000,
    counts: [2, 4, 3],
    slope: 0.3,
    unit: 'auto',
    rounding: 'over',
    ...input,
  })

test('完全平等なら全員同額', () => {
  const { amounts, diff } = run({ slope: 0 })
  assert.deepEqual(amounts, [3600, 3600, 3600])
  assert.equal(diff, 400)
})

test('傾斜が最大なら先頭のグループだけが払う', () => {
  assert.deepEqual(run({ slope: 1 }).amounts, [16000, 0, 0])
  assert.deepEqual(run({ slope: 1, counts: [2, 6] }).amounts, [16000, 0])
  assert.deepEqual(
    run({ slope: 1, counts: [2, 1, 1, 1, 9] }).amounts,
    [16000, 0, 0, 0, 0],
  )
})

test('0人のグループは無視され、次のグループが先頭になる', () => {
  assert.deepEqual(run({ slope: 1, counts: [0, 4, 3] }).amounts, [0, 8000, 0])
})

test('一般的な飲み会では1000円単位になる', () => {
  for (const total of [24500, 32000, 48600]) {
    assert.equal(run({ total }).unit, 1000)
  }
})

test('自動のときは、実際の支払額がそろっている最も粗い単位を示す', () => {
  // 平均は2000円未満で500円単位で丸めるが、結果はすべて1000円の倍数
  const coarse = run({ total: 24562, counts: [2, 8, 3], slope: 0.35 })
  assert.deepEqual(coarse.amounts, [3000, 2000, 1000])
  assert.equal(coarse.unit, 1000)
  const fine = run({ total: 24562, counts: [2, 8, 3], slope: 0.1 })
  assert.deepEqual(fine.amounts, [2500, 2000, 1500])
  assert.equal(fine.unit, 500)
  // 自分で選んだ単位はそのまま
  assert.equal(
    run({ total: 24562, counts: [2, 8, 3], slope: 0.35, unit: 500 }).unit,
    500,
  )
})

test('バーの比率は、丸めた後の1人あたりの額に比例する', () => {
  const { amounts, shares } = run({
    total: 24562,
    counts: [2, 8, 3],
    slope: 0.35,
  })
  assert.deepEqual(amounts, [3000, 2000, 1000])
  assert.deepEqual(shares, [1, 2 / 3, 1 / 3])
  assert.deepEqual(run({ total: 0 }).shares, [0, 0, 0])
})

test('未入力や0人でも壊れない', () => {
  assert.deepEqual(run({ total: 0 }).amounts, [0, 0, 0])
  assert.deepEqual(run({ counts: [0, 0] }).amounts, [0, 0])
})

test('どの入力でも単位・端数の向き・大小関係を守る', () => {
  const totals = [1, 999, 3333, 27350, 48600, 123456, 99999999]
  const sizes = [[1], [1, 3], [2, 4, 3], [0, 5, 1], [3, 1, 4, 1, 5, 9, 2]]
  for (const total of totals)
    for (const counts of sizes)
      for (const unit of ['auto', ...UNITS] as const)
        for (const rounding of ['over', 'under'] as const)
          for (let slope = 0; slope <= 100; slope += 5) {
            const r = run({ total, counts, unit, rounding, slope: slope / 100 })
            const label = JSON.stringify({
              total,
              counts,
              unit,
              rounding,
              slope,
            })
            const sum = r.amounts.reduce((s, a, i) => s + a * counts[i], 0)
            assert.equal(sum - total, r.diff, label)
            assert.ok(rounding === 'over' ? r.diff >= 0 : r.diff <= 0, label)
            assert.ok(
              r.amounts.every((a) => a >= 0 && a % r.unit === 0),
              label,
            )
            const active = r.amounts.filter((_, i) => counts[i] > 0)
            assert.ok(
              active.every((a, i) => i === 0 || a <= active[i - 1]),
              label,
            )
          }
})

test('固定したグループの額は、傾斜を変えても変わらない', () => {
  for (let slope = 0; slope <= 100; slope += 5) {
    const { amounts } = run({ slope: slope / 100, fixed: [5000, null, null] })
    assert.equal(amounts[0], 5000)
  }
})

test('残りは固定していないグループで分け、固定額との大小関係を保つ', () => {
  // 傾斜が最大でも、一般社員は固定した管理職を超えず、残りをインターンが払う
  assert.deepEqual(
    run({ slope: 1, fixed: [5000, null, null] }).amounts,
    [5000, 5000, 1000],
  )
  // 完全平等でも、管理職は固定した一般社員を下回らない
  assert.deepEqual(
    run({ slope: 0, fixed: [null, 4000, null] }).amounts,
    [4000, 4000, 3000],
  )
})

test('固定額のままでは合計に合わないときは、固定を優先して差額を出す', () => {
  const over = run({ total: 8000, fixed: [5000, null, null] })
  assert.deepEqual(over.amounts, [5000, 0, 0])
  assert.equal(over.diff, 2000)
  // 差額を縮めようと単位を細かくしすぎない
  assert.equal(over.unit, 1000)
  const under = run({ fixed: [1000, null, null] })
  assert.deepEqual(under.amounts, [1000, 1000, 1000])
  assert.equal(under.diff, -23000)
})

test('どこを固定しても、固定額・大小関係・端数の向きを守る', () => {
  const totals = [999, 27350, 48600, 123456]
  const sizes = [
    [1, 3],
    [2, 4, 3],
    [0, 5, 1],
    [3, 1, 4, 1, 5, 9, 2],
  ]
  for (const total of totals)
    for (const counts of sizes)
      for (const unit of ['auto', 100, 1000] as const)
        for (const rounding of ['over', 'under'] as const)
          for (const from of [10, 50, 90])
            for (let target = 0; target < counts.length; target++) {
              if (counts[target] === 0) continue
              const base = run({
                total,
                counts,
                unit,
                rounding,
                slope: from / 100,
              })
              const fixed = counts.map((_, i) =>
                i === target ? base.amounts[i] : null,
              )
              for (let slope = 0; slope <= 100; slope += 10) {
                const r = run({
                  total,
                  counts,
                  unit,
                  rounding,
                  fixed,
                  slope: slope / 100,
                })
                const label = JSON.stringify({
                  total,
                  counts,
                  unit,
                  rounding,
                  from,
                  target,
                  slope,
                })
                assert.equal(r.amounts[target], fixed[target], label)
                const sum = r.amounts.reduce((s, a, i) => s + a * counts[i], 0)
                assert.equal(sum - total, r.diff, label)
                assert.ok(
                  rounding === 'over' ? r.diff >= 0 : r.diff <= 0,
                  label,
                )
                const active = r.amounts.filter((_, i) => counts[i] > 0)
                assert.ok(
                  active.every((a, i) => i === 0 || a <= active[i - 1]),
                  label,
                )
              }
            }
})

test('全グループを固定すると、傾斜に関係なく固定額のまま', () => {
  const fixed = [6000, 3000, 1000]
  for (const slope of [0, 0.5, 1]) {
    const r = run({ slope, fixed })
    assert.deepEqual(r.amounts, fixed)
    assert.equal(r.diff, 12000 + 12000 + 3000 - 32000)
  }
})

test('傾斜は固定していないグループだけで決め、右端まで効く', () => {
  // 管理職を固定すると、残り2グループの重みは 1 : 1 − 傾斜
  const half = run({ slope: 0.5, fixed: [5000, null, null] })
  assert.deepEqual(half.amounts, [5000, 4000, 2000])
  const more = run({ slope: 0.75, fixed: [5000, null, null] })
  assert.ok(more.amounts[1] > 4000 || more.amounts[2] < 2000, `${more.amounts}`)
})
