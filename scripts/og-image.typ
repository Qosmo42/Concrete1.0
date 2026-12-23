// Link-preview image (Open Graph), 1200×630. Colours match src/styles/global.css.
// Rebuild after changing it: typst compile --ppi 72 scripts/og-image.typ public/og.png
#set page(width: 1200pt, height: 630pt, margin: (x: 96pt, y: 88pt), fill: rgb("#0d1117"))
#set text(font: "Avenir Next", fill: rgb("#c9d1d9"))

#text(size: 30pt, fill: rgb("#58a6ff"))[huuse.dev]
#v(1fr)
#text(size: 96pt, weight: "bold", fill: rgb("#f0f6fc"))[Jakob Huuse]
#v(8pt)
#text(size: 40pt, fill: rgb("#8b949e"))[Machine learning projects & browser games]
#v(1fr)
#line(length: 100%, stroke: 2pt + rgb("#21262d"))
#v(28pt)
#text(size: 28pt)[
  #text(fill: rgb("#58a6ff"))[ML] #h(36pt)
  #text(fill: rgb("#7ee787"))[Games] #h(36pt)
  #text(fill: rgb("#d2a8ff"))[Write-ups]
]
