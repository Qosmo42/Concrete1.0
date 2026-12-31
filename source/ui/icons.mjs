const paths = {
  play: 'M6 4.7 19 12 6 19.3Z',
  pause: 'M8 5V19 M16 5V19',
  restart: 'M3 5V11H9 M3.5 11A8.5 8.5 0 1 1 5.8 18.2',
  next: 'M4 5 15 12 4 19Z M19 5V19',
  all: 'M2 6H12 M2 12H8 M2 18H8 M13 10 22 15 13 20Z',
  loop: 'M3 12V9A3 3 0 0 1 6 6H20L16.5 2.5 M20 6 16.5 9.5 M21 12V15A3 3 0 0 1 18 18H4L7.5 21.5 M4 18 7.5 14.5',
  mute: 'M11 4.5 6 9H2V15H6L11 19.5Z M16 9 22 15 M22 9 16 15',
  volume: 'M11 4.5 6 9H2V15H6L11 19.5Z M15 8A5.5 5.5 0 0 1 15 16 M18.5 4.5A10.5 10.5 0 0 1 18.5 19.5',
  full: 'M3 9V4H9 M15 4H21V9 M21 15V20H15 M9 20H3V15',
  exit: 'M9 4V9H3 M21 9H15V4 M15 20V15H21 M3 15H9V20',
  hide: 'M2 12Q12 -1.5 22 12 12 25.5 2 12Z M15 12A3 3 0 1 1 9 12 3 3 0 0 1 15 12',
  keys: 'M3 5H21Q22 5 22 6V18Q22 19 21 19H3Q2 19 2 18V6Q2 5 3 5 M6 9H6.2 M10 9H10.2 M14 9H14.2 M18 9H18.2 M6 12H6.2 M10 12H10.2 M14 12H14.2 M18 12H18.2 M8 15H16',
  camera:
    'M3 9H5L7 6H13L15 9H20V19H3Z M14.8 13.5A3.3 3.3 0 1 1 8.2 13.5 3.3 3.3 0 0 1 14.8 13.5Z M18 3V7 M16 5H20',
  grid: 'M2 8 12 3 22 8V16L12 21 2 16Z M2 8 12 13 22 8 M12 13V21 M7 10.5 17 5.5 M7 5.5 17 10.5',
  fx: 'M10 4C10 10 9 12 3 13 9 13.7 10 16 10 21 10.6 16 12 14 17 13 12 12 11 10 10 4Z M18 2V9 M14.5 5.5H21.5 M19.5 16V20 M17.5 18H21.5',
  reset:
    'M5 3H3V7 M19 3H21V7 M3 17V21H7 M17 21H21V17 M17 12A5 5 0 1 1 7 12 5 5 0 0 1 17 12Z M12 11.8V12.2',
  close: 'M5 5 19 19 M19 5 5 19',
}
export function icon(id) {
  const fill = id === 'play' ? 'currentColor' : 'none'
  return (
    '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" stroke="currentColor" fill="' +
    fill +
    '" stroke-width="' +
    (id === 'pause' ? 3.15 : 1.6) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[id] +
    '"/></svg>'
  )
}
