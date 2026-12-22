const paths = {
  back: 'M15 5l-7 7 7 7',
  menu: 'M3 6h7l2 2h9v11H3zM3 11h18',
  undo: 'M9 5l-5 5 5 5M4 10h10a6 6 0 0 1 6 6v2',
  redo: 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0-6 6v2',
  first: 'M5 5v14M19 5L9 12l10 7z',
  play: 'M7 4l13 8-13 8z',
  stop: 'M6 6h12v12H6z',
  metro: 'M10 4h4l4 16H6zM12 16l7-12M8 16h8',
  layout: 'M4 3h16v18H4zM8 8h8M8 12h8M8 16h5',
  font: 'M3 6h13M9.5 6v14M6 20h7M14 11h8M18 11v9',
  settings:
    'M3 7h4m5 0h9M3 17h9m5 0h4M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  save: 'M4 3h12l4 4v14H4zM8 3v6h7V3M8 21v-7h8v7',
  select: 'M4 8V4h4m8 0h4v4M4 16v4h4m3-9 10 4-4 2-2 4z',
  copy: 'M9 9h11v12H9zM15 6V3H4v12h2',
  paste: 'M8 5H5v16h14V5h-3M8 3h8v5H8zM9 12h6M9 16h4',
  delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  next: 'M9 5l7 7-7 7',
  basic: 'M9 16V6l11-3v11M9 16a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0M20 14a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0',
  measure: 'M5 4v16M19 4v16M3 7h18M3 12h18M3 17h18',
  chord: 'M5 4v16M12 4v16M19 4v16M4 5h16M4 12h16M4 19h16M7 9H3m11 7h-4',
  text: 'M4 8V5h16v3M12 5v15M8 20h8',
  extra: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 17h6m-3-3v6',
  mark: 'M3 15a9 9 0 0 1 18 0M14 14a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  color: 'M12 3Q5 11 5 15a7 7 0 0 0 14 0q0-4-7-12z',
}
export default function StudioIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill={name === 'play' || name === 'stop' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
