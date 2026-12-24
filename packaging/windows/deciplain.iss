; Deciplain per-user Windows installer (Inno Setup 6). Built by .github/workflows/release.yml:
;
;   iscc /DAppVersion=0.1.0-rc.4 /DBundleDir=C:\build\Deciplain /DOutputDir=C:\out ^
;        /DOutputName=Deciplain-0.1.0-rc.4-windows-x64-experimental-setup packaging\windows\deciplain.iss
;
; BundleDir is the folder made by packaging/windows/build_bundle.py (Deciplain + its own Python). No administrator
; rights: everything goes to %LOCALAPPDATA%\Programs\Deciplain. User data lives in %LOCALAPPDATA%\Deciplain and is kept
; by updates and by the uninstaller.

#ifndef AppVersion
  #error Pass /DAppVersion=<version>
#endif
#ifndef BundleDir
  #error Pass /DBundleDir=<folder made by build_bundle.py>
#endif
#ifndef AppNumVersion
  ; Four numbers for Windows file metadata: 0.1.0-rc.4 -> 0.1.0.4, a final 0.1.0 -> 0.1.0.1000 (set by the workflow).
  #define AppNumVersion "0.0.0.0"
#endif
#ifndef OutputDir
  #define OutputDir "."
#endif
#ifndef OutputName
  #define OutputName "Deciplain-" + AppVersion + "-windows-x64-experimental-setup"
#endif
#ifndef Publisher
  #define Publisher "The Deciplain authors"
#endif
#ifndef HomeURL
  #define HomeURL "https://deciplain.boussen.me"
#endif
#ifndef ReleasesURL
  #define ReleasesURL "https://github.com/Boussenme/deciplain/releases"
#endif

#define Launch "-I -X utf8 -m backend.orchestrator_launcher"
; The same id as APP_USER_MODEL_ID in window_windows.py: the window and the Start-menu entry share one taskbar button.
#define AppModelID "me.boussen.Deciplain"

[Setup]
AppId={{683B370F-900E-4D01-B580-B94D2084EDC7}
AppName=Deciplain
AppVersion={#AppVersion}
AppVerName=Deciplain {#AppVersion} (experimental)
AppPublisher={#Publisher}
AppPublisherURL={#HomeURL}
AppSupportURL={#HomeURL}/troubleshooting/
AppUpdatesURL={#ReleasesURL}
; File metadata (also required for code signing: product name = project name, one product version per build)
VersionInfoVersion={#AppNumVersion}
VersionInfoProductName=Deciplain
VersionInfoProductVersion={#AppNumVersion}
VersionInfoProductTextVersion={#AppVersion}
VersionInfoTextVersion={#AppVersion}
VersionInfoCompany={#Publisher}
VersionInfoDescription=Deciplain installer
VersionInfoCopyright=Copyright 2026 The Deciplain authors
DefaultDirName={localappdata}\Programs\Deciplain
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
SetupIconFile={#BundleDir}\Deciplain.ico
UninstallDisplayIcon={app}\Deciplain.ico
UninstallDisplayName=Deciplain (experimental)
LicenseFile={#BundleDir}\app\LICENSE
InfoBeforeFile=EXPERIMENTAL.txt
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
OutputDir={#OutputDir}
OutputBaseFilename={#OutputName}
CloseApplications=no

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"; Flags: unchecked

[InstallDelete]
; An update replaces the application files completely, so nothing from the previous version is left behind.
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\runtime"

[Files]
Source: "{#BundleDir}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{userprograms}\Deciplain"; Filename: "{app}\runtime\pythonw.exe"; Parameters: "{#Launch}"; WorkingDir: "{app}\app"; IconFilename: "{app}\Deciplain.ico"; Comment: "Open Deciplain"; AppUserModelID: "{#AppModelID}"
Name: "{userprograms}\Deciplain diagnostics"; Filename: "{cmd}"; Parameters: "/k """"{app}\runtime\python.exe"" -I -X utf8 -m backend.doctor"""; WorkingDir: "{app}\app"; IconFilename: "{app}\Deciplain.ico"; Comment: "Check what Deciplain needs on this computer (changes nothing)"
Name: "{userdesktop}\Deciplain"; Filename: "{app}\runtime\pythonw.exe"; Parameters: "{#Launch}"; WorkingDir: "{app}\app"; IconFilename: "{app}\Deciplain.ico"; AppUserModelID: "{#AppModelID}"; Tasks: desktopicon

[Run]
Filename: "{app}\runtime\pythonw.exe"; Parameters: "{#Launch}"; WorkingDir: "{app}\app"; Description: "Open Deciplain now"; Flags: postinstall nowait skipifsilent

[UninstallRun]
; Closes Deciplain's window, which runs from the files that are about to be removed.
Filename: "{app}\runtime\python.exe"; Parameters: "-I -m backend.orchestrator_launcher --close-window"; WorkingDir: "{app}\app"; Flags: runhidden waituntilterminated; RunOnceId: "CloseDeciplainWindow"
; Stops Deciplain's local server (never a project's background worker) before the files are removed.
Filename: "{app}\runtime\python.exe"; Parameters: "-I -m backend.orchestrator_launcher --stop"; WorkingDir: "{app}\app"; Flags: runhidden waituntilterminated; RunOnceId: "StopDeciplainServer"
; Removes sandbox profiles (AppContainers) that interrupted verification runs may have left behind.
Filename: "{app}\runtime\python.exe"; Parameters: "-I -m backend.platform_support.sandbox_windows --remove-profiles"; WorkingDir: "{app}\app"; Flags: runhidden waituntilterminated; RunOnceId: "RemoveDeciplainSandboxProfiles"

[UninstallDelete]
; Bytecode caches written while Deciplain ran. User data in %LOCALAPPDATA%\Deciplain is not touched.
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\runtime"

[Code]
procedure StopRunningServer();
var
  Python: String;
  ResultCode: Integer;
begin
  Python := ExpandConstant('{app}\runtime\python.exe');
  if FileExists(Python) then
  begin
    // Two calls: a version from before 0.1.0-rc.4 has no window of its own and does not know --close-window.
    Exec(Python, '-I -m backend.orchestrator_launcher --close-window', ExpandConstant('{app}\app'), SW_HIDE,
         ewWaitUntilTerminated, ResultCode);
    Exec(Python, '-I -m backend.orchestrator_launcher --stop', ExpandConstant('{app}\app'), SW_HIDE,
         ewWaitUntilTerminated, ResultCode);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunningServer();
  Result := '';
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent() then
    MsgBox('Deciplain was removed. Your projects, settings and history were kept in '
      + ExpandConstant('{localappdata}') + '\Deciplain, and your keys in Windows Credential Manager '
      + '(entries starting with luna-sol-orchestrator). Delete them yourself if you no longer need them.',
      mbInformation, MB_OK);
end;
