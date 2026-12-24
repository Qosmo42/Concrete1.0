# Third-party notices

Deciplain uses the following third-party software. Each component is the property of its authors and is used under
the license shown. The full license texts are distributed with each package (Python: in the installed package
metadata; JavaScript: in `frontend/node_modules/<package>/LICENSE`) and will be collected into this file for binary
releases.

## Python (installed by the user from `requirements.txt` or the distribution)

| Component | Version checked | License |
|---|---|---|
| FastAPI | 0.162.0 | MIT |
| Starlette | 1.10.0 | BSD-3-Clause |
| Uvicorn | 0.54.0 | BSD-3-Clause |
| Pydantic / pydantic-core | 2.14.2 / 2.50.2 | MIT |
| Requests | 2.32.3 | Apache-2.0 |
| HTTPX / httpcore | 0.28.1 / 1.0.9 | BSD-3-Clause |
| AnyIO | 4.16.0 | MIT |
| h11 | 0.16.0 | MIT |
| idna | 3.10 | BSD-3-Clause |
| certifi | 2026.10.23 | MPL-2.0 (unmodified; source at https://github.com/certifi/python-certifi) |
| urllib3 | 2.8.0 | MIT |
| charset-normalizer | 3.4.2 | MIT |
| sniffio | 1.3.1 | MIT OR Apache-2.0 |
| typing_extensions | 4.16.0 | PSF-2.0 |
| annotated-types | 0.8.0 | MIT |
| Click | 8.1.8 | BSD-3-Clause |
| dbus-python | 1.4.0 | MIT (Expat) |

## JavaScript (bundled into the built interface)

Production dependencies, from `frontend/package-lock.json` (109 packages):

| Component | License |
|---|---|
| React, React DOM, scheduler, loose-envify, js-tokens | MIT |
| react-markdown, remark-gfm, remark-parse, remark-rehype, remark-stringify, unified, vfile, vfile-message, trough, bail, devlop, extend, is-plain-obj | MIT |
| micromark and its extensions and utilities (36 packages) | MIT |
| mdast-util-*, hast-util-*, unist-util-* (24 packages) | MIT |
| character-entities*, parse-entities, decode-named-character-reference, stringify-entities, ccount, comma-separated-tokens, space-separated-tokens, property-information, html-url-attributes, inline-style-parser, style-to-object, trim-lines, zwitch, longest-streak, markdown-table, escape-string-regexp, estree-util-is-identifier-name, is-alphabetical, is-alphanumerical, is-decimal, is-hexadecimal, dequal, debug, ms, csstype | MIT |
| @types/* (type definitions) | MIT |
| lucide-react | ISC (parts derived from Feather, MIT) |
| @ungap/structured-clone | ISC |

Build tools (Vite, TypeScript, @vitejs/plugin-react) are used to build the interface and are not shipped in it.

## Included in the Windows installer

| Component | Version | License |
|---|---|---|
| Python (embeddable package from python.org) | see `BUILD-INFO.txt` in the installation folder | PSF-2.0 |
| WebView2Loader.dll, from Microsoft's WebView2 SDK (Microsoft.Web.WebView2) | 1.0.4402.50 | BSD-3-Clause style, © Microsoft Corporation; full text in `runtime\WebView2Loader.LICENSE.txt` |

The WebView2 Runtime itself is part of Windows or installed by the user from Microsoft; Deciplain does not distribute it.

## Font outlines in the logo

The Deciplain wordmark was drawn from the outlines of **Noto Sans Display SemiBold** (SIL Open Font License 1.1).
The font itself is not distributed; `brand/source/build_brand.py` reads it from the system to regenerate the artwork.

## Tools Deciplain runs but does not distribute

Codex CLI (OpenAI), Claude Code (Anthropic), Antigravity (Google), bubblewrap, kdialog, zenity or
xdg-desktop-portal, and a Chromium-based browser or Firefox are installed by the user from their official sources
and used under their own terms.
Deciplain does not bundle, modify or redistribute them.
