# QuoteFloat

**A quiet, customizable quote card for your Windows desktop.**

QuoteFloat is a lightweight desktop widget for keeping a favorite thought in
view without pinning itself above your other windows. Move the frameless card
where it suits your workspace, make it your own, and let your saved quotes
rotate when you want a change of pace.

## Features

- Frameless, draggable desktop card that other applications can cover.
- Rounded glass-inspired styling, soft shadow, and gentle quote transitions.
- Automatically sized layout for short and long quotes.
- Save, edit, remove, and navigate a collection of quotes.
- Optional timed quote rotation.
- Customize font family, size, text colour, card colour, and opacity.
- Saves preferences and widget position locally in `settings.json`.
- Right-click for settings; press Escape to exit.

## Screenshots

**Quote card**

![QuoteFloat desktop quote card](screenshots/quote-widget.png)

**Settings**

![QuoteFloat quote and appearance settings](screenshots/settings-panel.png)

## Install on Windows

1. Download `QuoteFloat-v1.0.0-windows-x64.zip` from the project's GitHub
   Releases page.
2. Extract the **entire ZIP** to a folder you can write to, such as a folder
   under your user profile. Keep `QuoteFloat.exe`, `_internal`, and
   `settings.json` together.
3. Double-click `QuoteFloat.exe` to launch QuoteFloat. Python does not need to
   be installed.
4. To keep your quotes and preferences, leave `settings.json` beside the
   executable and make sure that folder remains writable.

The first-run settings file contains a sample quote and neutral preferences.
QuoteFloat updates it as you change settings, edit quotes, or move the widget.
Back up this file to carry your collection to another installation.

## Use QuoteFloat

- **Move the card:** left-click and drag it.
- **Open settings:** right-click the card.
- **Manage quotes:** use the Quotes tab to add, update, delete, or select a
  saved quote. The final quote cannot be deleted.
- **Change appearance and rotation:** use the Appearance tab.
- **Exit:** focus the widget and press Escape.

The widget is not configured to stay on top, so normal application windows can
cover it.

## Run from source

For development, install Python 3.10 or later, then run these commands from the
project folder in PowerShell:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python main.py
```

Run the automated tests with:

```powershell
python -m unittest discover -s tests -v
```

To build the Windows executable yourself, install the build dependencies and
run the batch file:

```powershell
python -m pip install -r requirements-build.txt
.\build_windows.bat
```

The build output is `dist\QuoteFloat`. Rebuilding preserves an existing
`dist\QuoteFloat\settings.json`.

## Settings recovery

If `settings.json` cannot be read, QuoteFloat starts with defaults and warns
you without immediately changing the file. Before a later save replaces an
invalid settings file, it keeps a recovery copy named `settings.json.corrupt`
(with a numeric suffix if that name already exists).

## Release information

- **Version:** 1.0.0
- **Platform:** Windows x64
- **Runtime:** included in the release bundle; no separate Python install is
  required.

## License

No license has been selected for this project yet. A license should be added
before granting public rights to use, modify, or redistribute the source.
The Windows bundle includes PySide6/Qt third-party runtime components; review
the bundled [third-party notice](THIRD_PARTY_NOTICES.txt) and applicable Qt
redistribution terms before publishing the binary.
