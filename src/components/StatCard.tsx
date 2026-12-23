import type { ReactNode } from 'react'

export function StatCard<TIcon extends string>({
  metric,
  count,
  fresh,
  tone,
  icon,
  panel,
  onClick,
  renderIcon,
}: {
  metric: string
  count: number
  fresh: number
  tone: string
  icon: TIcon
  panel: string
  onClick: () => void
  renderIcon: (name: TIcon | 'up', size?: number) => ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${panel} px-4 py-3 text-left transition-colors hover:border-[#b59eea]`}
    >
      <div className="flex items-center gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-[9px] ${tone}`}>
          {renderIcon(icon, 19)}
        </span>
        <span className="text-sm font-semibold text-muted">{metric}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <strong className="text-[28px] leading-none font-extrabold tracking-[-.045em]">
          {count}
        </strong>
        <span className="ml-auto flex items-center gap-0.5 rounded-full bg-[#e7f6ee] px-2 py-1 text-xs font-bold text-[#176341]">
          {renderIcon('up', 12)} {fresh} this month
        </span>
      </div>
    </button>
  )
}

