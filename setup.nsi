Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "Sections.nsh"
Name "Time Core"
OutFile "TimeCore-Setup-x64.exe"
InstallDir "$LOCALAPPDATA\TimeCore\App"
RequestExecutionLevel user
Icon "app.ico"
UninstallIcon "app.ico"
SetCompressor /SOLID lzma
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Установка Time Core"
!define MUI_WELCOMEPAGE_TEXT "Статистика использования приложений на этом ПК. История хранится локально.$\r$\n$\r$\nПри обновлении сначала выйди из Time Core через значок в трее и закрой браузеры с расширением.$\r$\n$\r$\nНа следующем шаге можно выбрать автозапуск и ярлык."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\TimeCore.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Открыть Time Core"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\TimeCore"
!define RUNKEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define CHROME "Software\Google\Chrome\NativeMessagingHosts\app.timecore.local"
!define EDGE "Software\Microsoft\Edge\NativeMessagingHosts\app.timecore.local"

!macro CheckActive
 check_active:
 System::Call 'kernel32::OpenEventW(i 0x100000, i 0, w "Local\TimeCore_Open_109") p.r0'
 ${If} $0 != 0
  System::Call 'kernel32::CloseHandle(p r0)'
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Time Core запущен. Нажми правой кнопкой на значок в трее и выбери «Выйти». Затем нажми «Повторить»." IDRETRY check_active
  Abort
 ${EndIf}
!macroend
Function un.onInit
 !insertmacro CheckActive
FunctionEnd

Function .onInit
 ${IfNot} ${RunningX64}
 MessageBox MB_OK "Требуется Windows x64"
 Abort
 ${EndIf}
 SetRegView 64
 !insertmacro CheckActive
FunctionEnd

Section "Time Core" SEC_APP
 SectionIn RO
 SetOutPath "$INSTDIR"
 File "dist\TimeCore.exe"
 File "dist\TimeCore.Sites.exe"
 File "dist\Microsoft.Web.WebView2.Core.dll"
 File "dist\Microsoft.Web.WebView2.WinForms.dll"
 File "dist\WebView2Loader.dll"
 File "dist\host.json"
 File "dist\LICENSE.txt"
 File "dist\TimeCore-LICENSE.txt"
 File "dist\NOTICE.txt"
 SetOutPath "$INSTDIR\ext"
 File "dist\ext\manifest.json"
 File "dist\ext\site.js"
 SetOutPath "$INSTDIR\ui"
 File "dist\ui\index.html"
 File "dist\ui\style.css"
 File "dist\ui\app.js"
 File "dist\ui\inter.txt"
 File "dist\ui\lucide.txt"
 File "dist\ui\inter-cyrillic-wght-normal.woff2"
 File "dist\ui\inter-latin-wght-normal.woff2"
 SetOutPath "$INSTDIR\ui\icons"
 File "dist\ui\icons\*.svg"
 SetOutPath "$INSTDIR"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortcut "$SMPROGRAMS\Time Core.lnk" "$INSTDIR\TimeCore.exe"
 WriteRegStr HKCU "${UNKEY}" "DisplayName" "Time Core"
 WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "1.0.0"
 WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\TimeCore.exe"
 WriteRegStr HKCU "${UNKEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
 WriteRegStr HKCU "${CHROME}" "" "$INSTDIR\host.json"
 WriteRegStr HKCU "${EDGE}" "" "$INSTDIR\host.json"
 DeleteRegValue HKCU "${RUNKEY}" "TimeCore"
SectionEnd
Section "Запускать при входе в Windows" SEC_AUTO
 WriteRegStr HKCU "${RUNKEY}" "TimeCore" '$\"$INSTDIR\TimeCore.exe$\" --tray'
SectionEnd
Section "Ярлык на рабочем столе" SEC_DESKTOP
 CreateShortcut "$DESKTOP\Time Core.lnk" "$INSTDIR\TimeCore.exe"
SectionEnd
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
 !insertmacro MUI_DESCRIPTION_TEXT ${SEC_APP} "Приложение, ярлык в меню «Пуск» и файлы расширения. Учёт сайтов выключен до ручного подключения."
 !insertmacro MUI_DESCRIPTION_TEXT ${SEC_AUTO} "Запуск в трее только для текущего пользователя. Можно выключить в настройках."
 !insertmacro MUI_DESCRIPTION_TEXT ${SEC_DESKTOP} "Быстрый доступ к статистике."
!insertmacro MUI_FUNCTION_DESCRIPTION_END
Section "Uninstall"
 SetRegView 64
 DeleteRegValue HKCU "${RUNKEY}" "TimeCore"
 DeleteRegKey HKCU "${CHROME}"
 DeleteRegKey HKCU "${EDGE}"
 DeleteRegKey HKCU "${UNKEY}"
 Delete "$SMPROGRAMS\Time Core.lnk"
 Delete "$DESKTOP\Time Core.lnk"
 Delete "$INSTDIR\TimeCore.exe"
 Delete "$INSTDIR\TimeCore.Sites.exe"
 Delete "$INSTDIR\Microsoft.Web.WebView2.Core.dll"
 Delete "$INSTDIR\Microsoft.Web.WebView2.WinForms.dll"
 Delete "$INSTDIR\WebView2Loader.dll"
 Delete "$INSTDIR\host.json"
 Delete "$INSTDIR\LICENSE.txt"
 Delete "$INSTDIR\TimeCore-LICENSE.txt"
 Delete "$INSTDIR\NOTICE.txt"
 RMDir /r "$INSTDIR\ui"
 RMDir /r "$INSTDIR\ext"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
 MessageBox MB_YESNO|MB_DEFBUTTON2 "Удалить и локальную историю Time Core со всеми настройками? Это действие нельзя отменить." IDNO keep
 RMDir /r "$LOCALAPPDATA\TimeCore\Data"
 keep:
SectionEnd
