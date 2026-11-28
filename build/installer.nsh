; Existing installations can retain the icon cached against the executable.
; Give both shortcuts a dedicated icon location, including during upgrades.
!macro refreshArchiveShortcut link
  ${If} ${FileExists} "${link}"
    CreateShortCut "${link}" "$appExe" "" "$INSTDIR\resources\arquivo-pasta.ico" 0 "" "" "${APP_DESCRIPTION}"
    WinShell::SetLnkAUMI "${link}" "${APP_ID}"
    System::Call 'shell32::SHChangeNotify(i 0x2000, i 0x5, w "${link}", p 0)'
  ${EndIf}
!macroend

!macro customInstall
  !insertmacro refreshArchiveShortcut "$newDesktopLink"
  !insertmacro refreshArchiveShortcut "$newStartMenuLink"
!macroend
