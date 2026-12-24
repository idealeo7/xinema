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

