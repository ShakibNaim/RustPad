; Rustpad v0.2.0 NSIS installer hooks (current-user HKCU — zero elevation required).
; Delegates registration and ownership-safe cleanup to the Rustpad binary itself so
; installer hooks and Settings -> Windows Integration Diagnostics share one single
; source of truth (canonical 25+ format catalog + versioned crash-safe ledger).

!macro NSIS_HOOK_POSTINSTALL
  DetailPrint "Registering Rustpad Windows 11 integration..."
  ExecWait '"$INSTDIR\rustpad.exe" --register-installer' $0
  ${If} $0 != 0
    DetailPrint "Note: shell registration returned code $0; you can run Repair inside Settings -> Windows Integration."
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DetailPrint "Removing installer-owned Rustpad Windows 11 integration..."
  IfFileExists "$INSTDIR\rustpad.exe" 0 +2
    ExecWait '"$INSTDIR\rustpad.exe" --unregister-installer' $0
!macroend
