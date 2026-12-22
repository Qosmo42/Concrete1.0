type ErrorNoticeProps = {
  message: string
  onRetry?: () => void
  retryLabel?: string
}

export function ErrorNotice({
  message,
  onRetry,
  retryLabel = '重试',
}: ErrorNoticeProps) {
  return (
    <div className="error-banner" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  )
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="empty-state">{children}</div>
}

type LoadMoreButtonProps = {
  loading: boolean
  onLoadMore: () => void
}

export function LoadMoreButton({ loading, onLoadMore }: LoadMoreButtonProps) {
  return (
    <button className="load-more" type="button" disabled={loading} onClick={onLoadMore}>
      {loading ? '加载中…' : '加载更多'}
    </button>
  )
}
