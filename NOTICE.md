## Third-party components

- [PDF.js 6.5.438](https://github.com/mozilla/pdf.js), Mozilla Foundation and contributors, Apache-2.0. The viewer uses PDF.js and its worker. Text layer CSS in media/view.css is adapted from the PDF.js viewer. The Apache-2.0 license is included at vendor/pdfjs-LICENSE in the VSIX. The MITNC terms for this project do not replace third-party licenses.
- [MathJax and MathJax TeX font 4.1.3](https://github.com/mathjax/MathJax-src), MathJax Consortium and contributors, Apache-2.0. The extension bundles selected TeX input handlers, SVG output and [TeX font outlines](https://github.com/mathjax/MathJax-fonts) in a minified local worker. The license is included at vendor/mathjax-LICENSE.

ReTeX, TeX Live, latexindent, SyncTeX and fonts are external dependencies supplied by the user. No compiler is distributed or installed by the extension. ReTeX Workshop is an independent extension.
