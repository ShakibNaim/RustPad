; Rustpad Per-User NSIS Installer Script (Zero UAC Elevation Required)
; - Unified branding: Rustpad (varies strictly by version/tag)
; - Detects any existing Rustpad installation (including older pre-rename builds)
; - Presents Reinstall / Uninstall / Cancel + Keep/Erase user data choice
; - Offers tick-box options for Start Menu shortcut, Desktop shortcut, and Explorer integration
; - Checks for running processes before uninstalling or replacing files
; - Runs existing uninstallers synchronously (_?=) so upgrades & downgrades never race
; - Delegates Windows 11 shell integration to rustpad.exe (--register-installer / --unregister-installer)

Unicode True

!ifndef VERSION
  !define VERSION "0.2.2"
!endif
!ifndef OUTFILE
  !define OUTFILE "Rustpad_${VERSION}_x64-setup.exe"
!endif
!ifndef EXEPATH
  !define EXEPATH "..\target\x86_64-pc-windows-msvc\release\rustpad.exe"
!endif

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "FileFunc.nsh"
!include "WinMessages.nsh"

!insertmacro GetParent

Name "Rustpad"
Caption "Rustpad ${VERSION} Setup"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Rustpad"
InstallDirRegKey HKCU "Software\Rustpad\Installer" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUnInstDetails show

BrandingText "Rustpad v${VERSION} | Naibur Shakib"

!define MUI_ICON "..\..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\..\src-tauri\icons\icon.ico"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "..\..\src-tauri\nsis\header.bmp"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_WELCOMEFINISHPAGE_BITMAP "..\..\src-tauri\nsis\sidebar.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "..\..\src-tauri\nsis\sidebar.bmp"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\rustpad.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Rustpad"

; ─── Variables ───────────────────────────────────────────────────────────────
Var HasCurrent
Var CurrentUninst
Var CurrentDir
Var CurrentVer

Var HasOlder
Var OlderUninst
Var OlderDir
Var OlderVer

Var DetectedSummary
Var MaintAction ; "reinstall" | "uninstall" | "cancel"
Var KeepData    ; "1" | "0"

Var MaintDialog
Var RadioReinstall
Var RadioUninstall
Var RadioCancel
Var CheckKeepData

Var UnDialog
Var UnCheckEraseData
Var UnEraseData ; "1" | "0"

; ─── Helper Macros & Functions ───────────────────────────────────────────────
!macro _TrimQuotes Input Output
  Push `${Input}`
  Call TrimQuotes
  Pop ${Output}
!macroend
!define TrimQuotes `!insertmacro _TrimQuotes`

Function TrimQuotes
  Exch $R0
  Push $R1

  StrCpy $R1 $R0 1
  StrCmp $R1 '"' 0 +2
    StrCpy $R0 $R0 "" 1

  StrCpy $R1 $R0 1 -1
  StrCmp $R1 '"' 0 +2
    StrCpy $R0 $R0 -1

  Pop $R1
  Exch $R0
FunctionEnd

Function EnsureExeClosed
  Exch $R0 ; exe image name (e.g. rustpad.exe)
  Push $R1

  loop:
    nsExec::ExecToStack `cmd.exe /S /C "tasklist /FI "IMAGENAME eq $R0" /NH 2>NUL | find /I "$R0" >NUL"`
    Pop $R1 ; exit code: 0 if running
    Pop $0  ; discard stdout

    ${If} $R1 == 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$R0 is currently running.$\n$\nPlease close it and click Retry to continue, or Cancel to abort." /SD IDCANCEL IDRETRY loop
      Abort
    ${EndIf}

  Pop $R1
  Pop $R0
FunctionEnd

Function EraseUserDataIfRequested
  ${If} $KeepData == "1"
    DetailPrint "Keeping saved tabs, session recovery, and settings."
    Return
  ${EndIf}

  ${If} $HasCurrent == "1"
    DetailPrint "Removing Rustpad user data..."
    RMDir /r "$LOCALAPPDATA\Rustpad"
    RMDir /r "$LOCALAPPDATA\dev.rustpad.editor"
    RMDir /r "$APPDATA\dev.rustpad.editor"
  ${EndIf}

  ${If} $HasOlder == "1"
    DetailPrint "Removing previous Rustpad user data..."
    RMDir /r "$LOCALAPPDATA\RustpadNative"
  ${EndIf}
FunctionEnd

Function RunDetectedUninstalls
  ${If} $HasCurrent == "1"
    Push "rustpad.exe"
    Call EnsureExeClosed

    DetailPrint "Uninstalling existing Rustpad ($CurrentVer)..."
    ExecWait '"$CurrentUninst" /S _?=$CurrentDir' $0
    ${If} $0 != 0
      DetailPrint "Note: existing Rustpad uninstaller exited with code $0."
    ${EndIf}
    Delete "$CurrentUninst"
    RMDir "$CurrentDir"
  ${EndIf}

  ${If} $HasOlder == "1"
    Push "rustpad-native.exe"
    Call EnsureExeClosed

    DetailPrint "Uninstalling previous Rustpad build ($OlderVer)..."
    ExecWait '"$OlderUninst" /S _?=$OlderDir' $0
    ${If} $0 != 0
      DetailPrint "Note: previous uninstaller exited with code $0."
    ${EndIf}
    Delete "$OlderUninst"
    RMDir "$OlderDir"
  ${EndIf}

  Call EraseUserDataIfRequested
FunctionEnd

; ─── Detect Existing Installations on Startup ────────────────────────────────
Function .onInit
  StrCpy $HasCurrent "0"
  StrCpy $HasOlder "0"
  StrCpy $CurrentUninst ""
  StrCpy $CurrentDir ""
  StrCpy $CurrentVer "installed"
  StrCpy $OlderUninst ""
  StrCpy $OlderDir ""
  StrCpy $OlderVer "installed"
  StrCpy $DetectedSummary ""
  StrCpy $MaintAction "reinstall"
  StrCpy $KeepData "1"

  ; 1. Detect existing Rustpad installation (v0.1.0 / v0.2.0 / v0.2.1+)
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "UninstallString"
  ${If} $0 != ""
    ${TrimQuotes} $0 $CurrentUninst
    ${If} ${FileExists} "$CurrentUninst"
      StrCpy $HasCurrent "1"
      ReadRegStr $CurrentVer HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "DisplayVersion"
      ${If} $CurrentVer == ""
        StrCpy $CurrentVer "installed"
      ${EndIf}
      ReadRegStr $CurrentDir HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "InstallLocation"
      ${If} $CurrentDir == ""
        ${GetParent} "$CurrentUninst" $CurrentDir
      ${EndIf}
      StrCpy $DetectedSummary "Rustpad $CurrentVer"
    ${EndIf}
  ${EndIf}

  ; 2. Detect older pre-rename Rustpad build so users never end up with duplicates
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "UninstallString"
  ${If} $0 != ""
    ${TrimQuotes} $0 $OlderUninst
    ${If} ${FileExists} "$OlderUninst"
      StrCpy $HasOlder "1"
      ReadRegStr $OlderVer HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "DisplayVersion"
      ${If} $OlderVer == ""
        StrCpy $OlderVer "older"
      ${EndIf}
      ReadRegStr $OlderDir HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustpadNative" "InstallLocation"
      ${If} $OlderDir == ""
        ${GetParent} "$OlderUninst" $OlderDir
      ${EndIf}
      ${If} $DetectedSummary == ""
        StrCpy $DetectedSummary "Rustpad $OlderVer (previous build)"
      ${Else}
        StrCpy $DetectedSummary "$DetectedSummary$\r$\nRustpad $OlderVer (previous build)"
      ${EndIf}
    ${EndIf}
  ${EndIf}
FunctionEnd

; ─── Custom Maintenance Page (Shown When Any Existing Version Is Found) ──────
Function MaintPage_Create
  ${If} $HasCurrent != "1"
  ${AndIf} $HasOlder != "1"
    Abort
  ${EndIf}

  !insertmacro MUI_HEADER_TEXT "Existing Installation Detected" "Choose how to handle your installed version of Rustpad."

  nsDialogs::Create 1018
  Pop $MaintDialog
  ${If} $MaintDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0u 0u 100% 34u "The following version(s) were found on this PC:$\r$\n$DetectedSummary"
  Pop $0

  ${NSD_CreateRadioButton} 8u 38u 95% 14u "Reinstall - uninstall existing version first, then install v${VERSION}"
  Pop $RadioReinstall
  ${NSD_AddStyle} $RadioReinstall ${WS_GROUP}

  ${NSD_CreateRadioButton} 8u 56u 95% 14u "Uninstall - remove the existing installation and exit"
  Pop $RadioUninstall

  ${NSD_CreateRadioButton} 8u 74u 95% 14u "Cancel - exit Setup without making any changes"
  Pop $RadioCancel

  ${NSD_SetState} $RadioReinstall ${BST_CHECKED}

  ${NSD_CreateCheckbox} 8u 102u 95% 16u "Keep saved tabs, session recovery, and settings (recommended)"
  Pop $CheckKeepData
  ${NSD_AddStyle} $CheckKeepData ${WS_GROUP}
  ${NSD_SetState} $CheckKeepData ${BST_CHECKED}

  ${NSD_CreateLabel} 8u 122u 95% 22u "Unchecking the box above will erase local session files and settings for the uninstalled version(s)."
  Pop $0

  nsDialogs::Show
FunctionEnd

Function MaintPage_Leave
  ${NSD_GetState} $CheckKeepData $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $KeepData "1"
  ${Else}
    StrCpy $KeepData "0"
  ${EndIf}

  ${NSD_GetState} $RadioCancel $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $MaintAction "cancel"
    Quit
  ${EndIf}

  ${NSD_GetState} $RadioUninstall $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $MaintAction "uninstall"
    Call RunDetectedUninstalls
    MessageBox MB_ICONINFORMATION|MB_OK "Uninstall complete. You can close this window."
    Quit
  ${EndIf}

  StrCpy $MaintAction "reinstall"
FunctionEnd

; ─── Standalone Uninstaller Options Page ─────────────────────────────────────
Function un.onInit
  StrCpy $UnEraseData "0"
FunctionEnd

Function un.EnsureExeClosed
  Exch $R0 ; exe image name (e.g. rustpad.exe)
  Push $R1

  loop:
    nsExec::ExecToStack `cmd.exe /S /C "tasklist /FI "IMAGENAME eq $R0" /NH 2>NUL | find /I "$R0" >NUL"`
    Pop $R1 ; exit code: 0 if running
    Pop $0  ; discard stdout

    ${If} $R1 == 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$R0 is currently running.$\n$\nPlease close it and click Retry to continue, or Cancel to abort." /SD IDCANCEL IDRETRY loop
      Abort
    ${EndIf}

  Pop $R1
  Pop $R0
FunctionEnd

Function un.OptionsPage_Create
  !insertmacro MUI_HEADER_TEXT "User Data Options" "Choose whether to keep or erase your saved Rustpad data."

  nsDialogs::Create 1018
  Pop $UnDialog
  ${If} $UnDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0u 0u 100% 34u "By default, your open tabs, session recovery snapshots, and preferences are kept safe in %LocalAppData%\Rustpad so reinstalling restores everything."
  Pop $0

  ${NSD_CreateCheckbox} 8u 44u 95% 16u "Erase saved tabs, session recovery, and settings"
  Pop $UnCheckEraseData
  ${NSD_SetState} $UnCheckEraseData ${BST_UNCHECKED}

  nsDialogs::Show
FunctionEnd

Function un.OptionsPage_Leave
  ${NSD_GetState} $UnCheckEraseData $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $UnEraseData "1"
  ${Else}
    StrCpy $UnEraseData "0"
  ${EndIf}
FunctionEnd

; ─── Wizard Pages ────────────────────────────────────────────────────────────
Page custom MaintPage_Create MaintPage_Leave
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
UninstPage custom un.OptionsPage_Create un.OptionsPage_Leave
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

; ─── Install Sections (Component Checkboxes) ─────────────────────────────────
Section "Rustpad (Required)" SecMain
  SectionIn RO

  ; Always uninstall any detected previous copy synchronously before installing
  ${If} $HasCurrent == "1"
  ${OrIf} $HasOlder == "1"
    Call RunDetectedUninstalls
  ${Else}
    Push "rustpad.exe"
    Call EnsureExeClosed
  ${EndIf}

  SetOutPath "$INSTDIR"

  File "/oname=rustpad.exe" "${EXEPATH}"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  WriteRegStr HKCU "Software\Rustpad\Installer" "InstallDir" "$INSTDIR"

  ; Per-user Add / Remove Programs registration
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "DisplayName" "Rustpad"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "Publisher" "Naibur Shakib"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "URLInfoAbout" "https://github.com/ShakibNaim/RustPad"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "DisplayIcon" "$INSTDIR\rustpad.exe,0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad" "NoRepair" 1
SectionEnd

Section "Start Menu shortcut" SecStartMenu
  CreateDirectory "$SMPROGRAMS\Rustpad"
  CreateShortcut "$SMPROGRAMS\Rustpad\Rustpad.lnk" "$INSTDIR\rustpad.exe" "" "$INSTDIR\rustpad.exe" 0
  CreateShortcut "$SMPROGRAMS\Rustpad\Uninstall Rustpad.lnk" "$INSTDIR\uninstall.exe"
SectionEnd

Section "Desktop shortcut" SecDesktop
  CreateShortcut "$DESKTOP\Rustpad.lnk" "$INSTDIR\rustpad.exe" "" "$INSTDIR\rustpad.exe" 0
SectionEnd

Section "Windows 11 Explorer integration" SecIntegration
  DetailPrint "Registering Rustpad Windows 11 integration..."
  ExecWait '"$INSTDIR\rustpad.exe" --register-installer' $0
  ${If} $0 != 0
    DetailPrint "Note: Windows integration hook returned code $0; you can run Repair inside Settings."
  ${EndIf}
SectionEnd

; ─── Component Descriptions ──────────────────────────────────────────────────
LangString DESC_SecMain ${LANG_ENGLISH} "Core Rustpad editor executable and uninstaller (required)."
LangString DESC_SecStartMenu ${LANG_ENGLISH} "Add Rustpad and Uninstall Rustpad shortcuts to the Start Menu."
LangString DESC_SecDesktop ${LANG_ENGLISH} "Create a Rustpad shortcut on your Desktop."
LangString DESC_SecIntegration ${LANG_ENGLISH} "Register 66 Open With file types, Default Apps, right-click 'Open with Rustpad', and New -> Text Document."

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} $(DESC_SecMain)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStartMenu} $(DESC_SecStartMenu)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} $(DESC_SecDesktop)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecIntegration} $(DESC_SecIntegration)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ─── Uninstall Section ───────────────────────────────────────────────────────
Section "Uninstall"
  Push "rustpad.exe"
  Call un.EnsureExeClosed

  DetailPrint "Removing installer-owned Rustpad Windows 11 integration..."
  ${If} ${FileExists} "$INSTDIR\rustpad.exe"
    ExecWait '"$INSTDIR\rustpad.exe" --unregister-installer' $0
  ${EndIf}

  Delete "$DESKTOP\Rustpad.lnk"
  Delete "$SMPROGRAMS\Rustpad\Rustpad.lnk"
  Delete "$SMPROGRAMS\Rustpad\Uninstall Rustpad.lnk"
  RMDir "$SMPROGRAMS\Rustpad"

  Delete "$INSTDIR\rustpad.exe"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rustpad"
  DeleteRegKey HKCU "Software\Rustpad\Installer"
  DeleteRegKey /ifempty HKCU "Software\Rustpad"

  ${If} $UnEraseData == "1"
    DetailPrint "Erasing saved tabs, session recovery, and settings..."
    RMDir /r "$LOCALAPPDATA\Rustpad"
  ${EndIf}
SectionEnd
