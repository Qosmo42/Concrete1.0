export const crest = [
  'M1 8 16 14 20.3 21 12 18Z M4 16 14 21 18.8 29 11 25Z M10 26 19 32 22 40 16 34Z M47 8 32 14 27.7 21 36 18Z M44 16 34 21 29.2 29 37 25Z M38 26 29 32 26 40 32 34Z',
  'M21 4L24 8L27 4 26 18 24 20 22 18Z M21.5 22L24 25 26.5 22 25.9 33 24 46 22.1 33Z',
  'M7 4 18.5 11 16 10Z M41 4 29.5 11 32 10Z',
]
export function logo() {
  return (
    '<svg viewBox="0 0 48 48" aria-hidden="true" fill="currentColor">' +
    crest.map((d) => '<path d="' + d + '"/>').join('') +
    '</svg>'
  )
}
