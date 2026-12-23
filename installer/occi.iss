; Inno Setup Script for OCCI (Offline Conversation Copilot)
; Builds a standalone Windows 64-bit offline installer from dist\OCCI\
; Pass /DMyAppVersion=X.Y.Z on the ISCC command line to inject the version from pyproject.toml.

#define MyAppName "OCCI (Offline Conversation Copilot)"
#define MyAppShortName "OCCI"
#ifndef MyAppVersion
  #define MyAppVersion "0.2.0"
#endif
#define MyAppExeName "OCCI.exe"
#define FirewallRuleName "OCCI Offline Outbound Block"

[Setup]
AppId={{C4D72A90-9F42-4B94-9E0E-4B18E2F4C101}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher=OCCI Project
DefaultDirName={autopf}\{#MyAppShortName}
DefaultGroupName={#MyAppShortName}
AllowNoIcons=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
OutputDir=..\dist\installer
OutputBaseFilename=OCCI-Setup-{#MyAppVersion}-win64
Compression=lzma2/normal
SolidCompression=no
WizardStyle=modern
DisableProgramGroupPage=yes
; Optional Authenticode signing: pass /DSignToolName=occi_cert to ISCC once configured
#ifdef SignToolName
SignTool={#SignToolName}
SignedUninstaller=yes
#endif

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
; One-folder PyInstaller output including bundled Python, MSVC DLLs, models, packs, prompts, and config
Source: "..\dist\OCCI\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppShortName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\{cm:UninstallProgram,{#MyAppShortName}}"; Filename: "{uninstallexe}"
Name: "{commondesktop}\{#MyAppShortName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
; Enforce OS-level outbound network block on OCCI.exe as defense-in-depth alongside offline_guard.py
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#FirewallRuleName}"" dir=out action=block program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; StatusMsg: "Adding Windows Firewall outbound block rule for OCCI..."; Flags: runhidden waituntilterminated
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#FirewallRuleName}"" program=""{app}\{#MyAppExeName}"""; RunOnceId: "RemoveOCCIFirewallRule"; Flags: runhidden waituntilterminated
