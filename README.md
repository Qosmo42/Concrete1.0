# Alejandría

[Español](README.es.md)

A personal desktop ebook catalog for Linux, built with Python, PySide6 (Qt) and SQLite. It evolved from a command-line utility into a graphical application that previews book covers and opens local files.

## Why I built it

Managing ebooks by folder alone made it difficult to identify and organize my titles. Alejandría provides a small, persistent catalog without moving or modifying the actual books. It was developed for my CachyOS laptop.

## Features

- Add, list, remove and open local ebook entries through a desktop GUI.
- CLI for the same catalog operations.
- Persistent SQLite database under `~/.local/share/alejandria/`, independent of the source folder.
- Migration from earlier database locations without deleting the original.
- EPUB cover extraction using the ZIP container and OPF metadata.
- PDF first-page preview with QtPdf; graceful fallback on unsupported or unavailable files.
- User-level Linux application-menu launcher via a generated `.desktop` file.
- MOBI and AZW3 can be cataloged/opened with an associated app, but have no thumbnail support.

Removing an entry removes only its database record, not the book on disk.

## Architecture

```mermaid
flowchart TD
    A["PySide6 GUI · gui.py"] --> B["SQLite catalog · biblioteca.py"]
    C["CLI · biblioteca.py"] --> B
    B --> D[("biblioteca.db")]
    A --> E["EPUB cover parser · previsualizacion.py"]
    A --> F["QtPdf preview / DesktopServices"]
    E --> G["Existing ebook files"]
    F --> G
    H["Launcher installer"] --> A
```

## Getting started

Requirements: Linux desktop, Python 3.10+ and pip (tested core functions without Qt on Python 3 in the portfolio workspace; original GUI used CachyOS). Qt requires working desktop/system libraries.

```bash
git clone https://github.com/pablopez11/alejandria.git
cd alejandria
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python gui.py
```

For Fish: `source .venv/bin/activate.fish`. For Bash: `source .venv/bin/activate`. Using the explicit interpreter above works without activation.

### Command line

```bash
.venv/bin/python biblioteca.py --agregar "Example book" --ruta "/path/to/book.epub"
.venv/bin/python biblioteca.py --listar
.venv/bin/python biblioteca.py --eliminar 1
```

### Desktop launcher

```bash
.venv/bin/python instalar_lanzador.py
```

This creates `~/.local/share/applications/alejandria.desktop`. Rerun if the project moves.

## Tests

```bash
python -m unittest discover -s tests -v
```

The standard-library tests use temporary directories and synthetic book fixtures to exercise database insertion, deletion without file removal, migration and cover extraction. They do not operate on a real library. A GitHub Actions workflow runs these tests on pushes and pull requests once published.

GUI/Qt rendering is not exercised by these automated tests; verify manually on a Linux desktop.

## Project structure

| File | Responsibility |
|---|---|
| `biblioteca.py` | SQLite schema, migration and CLI |
| `gui.py` | PySide6 form, table, preview and file opening |
| `previsualizacion.py` | EPUB metadata and cover extraction |
| `instalar_lanzador.py` | Desktop entry generation |
| `icono.svg` | Original application icon |
| `tests/` | New isolated regression tests |
| `.github/workflows/tests.yml` | New CI configuration |

## Limitations and future ideas

The local catalog references absolute paths; moving a book can invalidate its record. It does not host files, remove DRM, sync reading position or provide server-side search. Future improvements could include editing records, filtering titles, relative or relocatable paths, import/export and automated GUI tests.

## Skills demonstrated

Python · SQLite · GUI design · Qt/PySide6 · XML and ZIP processing · command-line interfaces · Linux desktop integration · automated regression tests

The app source is the original Alejandría v2.1; this portfolio preparation adds bilingual documentation, tests, CI and a privacy-focused ignore file. Existing app source is preserved. Original historical instructions: [README.original.md](README.original.md).
