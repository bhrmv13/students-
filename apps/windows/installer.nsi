; Installs for the signed-in person only, so Windows does not ask for an administrator.
Unicode true
!include MUI2.nsh
!define NAME "Students' BMU"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\StudentsBMU"
Name "${NAME}"
OutFile "..\..\downloads\students-bmu-setup.exe"
InstallDir "$LOCALAPPDATA\Programs\StudentsBMU"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "1.0.0.0"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey FileDescription "${NAME} installer"
VIAddVersionKey FileVersion "1.0.0"
VIAddVersionKey LegalCopyright ""
!define MUI_ICON "StudentsBMU\app.ico"
!define MUI_UNICON "StudentsBMU\app.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\StudentsBMU.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro WaitUntilClosed
  again:
  IfFileExists "$INSTDIR\StudentsBMU.exe" 0 closed
  ClearErrors
  FileOpen $0 "$INSTDIR\StudentsBMU.exe" a
  IfErrors 0 free
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Close ${NAME} first, then press Retry." /SD IDCANCEL IDRETRY again
  Abort
  free:
  FileClose $0
  closed:
!macroend

Section
  !insertmacro WaitUntilClosed
  SetOutPath "$INSTDIR"
  File /r /x *.Wpf.dll "StudentsBMU\bin\Release\net48\*.*"
  File "WebView2-LICENSE.txt"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\StudentsBMU.exe"
  CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\StudentsBMU.exe"
  WriteRegStr HKCU "${KEY}" DisplayName "${NAME}"
  WriteRegStr HKCU "${KEY}" DisplayVersion "1.0.0"
  WriteRegStr HKCU "${KEY}" DisplayIcon "$INSTDIR\StudentsBMU.exe"
  WriteRegStr HKCU "${KEY}" UninstallString '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${KEY}" QuietUninstallString '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" NoModify 1
  WriteRegDWORD HKCU "${KEY}" NoRepair 1
SectionEnd

Section Uninstall
  !insertmacro WaitUntilClosed
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  RMDir /r "$LOCALAPPDATA\Programs\StudentsBMU"
  ; what the app kept, the sign-in included
  RMDir /r "$LOCALAPPDATA\StudentsBMU"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
