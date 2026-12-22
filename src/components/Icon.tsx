import type { SkillIcon } from '../profile'
import type { ReactNode } from 'react'

type IconName = SkillIcon | 'moon' | 'sun' | 'pin' | 'copy' | 'check' | 'arrow' | 'download' | 'mark'

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  const common = { className, 'aria-hidden': true as const, viewBox: '0 0 24 24', fill: 'none' }

  if (name === 'mark') return (
    <svg {...common} viewBox="0 0 40 40">
      <rect width="40" height="40" rx="11" fill="currentColor" />
      <g stroke="white" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <path d="m9 16 11-6 11 6-11 6z" />
        <path d="m9 21 11 6 11-6M9 26l11 6 11-6" />
      </g>
    </svg>
  )

  const paths: Record<Exclude<IconName, 'mark'>, ReactNode> = {
    moon: <path d="M20.5 14.4A8.6 8.6 0 0 1 9.6 3.5a8.7 8.7 0 1 0 10.9 10.9Z" />,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19" /></>,
    pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.6" /></>,
    copy: <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" /></>,
    check: <path d="m4 12 5 5L20 6" />,
    arrow: <><path d="M7 17 18 6M9 6h9v9" /></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></>,
    database: <><ellipse cx="12" cy="5.5" rx="8" ry="3.5" /><path d="M4 5.5v6c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5v-6M4 11.5v6c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5v-6" /></>,
    react: <><ellipse cx="12" cy="12" rx="10" ry="4" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" /></>,
    typescript: <><rect x="2" y="2" width="20" height="20" rx="3" fill="currentColor" stroke="none" /><path d="M5.5 9h8m-4 0v9m9-7.8c-.6-.9-1.5-1.4-2.7-1.4-1.6 0-2.5.8-2.5 2 0 2.7 5.7 1.4 5.7 4.4 0 1.4-1.2 2.5-3.2 2.5-1.4 0-2.6-.6-3.2-1.7" stroke="white" strokeWidth="1.5" /></>,
  }

  return <svg {...common} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}
