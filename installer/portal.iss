[Setup]
AppName=Randicor Supplier Portal
AppVersion=1.0.1
DefaultDirName={localappdata}\Programs\RandicorSupplierPortal
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=RandicorSupplierPortalSetup
Compression=lzma2
SolidCompression=yes
[Files]
Source: "..\.output\*"; DestDir: "{app}\.output"; Flags: recursesubdirs
Source: "..\sample_data\*"; DestDir: "{app}\sample_data"; Flags: recursesubdirs
Source: "{#NodeExe}"; DestDir: "{app}"
Source: "start.ps1"; DestDir: "{app}"
[Icons]
Name: "{userprograms}\Randicor Supplier Portal"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\start.ps1"""
[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\start.ps1"""; Flags: postinstall nowait skipifsilent
[Code]
procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
 if (Step = usPostUninstall) and (not UninstallSilent) and (MsgBox('Remove saved portal accounts, settings and prices?',mbConfirmation,MB_YESNO)=IDYES) then
   DelTree(ExpandConstant('{userappdata}\RandicorSupplierPortal\Data'),True,True,True);
end;
