; Extra NSIS steps for the TornaWind installer (included by electron-builder).
!include "FileFunc.nsh"

; After an in-app update ("Restart and update" passes --force-run), reopen
; TornaWind once the new files are in place.
!macro customInstall
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--force-run" $R1
  ${IfNot} ${Errors}
    Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  ${EndIf}
!macroend
