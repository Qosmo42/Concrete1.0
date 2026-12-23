import type { ReactNode } from 'react'

export interface TableCategoryMeta<TCategory extends string, TIcon extends string> {
  label: TCategory
  singular: string
  icon: TIcon
  tone: string
}

export interface TableStatusMeta<TStatus extends string> {
  label: TStatus
  tone: string
}

export interface TableEntry<TCategory extends string, TStatus extends string> {
  id: number
  title: string
  category: TCategory
  status: TStatus
  date: Date
}

export function ContentTable<
  TCategory extends string,
  TStatus extends string,
  TIcon extends string,
>({
  heading,
  subtitle,
  entries,
  dashboard,
  filtering,
  categories,
  statuses,
  formatDate,
  panel,
  primary,
  iconButton,
  onViewAll,
  onAddNew,
  onEdit,
  renderIcon,
}: {
  heading: string
  subtitle: string
  entries: TableEntry<TCategory, TStatus>[]
  dashboard: boolean
  filtering: boolean
  categories: readonly TableCategoryMeta<TCategory, TIcon>[]
  statuses: readonly TableStatusMeta<TStatus>[]
  formatDate: (date: Date) => string
  panel: string
  primary: string
  iconButton: string
  onViewAll: () => void
  onAddNew: () => void
  onEdit: (entry: TableEntry<TCategory, TStatus>) => void
  renderIcon: (name: TIcon | 'arrow' | 'plus' | 'edit', size?: number) => ReactNode
}) {
  const rows = dashboard && !filtering ? entries.slice(0, 4) : entries

  return (
    <section className={`${panel} overflow-hidden`} aria-labelledby="table-title">
      <div className="flex flex-wrap items-center justify-between gap-1 px-5 py-2.5">
        <div>
          <h2 id="table-title" className="text-[18px] font-bold tracking-[-.025em]">
            {heading}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
        </div>
        {dashboard && !filtering ? (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-bold text-[#5c40b5] hover:bg-[#f4efff]"
            onClick={onViewAll}
          >
            View all content
            {renderIcon('arrow', 16)}
          </button>
        ) : (
          !filtering && (
            <button type="button" className={primary} onClick={onAddNew}>
              {renderIcon('plus', 17)}
              Add New Content
            </button>
          )
        )}
      </div>
      <table className="w-full table-fixed text-left text-sm">
        <thead className="border-y border-line bg-[#faf8fd] text-muted">
          <tr>
            <th scope="col" className="w-[48%] px-3 py-2.5 font-semibold md:w-[45%] md:px-5">
              Title
            </th>
            <th scope="col" className="hidden w-[21%] px-2 py-2.5 font-semibold sm:table-cell">
              Category
            </th>
            <th scope="col" className="hidden w-[18%] px-2 py-2.5 font-semibold md:table-cell">
              Last Updated
            </th>
            <th scope="col" className="px-2 py-2.5 font-semibold">
              Status
            </th>
            <th scope="col" className="w-[48px]">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((e) => {
            const meta = categories.find((c) => c.label === e.category)!
            const status = statuses.find((s) => s.label === e.status)!
            return (
              <tr key={e.id} className="hover:bg-[#fcfaff]">
                <td className="px-3 py-1.5 md:px-5 md:py-0">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`hidden size-8 shrink-0 place-items-center rounded-lg sm:grid ${meta.tone}`}
                    >
                      {renderIcon(meta.icon, 16)}
                    </span>
                    <div className="min-w-0">
                      <span className="block break-words font-semibold">{e.title}</span>
                      <span className="block text-sm text-muted sm:hidden">{meta.singular}</span>
                      <span className="block text-sm text-muted md:hidden">
                        {formatDate(e.date)}
                      </span>
                    </div>
                  </div>
                </td>
                <td className="hidden px-2 text-muted sm:table-cell">{meta.singular}</td>
                <td className="hidden px-2 text-muted md:table-cell">{formatDate(e.date)}</td>
                <td className="px-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-bold ${status.tone}`}
                  >
                    <i className="size-1.5 shrink-0 rounded-full bg-current" />
                    {e.status}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Edit ${e.title}`}
                    onClick={() => onEdit(e)}
                  >
                    {renderIcon('edit', 16)}
                  </button>
                </td>
              </tr>
            )
          })}
          {entries.length === 0 && (
            <tr>
              <td colSpan={5} className="p-5 text-muted">
                No content found. Try another search or add a new item.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  )
}

