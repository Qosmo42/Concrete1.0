// D18 多选提问卡：模型调 AskUserQuestion 时渲染，收集用户选择回填 SDK。
// 单选=radio、多选=checkbox，每题附「其他（自定义）」自填项；全部答完才可提交。
//
// 逐题呈现（#18）：多题时一屏只出一道，带计数与前后翻页——原实现把所有题目和
// 所有选项一次铺开，而每个选项还带一段说明，人得先通读完一屏才能开始答第一题。
// **单题时不套任何步进器外壳**（计数/翻页都不出），就是原来那张卡——实际绝大多数提问是单题。
//
// 刻意不做「选完自动跳下一题」：①「其他（自定义）」选中后要打字，自动跳会把输入框跳没；
// ②选项描述长，自动跳会在人读完前把内容抽走，改主意还得退回去。提交同理，必须显式点。
import { useState } from 'react'
import type { QuestionRequestPayload } from '../../shared/ipc'

const OTHER = '__other__'

export default function QuestionCard({
  question,
  onSubmit,
  onCancel
}: {
  question: QuestionRequestPayload
  onSubmit: (answers: Record<string, string | string[]>) => void
  onCancel: () => void
}): React.JSX.Element {
  const qs = question.questions
  // 每题选中的 option label 集合（单选至多 1）；「其他」文本单独存
  const [sel, setSel] = useState<Record<number, string[]>>({})
  const [otherOn, setOtherOn] = useState<Record<number, boolean>>({})
  const [otherText, setOtherText] = useState<Record<number, string>>({})
  // 当前题游标。qs 为空（模型给了畸形入参）时钳到 0，下面 cur 取不到就只渲染操作区
  const [step, setStep] = useState(0)
  const i = Math.min(step, Math.max(0, qs.length - 1))
  const cur = qs[i]
  const multi = qs.length > 1
  const last = i >= qs.length - 1

  const pickSingle = (i: number, label: string): void => {
    setSel((s) => ({ ...s, [i]: [label] }))
    setOtherOn((o) => ({ ...o, [i]: false }))
  }
  const toggleMulti = (i: number, label: string): void => {
    setSel((s) => {
      const cur = s[i] ?? []
      return { ...s, [i]: cur.includes(label) ? cur.filter((l) => l !== label) : [...cur, label] }
    })
  }
  const pickSingleOther = (i: number): void => {
    setSel((s) => ({ ...s, [i]: [] }))
    setOtherOn((o) => ({ ...o, [i]: true }))
  }
  const toggleMultiOther = (i: number): void => setOtherOn((o) => ({ ...o, [i]: !o[i] }))

  const answered = (i: number): boolean => {
    const hasOther = !!otherOn[i] && !!otherText[i]?.trim()
    return (sel[i]?.length ?? 0) > 0 || hasOther
  }
  const allAnswered = qs.every((_, i) => answered(i))

  const submit = (): void => {
    if (!allAnswered) return
    const answers: Record<string, string | string[]> = {}
    qs.forEach((q, i) => {
      const labels = sel[i] ?? []
      const other = otherOn[i] && otherText[i]?.trim() ? otherText[i].trim() : null
      if (q.multiSelect) {
        answers[q.question] = other ? [...labels, other] : labels
      } else {
        answers[q.question] = other ?? labels[0]
      }
    })
    onSubmit(answers)
  }

  return (
    <div className="q-card">
      <div className="q-head">
        <span>◆ 需要你的选择</span>
        {multi && (
          <span className="q-step">
            第 {i + 1} / {qs.length} 题
          </span>
        )}
      </div>
      {cur && (
        <div className="q-block">
          <div className="q-title">
            {cur.header && <span className="q-chip">{cur.header}</span>}
            <span>{cur.question}</span>
            {cur.multiSelect && <span className="q-multi">可多选</span>}
          </div>
          <div className="q-opts">
            {cur.options.map((opt) => {
              const on = cur.multiSelect
                ? (sel[i] ?? []).includes(opt.label)
                : (sel[i] ?? [])[0] === opt.label && !otherOn[i]
              return (
                <button
                  key={opt.label}
                  type="button"
                  className={`q-opt${on ? ' on' : ''}`}
                  onClick={() =>
                    cur.multiSelect ? toggleMulti(i, opt.label) : pickSingle(i, opt.label)
                  }
                >
                  <span className={`q-mark${cur.multiSelect ? ' box' : ''}`}>{on ? '✓' : ''}</span>
                  <span className="q-opt-body">
                    <span className="q-opt-label">{opt.label}</span>
                    {opt.description && <span className="q-opt-desc">{opt.description}</span>}
                  </span>
                </button>
              )
            })}
            <button
              type="button"
              className={`q-opt${otherOn[i] ? ' on' : ''}`}
              onClick={() => (cur.multiSelect ? toggleMultiOther(i) : pickSingleOther(i))}
            >
              <span className={`q-mark${cur.multiSelect ? ' box' : ''}`}>
                {otherOn[i] ? '✓' : ''}
              </span>
              <span className="q-opt-body">
                <span className="q-opt-label">其他（自定义）</span>
              </span>
            </button>
            {otherOn[i] && (
              <input
                className="q-other"
                autoFocus
                value={otherText[i] ?? ''}
                onChange={(e) => setOtherText((t) => ({ ...t, [i]: e.target.value }))}
                placeholder="输入你的回答…"
              />
            )}
          </div>
        </div>
      )}
      <div className="q-acts">
        {multi && i > 0 && (
          <button className="mini" onClick={() => setStep(i - 1)}>
            上一题
          </button>
        )}
        {last ? (
          <button className="mini acc" disabled={!allAnswered} onClick={submit}>
            提交
          </button>
        ) : (
          <button className="mini acc" disabled={!answered(i)} onClick={() => setStep(i + 1)}>
            下一题
          </button>
        )}
        <button className="mini" onClick={onCancel}>
          取消
        </button>
      </div>
    </div>
  )
}
