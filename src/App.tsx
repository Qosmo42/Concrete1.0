import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { copyText } from './clipboard.ts'
import { formatNumber, formatSigned } from './format.ts'
import { GroupList } from './GroupList.tsx'
import {
  groupLabel,
  groupsOf,
  MAX_GROUPS,
  type Group,
  type Preset,
} from './groups.ts'
import { CheckIcon, CopyIcon, PlusIcon, ResetIcon, TuneIcon } from './icons.tsx'
import { Mug } from './Mug.tsx'
import { NumberField } from './NumberField.tsx'
import { PresetPicker } from './PresetPicker.tsx'
import { SettingsSheet } from './SettingsSheet.tsx'
import { SlopeSlider } from './SlopeSlider.tsx'
import { split, type Rounding } from './split.ts'
import {
  loadGroups,
  loadPreferences,
  loadTotal,
  MAX_TOTAL,
  saveGroups,
  savePreferences,
  saveTotal,
  type Preferences,
} from './storage.ts'
import { HINT_OUT_MS, useHint } from './useHint.ts'
import { useKeyboardAvoidance } from './useKeyboardAvoidance.ts'
import { useScrollClamp } from './useScrollClamp.ts'

type CopyState = 'idle' | 'copied' | 'failed'

const COPY_LABELS: Record<CopyState, string> = {
  idle: 'コピー',
  copied: 'コピーしました',
  failed: 'コピーできませんでした',
}

function App() {
  const [preferences, setPreferences] = useState(loadPreferences)
  const [total, setTotal] = useState(loadTotal)
  const [groups, setGroups] = useState(loadGroups)
  const [newGroupId, setNewGroupId] = useState<number | null>(null)
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const sheetRef = useRef<HTMLDialogElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const presetsRef = useRef<HTMLDivElement>(null)

  useKeyboardAvoidance()
  useScrollClamp()
  useEffect(() => savePreferences(preferences), [preferences])
  useEffect(() => saveTotal(total), [total])
  useEffect(() => saveGroups(groups), [groups])
  useEffect(() => {
    if (copyState === 'idle') return
    const timer = setTimeout(() => setCopyState('idle'), 2000)
    return () => clearTimeout(timer)
  }, [copyState])

  // グループを作ったら、金額をタップすると固定できることを知らせる。
  // 合計金額が未入力の間は固定できないので、入力されるまで待つ
  const hint = useHint(total > 0)

  const { slope, unit, rounding } = preferences
  const resultFor = (rounding: Rounding) =>
    split({
      total,
      counts: groups.map((group) => group.count),
      fixed: groups.map((group) => group.fixed ?? null),
      slope: slope / 100,
      unit,
      rounding,
    })
  const results = { over: resultFor('over'), under: resultFor('under') }
  const result = results[rounding]

  const payers = groups.flatMap((group, i) =>
    group.count > 0
      ? [
          {
            label: groupLabel(group, i),
            amount: result.amounts[i],
            fixed: group.fixed !== undefined,
          },
        ]
      : [],
  )
  const freePayers = payers.filter((payer) => !payer.fixed)
  const ready = total > 0 && payers.length > 0

  const updatePreferences = (patch: Partial<Preferences>) =>
    setPreferences((prev) => ({ ...prev, ...patch }))

  const addGroup = () => {
    const id = Math.max(0, ...groups.map((group) => group.id)) + 1
    setGroups((prev) => [...prev, { id, name: '', count: 1 }])
    setNewGroupId(id)
  }

  // 0人のグループは支払わないので、固定も外す
  const updateGroup = (id: number, patch: Partial<Omit<Group, 'id'>>) => {
    if ('fixed' in patch) hint.dismiss()
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== id) return g
        const next = { ...g, ...patch }
        return next.count === 0 ? { ...next, fixed: undefined } : next
      }),
    )
  }

  // 並べ替えると金額の大小関係が変わるので、固定はすべて外す
  const moveGroup = (from: number, to: number) =>
    setGroups((prev) =>
      prev
        .toSpliced(from, 1)
        .toSpliced(to, 0, prev[from])
        .map((g) => ({ ...g, fixed: undefined })),
    )

  // 押したボタンが消えても操作を続けられるように、次の操作対象へフォーカスを移す
  const pickPreset = (preset: Preset) => {
    flushSync(() => {
      setGroups(groupsOf(preset))
      setNewGroupId(null)
      hint.show()
    })
    // カードに合わせてスクロールすると、ロゴと合計金額が画面の外に出てしまう
    cardRef.current?.focus({ preventScroll: true })
  }

  const resetGroups = () => {
    flushSync(() => {
      setGroups([])
      hint.clear()
    })
    presetsRef.current?.querySelector('button')?.focus()
  }

  const removeGroup = (id: number) => {
    if (groups.length === 1) resetGroups()
    else setGroups((prev) => prev.filter((g) => g.id !== id))
  }

  const copy = async () => {
    if (!ready) {
      document.getElementById('total')?.focus()
      return
    }
    const text = payers
      .map(({ label, amount }) => `${label}：${amount}円`)
      .join('\n')
    setCopyState((await copyText(text)) ? 'copied' : 'failed')
  }

  return (
    <div className="app" style={{ '--slope': slope / 100 }}>
      <div className="beer" aria-hidden="true" />

      <header className="header">
        <Mug />
        <h1>keisha</h1>
      </header>

      <main className="main">
        <label className="total">
          <NumberField
            id="total"
            className="number"
            label="合計金額"
            value={total}
            max={MAX_TOTAL}
            placeholder="0"
            autoFocus={total === 0}
            onChange={setTotal}
          />
          円
        </label>

        {groups.length > 0 && (
          <section
            ref={cardRef}
            className="card"
            aria-label="1人あたりの支払額"
            tabIndex={-1}
          >
            <div className="card-body">
              <GroupList
                groups={groups}
                amounts={result.amounts}
                shares={result.shares}
                newGroupId={newGroupId}
                fixable={total > 0}
                onChange={updateGroup}
                onMove={moveGroup}
                onRemove={removeGroup}
              />
              <div className="card-actions">
                {groups.length < MAX_GROUPS && (
                  <button type="button" onClick={addGroup}>
                    <PlusIcon />
                    グループ
                  </button>
                )}
                <button type="button" onClick={resetGroups}>
                  <ResetIcon />
                  リセット
                </button>
              </div>
            </div>
            <div className="card-foot">
              <button
                type="button"
                className="unit"
                aria-haspopup="dialog"
                onClick={() => sheetRef.current?.showModal()}
              >
                <TuneIcon />
                {formatNumber(result.unit)}円単位
              </button>
              <p className="diff">
                {result.diff < 0 ? '不足' : 'あまり'}
                <b className="number">{formatSigned(result.diff)}円</b>
              </p>
            </div>
            {hint.phase !== 'hidden' && (
              // 金額ボタン自体が「金額を固定」と読み上げるので、支援技術には重ねて伝えない
              <p
                className="hint"
                aria-hidden="true"
                data-leaving={hint.phase === 'leaving' || undefined}
                style={{ '--hint-out': `${HINT_OUT_MS}ms` }}
              >
                タップで金額を固定
              </p>
            )}
          </section>
        )}

        {groups.length === 0 ? (
          <PresetPicker
            ref={presetsRef}
            onPick={pickPreset}
            onScratch={() => {
              addGroup()
              hint.show()
            }}
          />
        ) : (
          <div className="controls">
            <SlopeSlider
              value={slope}
              valueText={payers
                .map(({ label, amount }) => `${label} ${amount}円`)
                .join('、')}
              topLabel={
                (freePayers[0] ?? payers[0])?.label ?? groupLabel(groups[0], 0)
              }
              disabled={payers.length > 0 && freePayers.length === 0}
              onChange={(slope) => updatePreferences({ slope })}
            />
            <button
              type="button"
              className="primary"
              data-state={ready ? copyState : 'waiting'}
              onClick={copy}
            >
              {copyState === 'copied' ? <CheckIcon /> : <CopyIcon />}
              <span aria-live="polite">{COPY_LABELS[copyState]}</span>
            </button>
          </div>
        )}
      </main>

      <footer className="footer">© Hidezo Suganuma</footer>

      <SettingsSheet
        ref={sheetRef}
        unit={unit}
        rounding={rounding}
        diffs={{ over: results.over.diff, under: results.under.diff }}
        onUnitChange={(unit) => updatePreferences({ unit })}
        onRoundingChange={(rounding) => updatePreferences({ rounding })}
      />
    </div>
  )
}

export default App
