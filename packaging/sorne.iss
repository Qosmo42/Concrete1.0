; Inno Setup script for the Sorne Windows installer (per-user, no admin rights needed).
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
[Setup]
AppName=Sorne
AppVersion={#AppVersion}
AppPublisher=Sorne
AppId={{6F5D2C54-3B7E-4C7E-9D55-5B7D0E7A1C11}
DefaultDirName={localappdata}\Programs\Sorne
DefaultGroupName=Sorne
PrivilegesRequired=lowest
OutputDir=..\dist-installer
OutputBaseFilename=Sorne-Setup-x64
SetupIconFile=..\app\sorne.ico
UninstallDisplayIcon={app}\Sorne.exe
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
DisableProgramGroupPage=yes
[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; Flags: checkedonce
Name: "startup"; Description: "Start the Sorne background service when I sign in (needed for phone access)"; Flags: unchecked
[Files]
Source: "..\dist\Sorne\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
[Icons]
Name: "{autoprograms}\Sorne"; Filename: "{app}\Sorne.exe"
Name: "{autoprograms}\Stop Sorne background service"; Filename: "{app}\Sorne.exe"; Parameters: "--stop"
Name: "{autodesktop}\Sorne"; Filename: "{app}\Sorne.exe"; Tasks: desktopicon
Name: "{userstartup}\Sorne service"; Filename: "{app}\Sorne.exe"; Parameters: "--serve"; Tasks: startup
[Run]
Filename: "{app}\Sorne.exe"; Description: "Launch Sorne"; Flags: nowait postinstall skipifsilent
[UninstallRun]
Filename: "{app}\Sorne.exe"; Parameters: "--stop"; Flags: runhidden; RunOnceId: "StopSorne"
