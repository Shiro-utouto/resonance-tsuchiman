; 消す時は「パソコンと一緒に始める」の登録も消す。更新の時は残す
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.kataribe.souba.pc"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "app.kataribe.souba.pc"
  ${endIf}
!macroend
