#define MyAppName "Xinema"
#ifndef AppVersion
  #define AppVersion "33.0.0"
#endif
#define MyAppPublisher "Xinema"
#define MyAppExeName "Xinema-pc.exe"

[Setup]
AppId={{A8C1E7D2-7B9A-4B63-92D4-31E4A3300001}
AppName={#MyAppName}
AppVersion={#AppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\Xinema
DefaultGroupName=Xinema
DisableProgramGroupPage=yes
OutputDir=.
OutputBaseFilename=Xinema-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=Xinema
ArchitecturesInstallIn64BitMode=x64
PrivilegesRequired=admin
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: checkedonce

[Files]
Source: "Xinema-pc.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\Xinema"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\Xinema"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon


[Code]
// Removes the previously installed Xinema before the new files are copied.
// Saved titles and watch history are in %LOCALAPPDATA%\Xinema and are not touched.
const
  UninstKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{A8C1E7D2-7B9A-4B63-92D4-31E4A3300001}_is1';

function OldUninstaller(): String;
var
  S: String;
begin
  S := '';
  if not RegQueryStringValue(HKLM, UninstKey, 'UninstallString', S) then
    RegQueryStringValue(HKCU, UninstKey, 'UninstallString', S);
  Result := RemoveQuotes(S);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Exe: String;
  Code, Tries: Integer;
begin
  Result := '';
  Exe := OldUninstaller();
  if (Exe = '') or not FileExists(Exe) then
    exit;
  // A running app would keep its .exe locked.
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM {#MyAppExeName}', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if not Exec(Exe, '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then
  begin
    Result := 'The older Xinema could not be removed. Uninstall it from Windows Settings, then run setup again.';
    exit;
  end;
  // The uninstaller finishes in a helper process, so wait until it is really gone.
  Tries := 0;
  while FileExists(Exe) and (Tries < 60) do
  begin
    Sleep(500);
    Tries := Tries + 1;
  end;
  if FileExists(Exe) then
    Result := 'The older Xinema is still being removed. Wait a moment, then run setup again.';
end;
