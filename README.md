# Plasma Desktop Manager for Windows

**Version 1.1 | KDE Plasma-inspired virtual desktop navigation**

A lightweight Python utility that arranges the first four native Windows virtual desktops into a logical 2 x 2 workspace grid. Switch workspaces with directional keyboard shortcuts and see your active workspace in a small system tray icon. No floating pager or separate taskbar application window is required.

## Features

- Four-workspace directional navigation without wrapping at the edges.
- Dynamic four-square system tray icon: blue indicates the active managed desktop, gray indicates an existing desktop, and dark gray indicates a missing desktop.
- Right-click menu for direct desktop switching and creating missing desktops.
- Global exit shortcut: Win + Shift + Esc.
- Native Windows desktop creation and removal shortcuts remain available.
- Background operation without a console window when launched with Python's windowless launcher.
- Duplicate-instance prevention.
- Optional automatic startup at Windows sign-in.

## Workspace layout

```text
+-----------+-----------+
| Desktop 1 | Desktop 2 |
+-----------+-----------+
| Desktop 3 | Desktop 4 |
+-----------+-----------+
```

For example, from Desktop 1, moving right selects Desktop 2 and moving down selects Desktop 3. Moving beyond an edge does nothing.

## Requirements

- Windows 10 or Windows 11 with native virtual desktop support. Compatibility depends on the Windows build and the installed pyvda version.
- Python 3.10 or newer recommended, with pip and the Windows Python launcher (`py`). This is a recommended baseline, not a verified minimum.
- Internet access for the initial dependency installation.
- Python packages: `pyvda` (virtual desktop access), `pystray` (system tray integration), and `Pillow` (icon rendering).
- A signed-in interactive Windows desktop session. Administrator privileges are normally unnecessary.

The program uses standard Python modules and native Windows APIs for its keyboard hook. No separate KDE installation is required.

## Project files

```text
PlasmaDesktopManager/
  plasma_desktops.pyw   Main application
  install_plasma.bat    Dependency installer and launcher
  README.md             Documentation
```

## Installation

1. Install Python from https://www.python.org/downloads/windows/ if needed. Include pip and the Python launcher.
2. Save the project files together in a permanent folder, for example `%LOCALAPPDATA%\PlasmaDesktopManager`.
3. Exit any older version of this utility, including the optional floating pager, before launching this version.
4. Double-click `install_plasma.bat` to install dependencies and launch the application.
5. Look for the four-square icon in the system tray near the clock (possibly inside the hidden icons menu).
6. Right-click the icon and choose **Create missing desktops (up to 4)** to complete the workspace grid.

### Manual installation and launch

Open PowerShell in the project folder and run:

```powershell
py --version
py -m pip install pyvda pystray pillow
pyw .\plasma_desktops.pyw
```

After installation, double-click `plasma_desktops.pyw` whenever you want to start the application. You do not need to run the installer again for normal use.

## Optional: Build a standalone Window Manager.exe

When launched as a Python script, the utility may appear as Python or `pythonw.exe` in Task Manager. Building a Windows executable gives it a recognizable process filename, `Window Manager.exe`, and bundles Python and the required packages so users do not need a separate Python installation.

Build the executable on Windows. Open PowerShell in the project folder and run:

```powershell
py -m pip install pyvda pystray pillow pyinstaller
py -m PyInstaller --onefile --windowed --name "Window Manager" plasma_desktops.pyw
```

The executable will be created at `dist\Window Manager.exe`. Exit the existing Python version before double-clicking the executable. Test the tray icon, desktop navigation, and Win + Shift + Esc exit shortcut.

- `--onefile` bundles the application into one executable.
- `--windowed` prevents a console window from appearing.
- `--name` sets the executable filename.

Task Manager's Details tab should show `Window Manager.exe`; the friendly name in the Processes tab can depend on Windows executable metadata. The default build does not add a custom executable icon or change the internal tray name. To use a custom icon, supply your own `window_manager.ico` file and add `--icon window_manager.ico` to the build command. A custom Windows version resource can also be supplied with `--version-file` to set the file description and product name.

The executable build is optional and does not change the source code or keyboard shortcuts. PyInstaller is only needed on the build computer. The executable has not been built or runtime-tested here; test it on the intended Windows version before distributing it.

### Start the executable automatically

Move `Window Manager.exe` to a permanent folder, create a shortcut to it, and place the shortcut in `shell:startup` (Win + R). Remove the old Python script shortcut from that folder to avoid launching both versions. Sign out and sign back in to test. To disable startup, delete the executable's shortcut from the Startup folder.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl + Win + Left Arrow | Move left |
| Ctrl + Win + Right Arrow | Move right |
| Ctrl + Win + Up Arrow | Move up |
| Ctrl + Win + Down Arrow | Move down |
| Win + Shift + Esc | Exit Plasma Desktop Manager |
| Ctrl + Win + D | Create a native Windows virtual desktop |
| Ctrl + Win + F4 | Close the current native Windows virtual desktop |
| Win + Tab | Open Windows Task View |

The last three shortcuts are built into Windows, not implemented by this utility. The program intercepts the four directional shortcuts and the exit shortcut while running.

## System tray controls

Right-click the four-square icon to access Desktop 1 through Desktop 4, **Create missing desktops (up to 4)**, and **Exit**. Selecting a missing desktop does nothing until it exists. Hover over the icon to see the current desktop number and total desktop count.

To keep the icon visible, drag it from the hidden icons menu onto the system tray, or enable it in Windows taskbar settings under system tray icons (the wording varies by Windows version).

## Start automatically with Windows

Use the current user's Startup folder; a Windows service is not needed.

1. Keep `plasma_desktops.pyw` in its permanent location.
2. Right-click the file and choose **Create shortcut** (on Windows 11, this may be under **Show more options**).
3. Press Win + R, enter `shell:startup`, and press Enter.
4. Move the shortcut into the Startup folder. Do not move the original script or the installer there.
5. Sign out and sign back in to test automatic startup.

If the script shortcut does not launch correctly, create a shortcut targeting the full path to `pythonw.exe` followed by the quoted full path to `plasma_desktops.pyw`. Use the same Python installation where the dependencies were installed.

The application starts after you sign in, not before the Windows login screen. To disable automatic startup, delete its shortcut from `shell:startup`. This does not uninstall the application or stop a currently running instance.

## Exit or uninstall

Press **Win + Shift + Esc**, or right-click the tray icon and select **Exit**. This stops the utility and restores normal Windows keyboard behavior without deleting desktops or closing your applications. If startup is enabled, it will launch again at your next sign-in.

To uninstall, exit the program, remove its Startup shortcut, and delete the project folder. Leave shared Python dependencies installed if other programs use them.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| Python or `py` is not recognized | Install Python with the Windows launcher, then reopen the terminal. |
| Missing module error | Run `py -m pip install pyvda pystray pillow`. |
| No tray icon | Check hidden icons; verify the program is running. |
| Up/down navigation does not work | Create missing desktops using the tray menu. |
| Shortcuts conflict | Exit other virtual desktop utilities or older versions of this program. |
| Virtual desktop API error | Try `py -m pip install --upgrade pyvda`; compatibility can vary with Windows updates. |
| Program exits immediately | Run the diagnostic command below to see startup errors. |

```powershell
py .\plasma_desktops.pyw
```

If the exit shortcut and tray menu are unresponsive, open Task Manager (Ctrl + Shift + Esc), go to Details, and end `Window Manager.exe` if using the executable. If using the Python script, enable the Command line column and end only the Python process running this script.

## Limitations and privacy

- The utility manages only the first four desktops; it does not impose a system-wide limit or delete extra desktops. Directional navigation from desktop 5 or higher returns to Desktop 1.
- The grid is logical, not a modification of the native Windows Task View layout.
- The icon is a system tray indicator, not a floating KDE pager or a regular taskbar button.
- The program uses a global keyboard hook to recognize shortcuts. The source does not implement keystroke logging, telemetry, or network communication. Dependency installation may require internet access.
- The virtual desktop integration relies on Windows-specific APIs through pyvda, which may be affected by Windows updates.
- Windows runtime compatibility and performance have not been independently verified across Windows builds. Test the shortcuts and exit behavior before enabling startup.

## Credits and license

Inspired by KDE Plasma's workspace navigation. This is an independent utility and is not affiliated with KDE or Microsoft. Built with Python, pyvda, pystray, and Pillow.

No project license has been selected yet. The project owner should choose and include a LICENSE file before publishing for reuse or redistribution.
