; Cinnabar Studio — NSIS Uninstaller Hooks
; Protects user novel folders on disk while offering clean removal of app settings & cache.

!macro NSIS_HOOK_POSTUNINSTALL
  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION \
      "Do you also want to remove Cinnabar Studio app settings, recent project list, cache, and demo sandbox data?$\r$\n$\r$\n(Your actual novel folders on disk will NOT be deleted.)" \
      /SD IDNO IDNO _cinnabar_keep_userdata
      RMDir /r "$LOCALAPPDATA\com.cinnabar.studio"
      RMDir /r "$APPDATA\com.cinnabar.studio"
    _cinnabar_keep_userdata:
  ${EndIf}
!macroend
