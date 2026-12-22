; GlanceBar 1.0.3 per-user installer. GPL-3.0-or-later.
; Build with Inno Setup 6.7.3. Supply PayloadDir containing the extracted Windows ZIP.
#ifndef PayloadDir
  #define PayloadDir "..\build\payload"
#endif
#define AppVersion "1.0.3"
#define Site "https://github.com/sunday1516/GlanceBar"

[Setup]
AppId={{36C2A2CA-1679-4CE3-8F85-45B31D0FC10A}
AppName=GlanceBar
AppVersion={#AppVersion}
AppVerName=GlanceBar {#AppVersion}
AppPublisher=GlanceBar
AppPublisherURL={#Site}
AppSupportURL={#Site}/issues
AppUpdatesURL={#Site}/releases
VersionInfoVersion={#AppVersion}.0
VersionInfoProductName=GlanceBar
VersionInfoDescription=余光 · GlanceBar Setup
DefaultDirName={localappdata}\Programs\GlanceBar
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=modern
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
DisableFinishedPage=yes
ShowLanguageDialog=no
LanguageDetectionMethod=uilanguage
CloseApplications=no
RestartApplications=no
SetupMutex=GlanceBarSetup-36C2A2CA
SetupIconFile=..\res\glance.ico
UninstallDisplayIcon={app}\GlanceBar.exe
UninstallDisplayName=余光 · GlanceBar
OutputDir=..\dist
OutputBaseFilename=GlanceBar-{#AppVersion}-Setup-x64
Compression=lzma2/max
SolidCompression=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "zh"; MessagesFile: "compiler:Default.isl"

[LangOptions]
zh.LanguageName=简体中文
zh.LanguageID=$0804
zh.LanguageCodePage=936

[Messages]
zh.SetupAppTitle=安装
zh.SetupWindowTitle=余光 · 安装 %1
zh.SetupAlreadyRunning=安装程序已在运行。
zh.UninstallAppTitle=卸载
zh.UninstallAppFullTitle=卸载 %1
zh.InformationTitle=提示
zh.ConfirmTitle=确认
zh.ErrorTitle=错误
zh.ExitSetupTitle=退出安装
zh.ExitSetupMessage=安装尚未完成，确定要退出吗？
zh.ButtonBack=上一步(&B)
zh.ButtonNext=下一步(&N)
zh.ButtonInstall=安装(&I)
zh.ButtonCancel=取消
zh.ButtonOK=确定
zh.ButtonYes=是(&Y)
zh.ButtonNo=否(&N)
zh.ButtonFinish=完成(&F)
zh.WizardPreparing=准备安装
zh.PreparingDesc=正在准备安装余光 · [name]。
zh.WizardInstalling=正在安装
zh.InstallingLabel=正在安装余光 · [name]，请稍候。
zh.StatusCreateDirs=正在创建目录…
zh.StatusExtractFiles=正在解压文件…
zh.StatusCreateIcons=正在创建快捷方式…
zh.StatusCreateRegistryEntries=正在保存设置…
zh.StatusSavingUninstall=正在保存卸载信息…
zh.StatusRunProgram=正在启动余光…
zh.StatusRollback=正在撤销更改…
zh.ConfirmUninstall=确定卸载 %1 吗？个人设置与电量历史将保留。
zh.UninstallStatusLabel=正在卸载 %1，请稍候。
zh.StatusUninstalling=正在卸载 %1…
zh.UninstalledAll=已卸载 %1。
zh.UninstalledMost=已卸载 %1。部分文件仍在使用，可稍后手动移除。
zh.UninstalledAndNeedsRestart=需要重新启动电脑才能完成 %1 的卸载。现在重启吗？
zh.ErrorExecutingProgram=无法运行以下文件。%n%1
zh.ErrorCreatingDir=无法创建目录“%1”
zh.ErrorCopying=复制文件失败。
zh.ErrorReplacingExistingFile=无法替换已有文件。
zh.AbortRetryIgnoreRetry=重试(&T)
zh.AbortRetryIgnoreIgnore=忽略并继续(&I)
zh.AbortRetryIgnoreCancel=取消安装
zh.WindowsVersionNotSupported=当前 Windows 版本不支持此程序。
zh.OnlyOnTheseArchitectures=此安装包需要以下处理器架构。%n%n%1

[CustomMessages]
en.Shortcut=GlanceBar
zh.Shortcut=余光 GlanceBar
en.CloseOther=Please exit the other copy of GlanceBar or BatteryHub, then try again.
zh.CloseOther=请先退出另一个目录中的余光或 BatteryHub，然后重试。
en.CloseFailed=Please exit GlanceBar from its taskbar menu and try again.
zh.CloseFailed=请从任务栏菜单退出余光，然后重试。
en.Downgrade=A newer GlanceBar version is installed. Replace it with version {#AppVersion}? Your settings and battery history will be kept.
zh.Downgrade=本机已有更高版本的余光。确定替换为 {#AppVersion} 吗？设置和电量历史会保留。

[Files]
Source: "{#PayloadDir}\GlanceBar.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#PayloadDir}\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#PayloadDir}\README-AI.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#PayloadDir}\PRIVACY.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#PayloadDir}\CREDITS.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#PayloadDir}\vendor\LICENSE.MIT"; DestDir: "{app}\vendor"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\{cm:Shortcut}"; Filename: "{app}\GlanceBar.exe"; WorkingDir: "{app}"

[Run]
Filename: "{app}\GlanceBar.exe"; WorkingDir: "{app}"; Flags: nowait skipifsilent

[Code]
const
  RunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';
  RunValue = 'WirelessBattery';

function GetWindowThreadProcessId(hWnd: HWND; var Pid: Cardinal): Cardinal;
  external 'GetWindowThreadProcessId@user32.dll stdcall';
function OpenProcess(Access: Cardinal; Inherit: Boolean; Pid: Cardinal): THandle;
  external 'OpenProcess@kernel32.dll stdcall';
function QueryFullProcessImageName(Process: THandle; Flags: Cardinal; Name: String; var Size: Cardinal): Boolean;
  external 'QueryFullProcessImageNameW@kernel32.dll stdcall';
function WaitForSingleObject(Process: THandle; Timeout: Cardinal): Cardinal;
  external 'WaitForSingleObject@kernel32.dll stdcall';
function CloseHandle(Handle: THandle): Boolean;
  external 'CloseHandle@kernel32.dll stdcall';

function InstalledExe: String;
begin
  Result := ExpandConstant('{app}\GlanceBar.exe');
end;

{ Portable copies and BatteryHub share the window class. Only close our target. }
function CloseInstalledCopy(Installing: Boolean): String;
var
  Window: HWND;
  Process: THandle;
  Pid, Size: Cardinal;
  Path: String;
begin
  Result := '';
  Window := FindWindowByClassName('WirelessBatteryWnd');
  if Window = 0 then Exit;
  if Installing and not WizardSilent then Result := CustomMessage('CloseOther');
  Pid := 0;
  GetWindowThreadProcessId(Window, Pid);
  if Pid = 0 then Exit;
  Process := OpenProcess($101000, False, Pid);
  if Process = 0 then Exit;
  try
    Size := 32768;
    SetLength(Path, Size);
    if not QueryFullProcessImageName(Process, 0, Path, Size) then Exit;
    SetLength(Path, Size);
    if CompareText(Path, InstalledExe) <> 0 then Exit;
    Result := CustomMessage('CloseFailed');
    if not PostMessage(Window, $0010, 0, 0) then Exit;
    if WaitForSingleObject(Process, 12000) = 0 then Result := '';
  finally
    CloseHandle(Process);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Existing: Int64;
begin
  Result := '';
  if GetPackedVersion(InstalledExe, Existing) then
    if ComparePackedVersion(Existing, PackVersionComponents(1, 0, 3, 0)) > 0 then
      if SuppressibleMsgBox(CustomMessage('Downgrade'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) <> IDYES then
      begin
        Result := CustomMessage('Downgrade');
        Exit;
      end;
  Result := CloseInstalledCopy(True);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Value: String;
begin
  if Step = usUninstall then
  begin
    CloseInstalledCopy(False);
    if RegQueryStringValue(HKCU, RunKey, RunValue, Value) then
      if (CompareText(Value, '"' + InstalledExe + '"') = 0) or
         (CompareText(Value, InstalledExe) = 0) then
        RegDeleteValue(HKCU, RunKey, RunValue);
  end;
end;
