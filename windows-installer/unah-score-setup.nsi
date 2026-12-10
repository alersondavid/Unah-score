; ============================================================================
; Asistente de Instalación Local (.exe) - UNAH Score
; Compatible con Windows 10 y Windows 11 (32-bit y 64-bit, sin admin)
; Sin scripts VBS ni archivos externos bloqueados por Windows Defender
; ============================================================================

Unicode True
SetCompressor /SOLID zlib

!ifndef APP_URL
  !define APP_URL "https://ais-pre-zsmzjhfi4oontdgzrjyh73-559643833209.us-west2.run.app"
!endif

!define APP_NAME "UNAH Score"
!define APP_VERSION "1.0.0"
!define APP_PUBLISHER "UNAH Score"
!define UNINSTALL_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\UNAHScore"

Name "${APP_NAME}"
OutFile "UNAH-Score-Setup-Windows-10-11.exe"
Icon "unah-score.ico"
UninstallIcon "unah-score.ico"
InstallDir "$LOCALAPPDATA\Programs\UNAHScore"
InstallDirRegKey HKCU "Software\UNAHScore" "InstallDir"
RequestExecutionLevel user
ManifestSupportedOS all
ManifestDPIAware true
ShowInstDetails show
ShowUninstDetails show

VIProductVersion "1.0.0.0"
VIFileVersion "1.0.0.0"
VIAddVersionKey /LANG=3082 "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=3082 "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey /LANG=3082 "FileDescription" "Asistente de Instalación UNAH Score (Windows 10 / 11)"
VIAddVersionKey /LANG=3082 "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=3082 "ProductVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=3082 "LegalCopyright" "UNAH Score - Control Académico UNAH"

!include "MUI2.nsh"
!include "LogicLib.nsh"

!define MUI_ICON "unah-score.ico"
!define MUI_UNICON "unah-score.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "mui-welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "mui-welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "mui-header.bmp"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_ABORTWARNING

!define MUI_WELCOMEPAGE_TITLE "Bienvenido al Asistente de Instalación de UNAH Score"
!define MUI_WELCOMEPAGE_TEXT "Este asistente instalará UNAH Score de forma local en tu computadora con Windows 10 o Windows 11.$\r$\n$\r$\nIncluye:$\r$\n  • Ícono oficial Pumas UNAH en Escritorio y Menú Inicio$\r$\n  • Ventana de aplicación independiente$\r$\n  • Actualizaciones automáticas en segundo plano$\r$\n$\r$\nHaz clic en Siguiente para continuar."

!define MUI_COMPONENTSPAGE_SMALLDESC
!define MUI_FINISHPAGE_TITLE "UNAH Score instalado correctamente"
!define MUI_FINISHPAGE_TEXT "La instalación local de UNAH Score ha finalizado con éxito.$\r$\n$\r$\nCada vez que abras la aplicación recibirá actualizaciones automáticas sin reinstalar."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchUnahScore
!define MUI_FINISHPAGE_RUN_TEXT "Abrir UNAH Score ahora"

Var BrowserExe
Var BrowserArgs

Function DetectBrowser
  StrCpy $BrowserExe ""
  StrCpy $BrowserArgs ""

  ; 1. Microsoft Edge (preinstalado en Windows 10 y Windows 11)
  IfFileExists "$PROGRAMFILES\Microsoft\Edge\Application\msedge.exe" 0 +3
    StrCpy $BrowserExe "$PROGRAMFILES\Microsoft\Edge\Application\msedge.exe"
    Goto FoundChromium
  IfFileExists "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe" 0 +3
    StrCpy $BrowserExe "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe"
    Goto FoundChromium
  IfFileExists "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe" 0 +3
    StrCpy $BrowserExe "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe"
    Goto FoundChromium
  IfFileExists "$LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe" 0 +3
    StrCpy $BrowserExe "$LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
    Goto FoundChromium

  ; 2. Google Chrome
  IfFileExists "$PROGRAMFILES\Google\Chrome\Application\chrome.exe" 0 +3
    StrCpy $BrowserExe "$PROGRAMFILES\Google\Chrome\Application\chrome.exe"
    Goto FoundChromium
  IfFileExists "$PROGRAMFILES32\Google\Chrome\Application\chrome.exe" 0 +3
    StrCpy $BrowserExe "$PROGRAMFILES32\Google\Chrome\Application\chrome.exe"
    Goto FoundChromium
  IfFileExists "$PROGRAMFILES64\Google\Chrome\Application\chrome.exe" 0 +3
    StrCpy $BrowserExe "$PROGRAMFILES64\Google\Chrome\Application\chrome.exe"
    Goto FoundChromium
  IfFileExists "$LOCALAPPDATA\Google\Chrome\Application\chrome.exe" 0 +3
    StrCpy $BrowserExe "$LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    Goto FoundChromium

  ; 3. Brave
  IfFileExists "$PROGRAMFILES\BraveSoftware\Brave-Browser\Application\brave.exe" 0 +3
    StrCpy $BrowserExe "$PROGRAMFILES\BraveSoftware\Brave-Browser\Application\brave.exe"
    Goto FoundChromium
  IfFileExists "$LOCALAPPDATA\BraveSoftware\Brave-Browser\Application\brave.exe" 0 +3
    StrCpy $BrowserExe "$LOCALAPPDATA\BraveSoftware\Brave-Browser\Application\brave.exe"
    Goto FoundChromium

  Return

  FoundChromium:
    StrCpy $BrowserArgs '--app=${APP_URL} --new-window --no-first-run --no-default-browser-check --disable-session-crashed-bubble --user-data-dir="$INSTDIR\UserData"'
FunctionEnd

Function LaunchUnahScore
  Call DetectBrowser
  ${If} $BrowserExe != ""
    ExecShell "open" "$BrowserExe" '$BrowserArgs'
  ${Else}
    ExecShell "open" "${APP_URL}"
  ${EndIf}
FunctionEnd

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Spanish"

Section "UNAH Score (Aplicación Principal)" SecCore
  SectionIn RO
  SetOutPath "$INSTDIR"

  File "unah-score.ico"
  CreateDirectory "$INSTDIR\UserData"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  Call DetectBrowser

  ; Crear respaldo .url por si el navegador cambia en el futuro
  WriteINIStr "$INSTDIR\UNAH Score.url" "InternetShortcut" "URL" "${APP_URL}"
  WriteINIStr "$INSTDIR\UNAH Score.url" "InternetShortcut" "IconFile" "$INSTDIR\unah-score.ico"
  WriteINIStr "$INSTDIR\UNAH Score.url" "InternetShortcut" "IconIndex" "0"

  WriteRegStr HKCU "Software\UNAHScore" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayIcon" "$INSTDIR\unah-score.ico"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoRepair" 1
SectionEnd

Section "Acceso directo en el Escritorio" SecDesktop
  Call DetectBrowser
  ${If} $BrowserExe != ""
    CreateShortcut "$DESKTOP\UNAH Score.lnk" "$BrowserExe" '$BrowserArgs' "$INSTDIR\unah-score.ico" 0 SW_SHOWNORMAL "" "UNAH Score - Control Académico UNAH"
  ${Else}
    CopyFiles /SILENT "$INSTDIR\UNAH Score.url" "$DESKTOP\UNAH Score.url"
  ${EndIf}
SectionEnd

Section "Acceso directo en el Menú Inicio" SecStartMenu
  CreateDirectory "$SMPROGRAMS\UNAH Score"
  Call DetectBrowser
  ${If} $BrowserExe != ""
    CreateShortcut "$SMPROGRAMS\UNAH Score\UNAH Score.lnk" "$BrowserExe" '$BrowserArgs' "$INSTDIR\unah-score.ico" 0 SW_SHOWNORMAL "" "UNAH Score - Control Académico UNAH"
  ${Else}
    CopyFiles /SILENT "$INSTDIR\UNAH Score.url" "$SMPROGRAMS\UNAH Score\UNAH Score.url"
  ${EndIf}
  CreateShortcut "$SMPROGRAMS\UNAH Score\Desinstalar UNAH Score.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\unah-score.ico" 0 SW_SHOWNORMAL "" "Desinstalar UNAH Score"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "Instala UNAH Score localmente con el ícono oficial Pumas UNAH, perfil dedicado y actualizaciones automáticas."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Crea un acceso directo en el Escritorio con el escudo Pumas UNAH."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStartMenu} "Agrega UNAH Score y su desinstalador al Menú Inicio."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  Delete "$DESKTOP\UNAH Score.lnk"
  Delete "$DESKTOP\UNAH Score.url"
  Delete "$SMPROGRAMS\UNAH Score\UNAH Score.lnk"
  Delete "$SMPROGRAMS\UNAH Score\UNAH Score.url"
  Delete "$SMPROGRAMS\UNAH Score\Desinstalar UNAH Score.lnk"
  RMDir "$SMPROGRAMS\UNAH Score"

  Delete "$INSTDIR\UNAH Score.url"
  Delete "$INSTDIR\unah-score.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\UserData"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "${UNINSTALL_REG_KEY}"
  DeleteRegKey HKCU "Software\UNAHScore"
SectionEnd
