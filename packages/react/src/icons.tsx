const paths = {
  undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
  redo: 'm15 4 6 6-6 6m6-6H10a6 6 0 0 0-6 6v3',
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  open: 'M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z',
  keys: 'M2 5h20v14H2zM6 9h.3m3.7 0h.3m3.7 0h.3m3.7 0h.3M6 12h.3m3.7 0h.3m3.7 0h.3m3.7 0h.3M8 15h8',
  layout: 'M4 4h16v16H4zM4 10h16m-6 0v10',
  pen: 'm4 16 12-12 4 4-12 12H4zM14 6l4 4',
  close: 'M6 6l12 12M6 18 18 6',
  back: 'M21 5H9l-7 7 7 7h12zM11 9l6 6m-6 0 6-6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
}
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  )
}
