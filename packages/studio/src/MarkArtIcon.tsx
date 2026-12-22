import type { MarkArt } from './markArt.js'
export default function MarkArtIcon({
  art,
  height = 30,
  className,
}: {
  art: MarkArt
  height?: number
  className?: string
}) {
  return (
    <svg viewBox={art.viewBox} width={height} height={height} className={className ?? 'mark-art-icon'} aria-hidden>
      <path
        d={art.path}
        stroke="currentColor"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
