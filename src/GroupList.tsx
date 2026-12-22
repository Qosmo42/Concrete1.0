import { blurOnEnter } from './blurOnEnter.ts'
import { formatNumber } from './format.ts'
import { defaultLabel, groupLabel, MAX_COUNT, type Group } from './groups.ts'
import { GripIcon, LockIcon, MinusIcon, PlusIcon, TrashIcon } from './icons.tsx'
import { NumberField } from './NumberField.tsx'
import { SETTLE_MS, useDragReorder } from './useDragReorder.ts'

type Props = {
  groups: Group[]
  amounts: number[]
  shares: number[]
  newGroupId: number | null
  /** 金額をタップして固定できるか */
  fixable: boolean
  onChange: (id: number, patch: Partial<Omit<Group, 'id'>>) => void
  onMove: (from: number, to: number) => void
  onRemove: (id: number) => void
}

export function GroupList({
  groups,
  amounts,
  shares,
  newGroupId,
  fixable,
  onChange,
  onMove,
  onRemove,
}: Props) {
  const { sorting, phaseOf, offsetOf, gripProps } = useDragReorder(
    groups,
    onMove,
  )

  return (
    <ul
      className="groups"
      data-sorting={sorting || undefined}
      style={{
        '--settle': `${SETTLE_MS}ms`,
        '--length': formatNumber(Math.max(...amounts)).length,
      }}
    >
      {groups.map((group, index) => {
        const label = groupLabel(group, index)
        const amount = formatNumber(amounts[index])
        const offset = offsetOf(index)
        const fixed = group.fixed !== undefined
        return (
          <li
            key={group.id}
            className="group"
            data-drag={phaseOf(index)}
            style={{
              '--share': shares[index],
              transform: offset ? `translateY(${offset}px)` : undefined,
            }}
          >
            <button
              type="button"
              className="grip"
              aria-label={`${label}を並べ替え（上下キー）`}
              disabled={groups.length === 1}
              {...gripProps(index)}
            >
              <GripIcon />
            </button>

            <span className="field name" data-value={group.name || label}>
              <input
                type="text"
                size={1}
                autoComplete="off"
                enterKeyHint="done"
                aria-label="グループ名"
                placeholder={defaultLabel(index)}
                value={group.name}
                autoFocus={group.id === newGroupId}
                onChange={(e) =>
                  onChange(group.id, { name: e.currentTarget.value })
                }
                onKeyDown={blurOnEnter}
              />
            </span>

            <div className="stepper">
              <button
                type="button"
                aria-label={`${label}を1人減らす`}
                disabled={group.count === 0}
                onClick={() => onChange(group.id, { count: group.count - 1 })}
              >
                <MinusIcon />
              </button>
              <label>
                <NumberField
                  className="count"
                  label={`${label}の人数`}
                  value={group.count}
                  max={MAX_COUNT}
                  selectOnTap
                  onChange={(count) => onChange(group.id, { count })}
                />
                人
              </label>
              <button
                type="button"
                aria-label={`${label}を1人増やす`}
                disabled={group.count === MAX_COUNT}
                onClick={() => onChange(group.id, { count: group.count + 1 })}
              >
                <PlusIcon />
              </button>
            </div>

            {group.count === 0 ? (
              <button
                type="button"
                className="remove"
                aria-label={`${label}を削除`}
                onClick={() => onRemove(group.id)}
              >
                <TrashIcon />
              </button>
            ) : (
              <button
                type="button"
                className="amount"
                aria-pressed={fixed}
                aria-label={`${label}の金額を固定（${amount}円）`}
                data-zero={amounts[index] === 0 || undefined}
                disabled={!fixable}
                onClick={() =>
                  onChange(group.id, {
                    fixed: fixed ? undefined : amounts[index],
                  })
                }
              >
                <span className="lock">
                  <LockIcon />
                  固定
                </span>
                <b key={amount} className="number">
                  {amount}
                </b>
                円
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
