const paths = {
  moon: <path d="M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z" />,
  sun: <>
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 1.5V4m0 16v2.5M1.5 12H4m16 0h2.5M4.55 4.55l1.8 1.8m11.3 11.3 1.8 1.8M4.55 19.45l1.8-1.8m11.3-11.3 1.8-1.8" />
  </>,
  external: <path d="M6 18 18 6M6.5 6H18v11.5" />,
  message: <path d="M5 3h9l5 5v13H5z M14 3v5h5 M8.5 12h7m-7 4h5" />,
  book: <path d="M12 6c-3-2-6.5-2-10-1v14c3.5-1 7-1 10 1 3-2 6.5-2 10-1V5c-3.5-1-7-1-10 1v14" />,
  expand: <path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  zoom: <><circle cx="10" cy="10" r="7.5" /><path d="M15.5 15.5 21 21M7 10h6m-3-3v6" /></>,
  inspect: <><circle cx="10" cy="10" r="6.5" /><path d="m15 15 6 6" /></>,
  replay: <path d="M4 4v5h5M4.35 8.3A8.3 8.3 0 1 1 4 15" />,
  back: <path d="M5 5v14M18 5l-9 7 9 7z" />,
  next: <path d="M19 5v14M6 5l9 7-9 7z" />,
  left: <path d="m15 5-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  down: <path d="m5 9 7 7 7-7" />,
  play: <path d="M7 4.8v14.4L19 12z" fill="currentColor" />,
  pause: <path d="M8.5 5.5v13m7 0v-13" strokeWidth="3.5" strokeLinecap="butt" />,
  plus: <path d="M4 12h16M12 4v16" />,
  minus: <path d="M4 12h16" />,
}

export function Icon({ name, size = 20 }: { name: keyof typeof paths, size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  )
}
