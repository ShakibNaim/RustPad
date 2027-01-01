; Rustpad Native Per-User NSIS Installer Script (Zero UAC Elevation Required)
; Uses the exact Graphite Mica Dark artwork and delegates Windows 11 shell integration
; cleanly to rustpad-native.exe (--register-installer / --unregister-installer).

Unicode True

!ifndef VERSION
  !define VERSION "0.2.1"
!endif
!ifndef OUTFILE
  !define OUTFILE "RustpadNative_${VERSION}_x64-setup.exe"
!endif
!ifndef EXEPATH
  !define EXEPATH "..\target\x86_64-pc-windows-msvc\release\rustpad-native.exe"
!endif

!include "MUI2.nsh"
!include "LogicLib.nsh"

Name "Rustpad Native"
Caption "Rustpad Native ${VERSION} Setup"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\RustpadNative"
InstallDirRegKey HKCU "Software\RustpadNative\Installer" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUnInstDetails show

BrandingText "Rustpad Native v${VERSION} · Naibur Shakib"

!define MUI_ICON "..\..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\..\src-tauri\icons\icon.ico"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "..\..\src-tauri\nsis\header.bmp"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_WELCOMEFINISHPAGE_BITMAP "..\..\src-tauri\nsis\sidebar.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "..\..\src-tauri\nsis\sidebar.bmp"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\rustpad-native.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Rustpad Native"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Rustpad Native (Required)" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"

  File "/oname=rustpad-native.exe" "${EXEPATH}"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  WriteRegStr HKCU "Software\RustpadNative\Installer" "InstallDir" "$INSTDIR"

  CreateDirectory "$SMPROGRAMS\Rustpad Native"
  CreateShortcut "$SMPROGRAMS\Rustpad Native\Rustpad Native.lnk" "$INSTDIR\rustpad-native.exe" "" "$INSTDIR\rustpad-native.exe" 0
  CreateShortcut "$SMPROGRAMS\Rustpad Native\Uninstall Rustpad Native.lnk" "$INSTDIR\uninstall.exe"

  ; Per-user Add / Remove Programs registration
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "DisplayName" "Rustpad Native"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "Publisher" "Naibur Shakib"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "URLInfoAbout" "https://github.com/ShakibNaim/RustPad"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "DisplayIcon" "$INSTDIR\rustpad-native.exe,0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "NoRepair" 1

  DetailPrint "Registering Rustpad Native Windows 11 integration..."
  ExecWait '"$INSTDIR\rustpad-native.exe" --register-installer' $0
  ${If} $0 != 0
    DetailPrint "Note: Windows integration hook returned code $0; you can run Repair inside Settings."
  ${EndIf}
SectionEnd

Section "Uninstall"
  DetailPrint "Removing installer-owned Rustpad Native Windows 11 integration..."
  ${If} ${FileExists} "$INSTDIR\rustpad-native.exe"
    ExecWait '"$INSTDIR\rustpad-native.exe" --unregister-installer' $0
  ${EndIf}

  Delete "$SMPROGRAMS\Rustpad Native\Rustpad Native.lnk"
  Delete "$SMPROGRAMS\Rustpad Native\Uninstall Rustpad Native.lnk"
  RMDir "$SMPROGRAMS\Rustpad Native"

  Delete "$INSTDIR\rustpad-native.exe"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative"
  DeleteRegKey HKCU "Software\RustpadNative\Installer"
SectionEnd
