# PDF ↔ DOCX Converter — `pdf_docx_converter.py`

Converts documents **PDF → DOCX** and **DOCX → PDF**. Same principle as the

Two implementations in one repo: **Python** (`python/`) and **Rust** single-exe (`rust/` - prebuilt `.exe` in [Releases](https://github.com/AtomikSage/pdf-docx-converter/releases)).

## Features

- See `python/` and `rust/` for details.

## Run - Python (`python/`)

Requires Python 3.10+. Double-click the `.py` file (or `Запуск.bat`) - the web UI opens at http://localhost:5001

## Run - Rust (`rust/`)

Download the `.exe` from [Releases](https://github.com/AtomikSage/pdf-docx-converter/releases) and run it - the web UI opens at http://localhost:5006 (no console window, auto-shutdown when the tab is closed).

Build from source:

```powershell
cd rust
cargo build --release --target x86_64-pc-windows-gnu
```

---

# PDF ↔ DOCX Converter — `pdf_docx_converter.py`



Две реализации в одном репо: **Python** (`python/`) и **Rust** — один `.exe` (`rust/`, готовый файл в [Releases](https://github.com/AtomikSage/pdf-docx-converter/releases)).

## Возможности

- Подробности см. в папках `python/` и `rust/`.

## Запуск — Python (`python/`)

Требуется Python 3.10+. Дважды кликните по `.py`-файлу (или `Запуск.bat`) — веб-интерфейс откроется на http://localhost:5001

## Запуск — Rust (`rust/`)

Скачайте `.exe` из [Releases](https://github.com/AtomikSage/pdf-docx-converter/releases) и запустите — веб-интерфейс откроется на http://localhost:5006 (без консольного окна, авто-выключение при закрытии вкладки).

Сборка из исходников:

```powershell
cd rust
cargo build --release --target x86_64-pc-windows-gnu
```
