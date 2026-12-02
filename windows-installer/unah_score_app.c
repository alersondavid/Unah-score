#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define COBJMACROS

#include <windows.h>
#include <commctrl.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <shellapi.h>
#include <wchar.h>
#include <string.h>
#include <stdio.h>

#ifndef APP_URL
#define APP_URL L"https://ais-pre-zsmzjhfi4oontdgzrjyh73-559643833209.us-west2.run.app"
#endif

#define IDI_APP_ICON 1
#define IDR_APP_ICO 101

#define IDC_BTN_BACK 1001
#define IDC_BTN_NEXT 1002
#define IDC_BTN_CANCEL 1003
#define IDC_BTN_BROWSE 1004
#define IDC_EDIT_DIR 1005
#define IDC_CHK_DESKTOP 1006
#define IDC_CHK_STARTMENU 1007
#define IDC_CHK_AUTOUPD 1008
#define IDC_PROGRESS 1009
#define IDC_EDIT_LOG 1010
#define IDC_CHK_LAUNCH 1011
#define IDC_LBL_STEP_TITLE 1012
#define IDC_LBL_STEP_BODY 1013
#define IDC_LBL_DIR 1014
#define IDC_LBL_DONE_PATH 1015

#define WM_INSTALL_TICK (WM_APP + 1)

static HINSTANCE g_hInst = NULL;
static HWND g_hWnd = NULL;
static HFONT g_fontTitle = NULL;
static HFONT g_fontSub = NULL;
static HFONT g_fontBold = NULL;
static HFONT g_fontBody = NULL;
static HFONT g_fontMono = NULL;
static HBRUSH g_brushBg = NULL;
static HICON g_iconHeader = NULL;
static HICON g_iconLarge = NULL;

static int g_step = 0;
static int g_installFailed = 0;
static wchar_t g_selfPath[MAX_PATH] = {0};
static wchar_t g_installDir[MAX_PATH] = {0};
static int g_optDesktop = 1;
static int g_optStartMenu = 1;
static int g_optLaunch = 1;

static HWND g_btnBack = NULL;
static HWND g_btnNext = NULL;
static HWND g_btnCancel = NULL;
static HWND g_btnBrowse = NULL;
static HWND g_editDir = NULL;
static HWND g_chkDesktop = NULL;
static HWND g_chkStartMenu = NULL;
static HWND g_chkAutoUpd = NULL;
static HWND g_progress = NULL;
static HWND g_editLog = NULL;
static HWND g_chkLaunch = NULL;
static HWND g_lblTitle = NULL;
static HWND g_lblBody = NULL;
static HWND g_lblDir = NULL;
static HWND g_lblDonePath = NULL;

static int FileExistsW(const wchar_t *path) {
  DWORD attr = GetFileAttributesW(path);
  return (attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY));
}

static int QueryAppPathFromReg(HKEY root, const wchar_t *subkey, wchar_t *out, DWORD outChars) {
  HKEY hKey = NULL;
  if (RegOpenKeyExW(root, subkey, 0, KEY_READ, &hKey) != ERROR_SUCCESS) {
    return 0;
  }
  DWORD type = 0;
  DWORD size = outChars * sizeof(wchar_t);
  LONG rc = RegQueryValueExW(hKey, NULL, NULL, &type, (LPBYTE)out, &size);
  RegCloseKey(hKey);
  if (rc == ERROR_SUCCESS && (type == REG_SZ || type == REG_EXPAND_SZ)) {
    wchar_t expanded[MAX_PATH];
    if (ExpandEnvironmentStringsW(out, expanded, MAX_PATH) > 0) {
      wcsncpy(out, expanded, outChars - 1);
      out[outChars - 1] = L'\0';
    }
    return FileExistsW(out);
  }
  return 0;
}

static int FindChromiumBrowser(wchar_t *out, DWORD outChars) {
  const wchar_t *regKeys[] = {
    L"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe",
    L"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe",
    L"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\brave.exe"
  };

  for (int i = 0; i < 3; i++) {
    if (QueryAppPathFromReg(HKEY_LOCAL_MACHINE, regKeys[i], out, outChars)) return 1;
    if (QueryAppPathFromReg(HKEY_CURRENT_USER, regKeys[i], out, outChars)) return 1;
  }

  const wchar_t *envPaths[] = {
    L"%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe",
    L"%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe",
    L"%LOCALAPPDATA%\\Microsoft\\Edge\\Application\\msedge.exe",
    L"%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe",
    L"%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe",
    L"%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe",
    L"%ProgramFiles%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    L"%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe"
  };

  for (int i = 0; i < (int)(sizeof(envPaths) / sizeof(envPaths[0])); i++) {
    wchar_t expanded[MAX_PATH];
    if (ExpandEnvironmentStringsW(envPaths[i], expanded, MAX_PATH) > 0) {
      if (FileExistsW(expanded)) {
        wcsncpy(out, expanded, outChars - 1);
        out[outChars - 1] = L'\0';
        return 1;
      }
    }
  }
  return 0;
}

static void LoadAppUrl(const wchar_t *exeDir, wchar_t *outUrl, DWORD outChars) {
  wcsncpy(outUrl, APP_URL, outChars - 1);
  outUrl[outChars - 1] = L'\0';

  wchar_t cfgPath[MAX_PATH];
  swprintf(cfgPath, MAX_PATH, L"%ls\\app-url.txt", exeDir);
  HANDLE hFile = CreateFileW(cfgPath, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
  if (hFile == INVALID_HANDLE_VALUE) return;

  char buf[512];
  DWORD readBytes = 0;
  if (ReadFile(hFile, buf, sizeof(buf) - 1, &readBytes, NULL) && readBytes > 0) {
    buf[readBytes] = '\0';
    for (DWORD i = 0; i < readBytes; i++) {
      if (buf[i] == '\r' || buf[i] == '\n' || buf[i] == ' ' || buf[i] == '\t') {
        buf[i] = '\0';
        break;
      }
    }
    if (strncmp(buf, "https://", 8) == 0 || strncmp(buf, "http://", 7) == 0) {
      MultiByteToWideChar(CP_UTF8, 0, buf, -1, outUrl, (int)outChars);
      outUrl[outChars - 1] = L'\0';
    }
  }
  CloseHandle(hFile);
}

static void RunInstalledApp(const wchar_t *exeDir) {
  wchar_t targetUrl[512];
  LoadAppUrl(exeDir, targetUrl, 512);

  wchar_t userDataDir[MAX_PATH];
  swprintf(userDataDir, MAX_PATH, L"%ls\\UserData", exeDir);
  SHCreateDirectoryExW(NULL, userDataDir, NULL);

  wchar_t browser[MAX_PATH];
  if (FindChromiumBrowser(browser, MAX_PATH)) {
    wchar_t cmdLine[4096];
    swprintf(
      cmdLine,
      4096,
      L"\"%ls\" --app=%ls --user-data-dir=\"%ls\" --no-first-run",
      browser,
      targetUrl,
      userDataDir
    );
    STARTUPINFOW si;
    PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof(si));
    ZeroMemory(&pi, sizeof(pi));
    si.cb = sizeof(si);
    if (CreateProcessW(browser, cmdLine, NULL, NULL, FALSE, 0, NULL, exeDir, &si, &pi)) {
      CloseHandle(pi.hProcess);
      CloseHandle(pi.hThread);
      return;
    }
  }

  ShellExecuteW(NULL, L"open", targetUrl, NULL, NULL, SW_SHOWNORMAL);
}

static void RunUninstall(const wchar_t *exeDir) {
  int res = MessageBoxW(
    NULL,
    L"¿Deseas desinstalar UNAH Score de tu computadora?",
    L"Desinstalar UNAH Score",
    MB_YESNO | MB_ICONQUESTION
  );
  if (res != IDYES) {
    return;
  }

  wchar_t desktop[MAX_PATH], startMenu[MAX_PATH], tmp[MAX_PATH];
  if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_DESKTOPDIRECTORY, NULL, 0, desktop))) {
    swprintf(tmp, MAX_PATH, L"%ls\\UNAH Score.lnk", desktop);
    DeleteFileW(tmp);
  }
  if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_PROGRAMS, NULL, 0, startMenu))) {
    swprintf(tmp, MAX_PATH, L"%ls\\UNAH Score\\UNAH Score.lnk", startMenu);
    DeleteFileW(tmp);
    swprintf(tmp, MAX_PATH, L"%ls\\UNAH Score\\Desinstalar UNAH Score.lnk", startMenu);
    DeleteFileW(tmp);
    swprintf(tmp, MAX_PATH, L"%ls\\UNAH Score", startMenu);
    RemoveDirectoryW(tmp);
  }

  RegDeleteKeyW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\UNAHScore");
  RegDeleteKeyW(HKEY_CURRENT_USER, L"Software\\UNAHScore");

  swprintf(tmp, MAX_PATH, L"%ls\\unah-score.ico", exeDir);
  DeleteFileW(tmp);
  swprintf(tmp, MAX_PATH, L"%ls\\app-url.txt", exeDir);
  DeleteFileW(tmp);

  SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, NULL, NULL);

  MessageBoxW(
    NULL,
    L"UNAH Score se ha desinstalado correctamente.",
    L"UNAH Score",
    MB_OK | MB_ICONINFORMATION
  );

  wchar_t cmd[2048];
  swprintf(
    cmd,
    2048,
    L"cmd.exe /c timeout /t 2 /nobreak >nul & rmdir /s /q \"%ls\"",
    exeDir
  );
  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  ZeroMemory(&si, sizeof(si));
  ZeroMemory(&pi, sizeof(pi));
  si.cb = sizeof(si);
  if (CreateProcessW(NULL, cmd, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, NULL, &si, &pi)) {
    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);
  }
}

static void PumpMessages(void) {
  MSG msg;
  while (PeekMessageW(&msg, NULL, 0, 0, PM_REMOVE)) {
    if (!IsDialogMessageW(g_hWnd, &msg)) {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
  }
}

static void AppendLog(const wchar_t *line) {
  if (!g_editLog) return;
  int len = GetWindowTextLengthW(g_editLog);
  SendMessageW(g_editLog, EM_SETSEL, (WPARAM)len, (LPARAM)len);
  SendMessageW(g_editLog, EM_REPLACESEL, FALSE, (LPARAM)line);
  SendMessageW(g_editLog, EM_REPLACESEL, FALSE, (LPARAM)L"\r\n");
  SendMessageW(g_editLog, EM_SCROLLCARET, 0, 0);
  PumpMessages();
}

static void SetProgress(int pct) {
  if (g_progress) {
    SendMessageW(g_progress, PBM_SETPOS, (WPARAM)pct, 0);
  }
  PumpMessages();
}

static void FormatWinError(DWORD err, wchar_t *buf, DWORD bufChars) {
  DWORD n = FormatMessageW(
    FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
    NULL,
    err,
    0,
    buf,
    bufChars,
    NULL
  );
  if (n == 0) {
    swprintf(buf, bufChars, L"Código %lu", (unsigned long)err);
  } else {
    for (DWORD i = 0; buf[i]; i++) {
      if (buf[i] == L'\r' || buf[i] == L'\n') buf[i] = L' ';
    }
  }
}

static int CopyCleanBinaryW(const wchar_t *srcPath, const wchar_t *destPath, wchar_t *errMsg, DWORD errChars) {
  if (FileExistsW(destPath)) {
    wchar_t oldPath[MAX_PATH];
    swprintf(oldPath, MAX_PATH, L"%ls.old", destPath);
    DeleteFileW(oldPath);
    MoveFileExW(destPath, oldPath, MOVEFILE_REPLACE_EXISTING);
  }

  HANDLE hSrc = CreateFileW(srcPath, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
  if (hSrc == INVALID_HANDLE_VALUE) {
    FormatWinError(GetLastError(), errMsg, errChars);
    return 0;
  }

  HANDLE hDst = CreateFileW(destPath, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
  if (hDst == INVALID_HANDLE_VALUE) {
    DWORD e = GetLastError();
    CloseHandle(hSrc);
    FormatWinError(e, errMsg, errChars);
    return 0;
  }

  BYTE buf[65536];
  DWORD readBytes = 0;
  BOOL readOk = FALSE;
  int ok = 1;

  while ((readOk = ReadFile(hSrc, buf, sizeof(buf), &readBytes, NULL)) && readBytes > 0) {
    DWORD written = 0;
    if (!WriteFile(hDst, buf, readBytes, &written, NULL) || written != readBytes) {
      FormatWinError(GetLastError(), errMsg, errChars);
      ok = 0;
      break;
    }
  }

  if (!readOk && ok) {
    FormatWinError(GetLastError(), errMsg, errChars);
    ok = 0;
  }

  CloseHandle(hDst);
  CloseHandle(hSrc);
  return ok;
}

static int WriteResourceToFile(int resId, const wchar_t *destPath, wchar_t *errMsg, DWORD errChars) {
  HRSRC hRes = FindResourceW(g_hInst, MAKEINTRESOURCEW(resId), RT_RCDATA);
  if (!hRes) {
    FormatWinError(GetLastError(), errMsg, errChars);
    return 0;
  }
  HGLOBAL hData = LoadResource(g_hInst, hRes);
  if (!hData) {
    FormatWinError(GetLastError(), errMsg, errChars);
    return 0;
  }
  DWORD size = SizeofResource(g_hInst, hRes);
  const void *bytes = LockResource(hData);
  if (!bytes || size == 0) {
    wcscpy(errMsg, L"Recurso interno vacío.");
    return 0;
  }

  HANDLE hFile = CreateFileW(destPath, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
  if (hFile == INVALID_HANDLE_VALUE) {
    FormatWinError(GetLastError(), errMsg, errChars);
    return 0;
  }

  DWORD written = 0;
  BOOL ok = WriteFile(hFile, bytes, size, &written, NULL);
  DWORD lastErr = GetLastError();
  CloseHandle(hFile);

  if (!ok || written != size) {
    FormatWinError(lastErr, errMsg, errChars);
    return 0;
  }
  return 1;
}

static int CreateShortcutW(
  const wchar_t *lnkPath,
  const wchar_t *targetPath,
  const wchar_t *args,
  const wchar_t *workDir,
  const wchar_t *iconPath,
  const wchar_t *desc
) {
  IShellLinkW *psl = NULL;
  HRESULT hr = CoCreateInstance(
    &CLSID_ShellLink,
    NULL,
    CLSCTX_INPROC_SERVER,
    &IID_IShellLinkW,
    (void **)&psl
  );
  if (FAILED(hr) || !psl) return 0;

  IShellLinkW_SetPath(psl, targetPath);
  if (args && args[0]) IShellLinkW_SetArguments(psl, args);
  if (workDir && workDir[0]) IShellLinkW_SetWorkingDirectory(psl, workDir);
  if (iconPath && iconPath[0]) IShellLinkW_SetIconLocation(psl, iconPath, 0);
  if (desc && desc[0]) IShellLinkW_SetDescription(psl, desc);
  IShellLinkW_SetShowCmd(psl, SW_SHOWNORMAL);

  IPersistFile *ppf = NULL;
  hr = IShellLinkW_QueryInterface(psl, &IID_IPersistFile, (void **)&ppf);
  int ok = 0;
  if (SUCCEEDED(hr) && ppf) {
    hr = IPersistFile_Save(ppf, lnkPath, TRUE);
    ok = SUCCEEDED(hr) ? 1 : 0;
    IPersistFile_Release(ppf);
  }
  IShellLinkW_Release(psl);
  return ok;
}

static void SetRegSz(HKEY hKey, const wchar_t *name, const wchar_t *val) {
  RegSetValueExW(
    hKey,
    name,
    0,
    REG_SZ,
    (const BYTE *)val,
    (DWORD)((wcslen(val) + 1) * sizeof(wchar_t))
  );
}

static void UpdateStepUI(int step) {
  g_step = step;

  ShowWindow(g_lblTitle, SW_HIDE);
  ShowWindow(g_lblBody, SW_HIDE);
  ShowWindow(g_lblDir, SW_HIDE);
  ShowWindow(g_editDir, SW_HIDE);
  ShowWindow(g_btnBrowse, SW_HIDE);
  ShowWindow(g_chkDesktop, SW_HIDE);
  ShowWindow(g_chkStartMenu, SW_HIDE);
  ShowWindow(g_chkAutoUpd, SW_HIDE);
  ShowWindow(g_progress, SW_HIDE);
  ShowWindow(g_editLog, SW_HIDE);
  ShowWindow(g_lblDonePath, SW_HIDE);
  ShowWindow(g_chkLaunch, SW_HIDE);

  if (step == 0) {
    SetWindowTextW(g_lblTitle, L"Bienvenido al Asistente de Instalación de UNAH Score");
    SetWindowTextW(
      g_lblBody,
      L"Este asistente instalará UNAH Score de forma local en tu computadora con Windows 10 o Windows 11.\r\n\r\n"
      L"• Ícono oficial Pumas UNAH en Escritorio y Menú Inicio\r\n"
      L"• Ventana de aplicación independiente en Windows\r\n"
      L"• Actualizaciones automáticas en segundo plano al abrir la app\r\n"
      L"• No requiere permisos de administrador"
    );
    ShowWindow(g_lblTitle, SW_SHOW);
    ShowWindow(g_lblBody, SW_SHOW);

    ShowWindow(g_btnBack, SW_HIDE);
    EnableWindow(g_btnNext, TRUE);
    EnableWindow(g_btnCancel, TRUE);
    SetWindowTextW(g_btnNext, L"Siguiente >");
    SetWindowTextW(g_btnCancel, L"Cancelar");
  } else if (step == 1) {
    SetWindowTextW(g_lblTitle, L"Carpeta de instalación y accesos directos");
    ShowWindow(g_lblTitle, SW_SHOW);
    ShowWindow(g_lblDir, SW_SHOW);
    ShowWindow(g_editDir, SW_SHOW);
    ShowWindow(g_btnBrowse, SW_SHOW);
    ShowWindow(g_chkDesktop, SW_SHOW);
    ShowWindow(g_chkStartMenu, SW_SHOW);
    ShowWindow(g_chkAutoUpd, SW_SHOW);

    ShowWindow(g_btnBack, SW_SHOW);
    EnableWindow(g_btnBack, TRUE);
    EnableWindow(g_btnNext, TRUE);
    EnableWindow(g_btnCancel, TRUE);
    SetWindowTextW(g_btnBack, L"< Atrás");
    SetWindowTextW(g_btnNext, L"Instalar");
    SetWindowTextW(g_btnCancel, L"Cancelar");
  } else if (step == 2) {
    SetWindowTextW(g_lblTitle, L"Instalando UNAH Score en tu equipo...");
    ShowWindow(g_lblTitle, SW_SHOW);
    ShowWindow(g_progress, SW_SHOW);
    ShowWindow(g_editLog, SW_SHOW);

    ShowWindow(g_btnBack, SW_SHOW);
    EnableWindow(g_btnBack, FALSE);
    EnableWindow(g_btnNext, FALSE);
    EnableWindow(g_btnCancel, FALSE);
    SetWindowTextW(g_btnNext, L"Instalando...");
  } else if (step == 3) {
    SetWindowTextW(g_lblTitle, L"¡UNAH Score se instaló correctamente!");
    SetWindowTextW(
      g_lblBody,
      L"La instalación local ha finalizado con éxito en tu computadora.\r\n\r\n"
      L"Cada vez que abras UNAH Score, las nuevas funciones y mejoras llegarán automáticamente sin tener que reinstalar."
    );
    wchar_t pathLine[MAX_PATH + 64];
    swprintf(pathLine, MAX_PATH + 64, L"Ubicación instalada: %ls", g_installDir);
    SetWindowTextW(g_lblDonePath, pathLine);

    ShowWindow(g_lblTitle, SW_SHOW);
    ShowWindow(g_lblBody, SW_SHOW);
    ShowWindow(g_lblDonePath, SW_SHOW);
    ShowWindow(g_chkLaunch, SW_SHOW);

    ShowWindow(g_btnBack, SW_HIDE);
    EnableWindow(g_btnNext, TRUE);
    ShowWindow(g_btnCancel, SW_HIDE);
    SetWindowTextW(g_btnNext, L"Finalizar");
  }

  InvalidateRect(g_hWnd, NULL, TRUE);
}

static void ExecuteInstallation(void) {
  g_installFailed = 0;
  SetWindowTextW(g_editLog, L"");
  SetProgress(5);

  size_t dlen = wcslen(g_installDir);
  while (dlen > 3 && g_installDir[dlen - 1] == L'\\') {
    g_installDir[--dlen] = L'\0';
  }

  wchar_t msg[512];
  swprintf(msg, 512, L"[1/6] Creando carpeta local: %ls", g_installDir);
  AppendLog(msg);

  int dirRes = SHCreateDirectoryExW(NULL, g_installDir, NULL);
  if (dirRes != ERROR_SUCCESS && dirRes != ERROR_ALREADY_EXISTS && dirRes != ERROR_FILE_EXISTS) {
    wchar_t err[256];
    FormatWinError((DWORD)dirRes, err, 256);
    swprintf(msg, 512, L"ERROR al crear carpeta: %ls", err);
    AppendLog(msg);
    g_installFailed = 1;
    EnableWindow(g_btnBack, TRUE);
    EnableWindow(g_btnCancel, TRUE);
    SetWindowTextW(g_btnNext, L"Reintentar");
    EnableWindow(g_btnNext, TRUE);
    MessageBoxW(g_hWnd, msg, L"Error de instalación", MB_OK | MB_ICONERROR);
    return;
  }

  wchar_t userDataDir[MAX_PATH];
  swprintf(userDataDir, MAX_PATH, L"%ls\\UserData", g_installDir);
  SHCreateDirectoryExW(NULL, userDataDir, NULL);
  SetProgress(20);

  wchar_t exeDest[MAX_PATH], icoDest[MAX_PATH], err[256];
  swprintf(exeDest, MAX_PATH, L"%ls\\UNAHScore.exe", g_installDir);
  swprintf(icoDest, MAX_PATH, L"%ls\\unah-score.ico", g_installDir);

  AppendLog(L"[2/6] Instalando aplicación local UNAHScore.exe...");
  if (!CopyCleanBinaryW(g_selfPath, exeDest, err, 256)) {
    swprintf(msg, 512, L"ERROR al instalar UNAHScore.exe: %ls", err);
    AppendLog(msg);
    g_installFailed = 1;
    EnableWindow(g_btnBack, TRUE);
    EnableWindow(g_btnCancel, TRUE);
    SetWindowTextW(g_btnNext, L"Reintentar");
    EnableWindow(g_btnNext, TRUE);
    MessageBoxW(g_hWnd, msg, L"Error de instalación", MB_OK | MB_ICONERROR);
    return;
  }
  SetProgress(45);

  AppendLog(L"[3/6] Instalando ícono oficial Pumas UNAH...");
  if (!WriteResourceToFile(IDR_APP_ICO, icoDest, err, 256)) {
    swprintf(msg, 512, L"ERROR al instalar unah-score.ico: %ls", err);
    AppendLog(msg);
    g_installFailed = 1;
    EnableWindow(g_btnBack, TRUE);
    EnableWindow(g_btnCancel, TRUE);
    SetWindowTextW(g_btnNext, L"Reintentar");
    EnableWindow(g_btnNext, TRUE);
    MessageBoxW(g_hWnd, msg, L"Error de instalación", MB_OK | MB_ICONERROR);
    return;
  }
  SetProgress(60);

  if (g_optDesktop) {
    AppendLog(L"[4/6] Creando acceso directo en el Escritorio...");
    wchar_t desktop[MAX_PATH], lnk[MAX_PATH];
    if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_DESKTOPDIRECTORY, NULL, 0, desktop))) {
      swprintf(lnk, MAX_PATH, L"%ls\\UNAH Score.lnk", desktop);
      if (CreateShortcutW(lnk, exeDest, L"", g_installDir, icoDest, L"UNAH Score — Registro Académico UNAH")) {
        AppendLog(L"      Acceso directo creado en el Escritorio.");
      } else {
        AppendLog(L"      Aviso: no se pudo crear el acceso directo en el Escritorio.");
      }
    }
  } else {
    AppendLog(L"[4/6] Acceso directo en el Escritorio omitido por el usuario.");
  }
  SetProgress(75);

  if (g_optStartMenu) {
    AppendLog(L"[5/6] Creando accesos en el Menú Inicio...");
    wchar_t programs[MAX_PATH], smFolder[MAX_PATH], lnkApp[MAX_PATH], lnkUninst[MAX_PATH];
    if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_PROGRAMS, NULL, 0, programs))) {
      swprintf(smFolder, MAX_PATH, L"%ls\\UNAH Score", programs);
      SHCreateDirectoryExW(NULL, smFolder, NULL);
      swprintf(lnkApp, MAX_PATH, L"%ls\\UNAH Score.lnk", smFolder);
      swprintf(lnkUninst, MAX_PATH, L"%ls\\Desinstalar UNAH Score.lnk", smFolder);
      CreateShortcutW(lnkApp, exeDest, L"", g_installDir, icoDest, L"UNAH Score — Registro Académico UNAH");
      CreateShortcutW(lnkUninst, exeDest, L"--uninstall", g_installDir, icoDest, L"Desinstalar UNAH Score");
      AppendLog(L"      Accesos directos creados en el Menú Inicio.");
    }
  } else {
    AppendLog(L"[5/6] Menú Inicio omitido por el usuario.");
  }
  SetProgress(90);

  AppendLog(L"[6/6] Registrando aplicación y desinstalador en Windows 10 / 11...");
  HKEY hAppKey = NULL;
  if (RegCreateKeyExW(HKEY_CURRENT_USER, L"Software\\UNAHScore", 0, NULL, 0, KEY_WRITE, NULL, &hAppKey, NULL) == ERROR_SUCCESS) {
    SetRegSz(hAppKey, L"InstallDir", g_installDir);
    RegCloseKey(hAppKey);
  }

  HKEY hUninst = NULL;
  if (RegCreateKeyExW(
        HKEY_CURRENT_USER,
        L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\UNAHScore",
        0,
        NULL,
        0,
        KEY_WRITE,
        NULL,
        &hUninst,
        NULL
      ) == ERROR_SUCCESS) {
    wchar_t uninstCmd[MAX_PATH + 32];
    swprintf(uninstCmd, MAX_PATH + 32, L"\"%ls\" --uninstall", exeDest);
    DWORD one = 1;
    SetRegSz(hUninst, L"DisplayName", L"UNAH Score");
    SetRegSz(hUninst, L"DisplayIcon", icoDest);
    SetRegSz(hUninst, L"UninstallString", uninstCmd);
    SetRegSz(hUninst, L"InstallLocation", g_installDir);
    SetRegSz(hUninst, L"Publisher", L"UNAH Score");
    SetRegSz(hUninst, L"DisplayVersion", L"1.0.0");
    RegSetValueExW(hUninst, L"NoModify", 0, REG_DWORD, (const BYTE *)&one, sizeof(one));
    RegSetValueExW(hUninst, L"NoRepair", 0, REG_DWORD, (const BYTE *)&one, sizeof(one));
    RegCloseKey(hUninst);
  }

  SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, NULL, NULL);
  SetProgress(100);
  AppendLog(L"¡Instalación local completada con éxito!");

  Sleep(300);
  PumpMessages();
  UpdateStepUI(3);
}

static void BrowseForInstallFolder(void) {
  BROWSEINFOW bi;
  ZeroMemory(&bi, sizeof(bi));
  bi.hwndOwner = g_hWnd;
  bi.lpszTitle = L"Selecciona la carpeta donde instalar UNAH Score:";
  bi.ulFlags = BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE;
  PIDLIST_ABSOLUTE pidl = SHBrowseForFolderW(&bi);
  if (pidl) {
    wchar_t chosen[MAX_PATH];
    if (SHGetPathFromIDListW(pidl, chosen)) {
      wchar_t full[MAX_PATH];
      if (wcsstr(chosen, L"UNAHScore") != NULL) {
        wcsncpy(full, chosen, MAX_PATH - 1);
        full[MAX_PATH - 1] = L'\0';
      } else {
        swprintf(full, MAX_PATH, L"%ls\\UNAHScore", chosen);
      }
      SetWindowTextW(g_editDir, full);
    }
    CoTaskMemFree(pidl);
  }
}

static LRESULT CALLBACK WndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam) {
  switch (msg) {
    case WM_CREATE: {
      g_hWnd = hWnd;
      g_brushBg = CreateSolidBrush(RGB(248, 250, 252));

      g_fontTitle = CreateFontW(-20, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
      g_fontSub = CreateFontW(-13, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
      g_fontBold = CreateFontW(-16, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
      g_fontBody = CreateFontW(-14, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
      g_fontMono = CreateFontW(-12, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, FIXED_PITCH, L"Consolas");

      g_iconHeader = (HICON)LoadImageW(g_hInst, MAKEINTRESOURCEW(IDI_APP_ICON), IMAGE_ICON, 48, 48, LR_DEFAULTCOLOR);
      g_iconLarge = (HICON)LoadImageW(g_hInst, MAKEINTRESOURCEW(IDI_APP_ICON), IMAGE_ICON, 96, 96, LR_DEFAULTCOLOR);

      wchar_t localAppData[MAX_PATH] = {0};
      if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA, NULL, 0, localAppData))) {
        swprintf(g_installDir, MAX_PATH, L"%ls\\Programs\\UNAHScore", localAppData);
      } else {
        wcscpy(g_installDir, L"C:\\UNAHScore");
      }

      HKEY hPrev = NULL;
      if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\UNAHScore", 0, KEY_READ, &hPrev) == ERROR_SUCCESS) {
        wchar_t saved[MAX_PATH];
        DWORD sz = sizeof(saved);
        if (RegQueryValueExW(hPrev, L"InstallDir", NULL, NULL, (LPBYTE)saved, &sz) == ERROR_SUCCESS && saved[0]) {
          wcsncpy(g_installDir, saved, MAX_PATH - 1);
          g_installDir[MAX_PATH - 1] = L'\0';
        }
        RegCloseKey(hPrev);
      }

      g_lblTitle = CreateWindowW(L"STATIC", L"", WS_CHILD, 132, 102, 390, 44, hWnd, (HMENU)IDC_LBL_STEP_TITLE, g_hInst, NULL);
      SendMessageW(g_lblTitle, WM_SETFONT, (WPARAM)g_fontBold, TRUE);

      g_lblBody = CreateWindowW(L"STATIC", L"", WS_CHILD, 132, 150, 390, 155, hWnd, (HMENU)IDC_LBL_STEP_BODY, g_hInst, NULL);
      SendMessageW(g_lblBody, WM_SETFONT, (WPARAM)g_fontBody, TRUE);

      g_lblDir = CreateWindowW(L"STATIC", L"Carpeta de instalación local:", WS_CHILD, 28, 138, 484, 20, hWnd, (HMENU)IDC_LBL_DIR, g_hInst, NULL);
      SendMessageW(g_lblDir, WM_SETFONT, (WPARAM)g_fontBody, TRUE);

      g_editDir = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", g_installDir, WS_CHILD | ES_AUTOHSCROLL, 28, 162, 388, 26, hWnd, (HMENU)IDC_EDIT_DIR, g_hInst, NULL);
      SendMessageW(g_editDir, WM_SETFONT, (WPARAM)g_fontBody, TRUE);

      g_btnBrowse = CreateWindowW(L"BUTTON", L"Examinar...", WS_CHILD | BS_PUSHBUTTON, 424, 161, 90, 28, hWnd, (HMENU)IDC_BTN_BROWSE, g_hInst, NULL);
      SendMessageW(g_btnBrowse, WM_SETFONT, (WPARAM)g_fontBody, TRUE);

      g_chkDesktop = CreateWindowW(L"BUTTON", L"Crear acceso directo en el Escritorio (ícono Pumas UNAH)", WS_CHILD | BS_AUTOCHECKBOX, 28, 204, 484, 24, hWnd, (HMENU)IDC_CHK_DESKTOP, g_hInst, NULL);
      SendMessageW(g_chkDesktop, WM_SETFONT, (WPARAM)g_fontBody, TRUE);
      SendMessageW(g_chkDesktop, BM_SETCHECK, BST_CHECKED, 0);

      g_chkStartMenu = CreateWindowW(L"BUTTON", L"Crear acceso directo en el Menú Inicio de Windows", WS_CHILD | BS_AUTOCHECKBOX, 28, 232, 484, 24, hWnd, (HMENU)IDC_CHK_STARTMENU, g_hInst, NULL);
      SendMessageW(g_chkStartMenu, WM_SETFONT, (WPARAM)g_fontBody, TRUE);
      SendMessageW(g_chkStartMenu, BM_SETCHECK, BST_CHECKED, 0);

      g_chkAutoUpd = CreateWindowW(L"BUTTON", L"Actualizaciones automáticas activadas al iniciar la aplicación", WS_CHILD | BS_AUTOCHECKBOX | WS_DISABLED, 28, 260, 484, 24, hWnd, (HMENU)IDC_CHK_AUTOUPD, g_hInst, NULL);
      SendMessageW(g_chkAutoUpd, WM_SETFONT, (WPARAM)g_fontBody, TRUE);
      SendMessageW(g_chkAutoUpd, BM_SETCHECK, BST_CHECKED, 0);

      g_progress = CreateWindowExW(0, PROGRESS_CLASSW, NULL, WS_CHILD | PBS_SMOOTH, 28, 138, 486, 22, hWnd, (HMENU)IDC_PROGRESS, g_hInst, NULL);
      SendMessageW(g_progress, PBM_SETRANGE, 0, MAKELPARAM(0, 100));

      g_editLog = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", L"", WS_CHILD | ES_MULTILINE | ES_AUTOVSCROLL | ES_READONLY | WS_VSCROLL, 28, 170, 486, 138, hWnd, (HMENU)IDC_EDIT_LOG, g_hInst, NULL);
      SendMessageW(g_editLog, WM_SETFONT, (WPARAM)g_fontMono, TRUE);

      g_lblDonePath = CreateWindowW(L"STATIC", L"", WS_CHILD, 132, 244, 390, 36, hWnd, (HMENU)IDC_LBL_DONE_PATH, g_hInst, NULL);
      SendMessageW(g_lblDonePath, WM_SETFONT, (WPARAM)g_fontSub, TRUE);

      g_chkLaunch = CreateWindowW(L"BUTTON", L"Abrir UNAH Score al finalizar", WS_CHILD | BS_AUTOCHECKBOX, 132, 284, 380, 24, hWnd, (HMENU)IDC_CHK_LAUNCH, g_hInst, NULL);
      SendMessageW(g_chkLaunch, WM_SETFONT, (WPARAM)g_fontBody, TRUE);
      SendMessageW(g_chkLaunch, BM_SETCHECK, BST_CHECKED, 0);

      g_btnBack = CreateWindowW(L"BUTTON", L"< Atrás", WS_CHILD | BS_PUSHBUTTON, 220, 332, 92, 30, hWnd, (HMENU)IDC_BTN_BACK, g_hInst, NULL);
      SendMessageW(g_btnBack, WM_SETFONT, (WPARAM)g_fontBody, TRUE);

      g_btnNext = CreateWindowW(L"BUTTON", L"Siguiente >", WS_CHILD | WS_VISIBLE | BS_DEFPUSHBUTTON, 320, 332, 96, 30, hWnd, (HMENU)IDC_BTN_NEXT, g_hInst, NULL);
      SendMessageW(g_btnNext, WM_SETFONT, (WPARAM)g_fontBody, TRUE);

      g_btnCancel = CreateWindowW(L"BUTTON", L"Cancelar", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 424, 332, 92, 30, hWnd, (HMENU)IDC_BTN_CANCEL, g_hInst, NULL);
      SendMessageW(g_btnCancel, WM_SETFONT, (WPARAM)g_fontBody, TRUE);

      UpdateStepUI(0);
      break;
    }

    case WM_PAINT: {
      PAINTSTRUCT ps;
      HDC hdc = BeginPaint(hWnd, &ps);

      RECT hdr = {0, 0, 560, 74};
      HBRUSH hNavy = CreateSolidBrush(RGB(15, 39, 68));
      FillRect(hdc, &hdr, hNavy);
      DeleteObject(hNavy);

      RECT gold = {0, 74, 560, 78};
      HBRUSH hGold = CreateSolidBrush(RGB(245, 158, 11));
      FillRect(hdc, &gold, hGold);
      DeleteObject(hGold);

      RECT sep = {0, 318, 560, 319};
      HBRUSH hSep = CreateSolidBrush(RGB(226, 232, 240));
      FillRect(hdc, &sep, hSep);
      DeleteObject(hSep);

      SetBkMode(hdc, TRANSPARENT);
      SetTextColor(hdc, RGB(255, 255, 255));
      HFONT oldFont = (HFONT)SelectObject(hdc, g_fontTitle);
      TextOutW(hdc, 24, 14, L"UNAH Score — Instalador Windows", 31);
      SelectObject(hdc, g_fontSub);
      SetTextColor(hdc, RGB(253, 230, 138));
      TextOutW(hdc, 24, 44, L"Windows 10 y Windows 11  •  Actualizaciones Automáticas", 55);
      SelectObject(hdc, oldFont);

      if (g_iconHeader) {
        DrawIconEx(hdc, 476, 13, g_iconHeader, 48, 48, 0, NULL, DI_NORMAL);
      }

      if ((g_step == 0 || g_step == 3) && g_iconLarge) {
        DrawIconEx(hdc, 22, 116, g_iconLarge, 96, 96, 0, NULL, DI_NORMAL);
      }

      EndPaint(hWnd, &ps);
      return 0;
    }

    case WM_CTLCOLORSTATIC: {
      HDC hdc = (HDC)wParam;
      SetBkColor(hdc, RGB(248, 250, 252));
      SetTextColor(hdc, RGB(15, 23, 42));
      return (LRESULT)g_brushBg;
    }

    case WM_CTLCOLORBTN: {
      return (LRESULT)g_brushBg;
    }

    case WM_INSTALL_TICK: {
      ExecuteInstallation();
      return 0;
    }

    case WM_COMMAND: {
      int id = LOWORD(wParam);
      if (id == IDC_BTN_BROWSE) {
        BrowseForInstallFolder();
      } else if (id == IDC_BTN_CANCEL) {
        if (g_step != 2 || g_installFailed) {
          DestroyWindow(hWnd);
        }
      } else if (id == IDC_BTN_BACK) {
        if (g_step == 1) {
          UpdateStepUI(0);
        } else if (g_step == 2 && g_installFailed) {
          UpdateStepUI(1);
        }
      } else if (id == IDC_BTN_NEXT) {
        if (g_step == 0) {
          UpdateStepUI(1);
        } else if (g_step == 1) {
          GetWindowTextW(g_editDir, g_installDir, MAX_PATH);
          if (!g_installDir[0]) {
            MessageBoxW(hWnd, L"Por favor ingresa una carpeta de instalación válida.", L"UNAH Score", MB_OK | MB_ICONWARNING);
            break;
          }
          g_optDesktop = (SendMessageW(g_chkDesktop, BM_GETCHECK, 0, 0) == BST_CHECKED) ? 1 : 0;
          g_optStartMenu = (SendMessageW(g_chkStartMenu, BM_GETCHECK, 0, 0) == BST_CHECKED) ? 1 : 0;
          UpdateStepUI(2);
          PostMessageW(hWnd, WM_INSTALL_TICK, 0, 0);
        } else if (g_step == 2 && g_installFailed) {
          PostMessageW(hWnd, WM_INSTALL_TICK, 0, 0);
        } else if (g_step == 3) {
          g_optLaunch = (SendMessageW(g_chkLaunch, BM_GETCHECK, 0, 0) == BST_CHECKED) ? 1 : 0;
          if (g_optLaunch) {
            wchar_t exeDest[MAX_PATH];
            swprintf(exeDest, MAX_PATH, L"%ls\\UNAHScore.exe", g_installDir);
            ShellExecuteW(NULL, L"open", exeDest, NULL, g_installDir, SW_SHOWNORMAL);
          }
          DestroyWindow(hWnd);
        }
      }
      break;
    }

    case WM_CLOSE:
      if (g_step == 2 && !g_installFailed) return 0;
      DestroyWindow(hWnd);
      return 0;

    case WM_DESTROY:
      if (g_fontTitle) DeleteObject(g_fontTitle);
      if (g_fontSub) DeleteObject(g_fontSub);
      if (g_fontBold) DeleteObject(g_fontBold);
      if (g_fontBody) DeleteObject(g_fontBody);
      if (g_fontMono) DeleteObject(g_fontMono);
      if (g_brushBg) DeleteObject(g_brushBg);
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(hWnd, msg, wParam, lParam);
}

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE hPrev, LPWSTR lpCmdLine, int nCmdShow) {
  (void)hPrev;
  g_hInst = hInstance;

  GetModuleFileNameW(NULL, g_selfPath, MAX_PATH);
  wchar_t exeDir[MAX_PATH];
  wcsncpy(exeDir, g_selfPath, MAX_PATH - 1);
  exeDir[MAX_PATH - 1] = L'\0';
  wchar_t *slash = wcsrchr(exeDir, L'\\');
  const wchar_t *exeName = slash ? (slash + 1) : exeDir;
  if (slash) *slash = L'\0';

  if (lpCmdLine && wcsstr(lpCmdLine, L"--uninstall") != NULL) {
    RunUninstall(exeDir);
    return 0;
  }

  // If invoked as the installed UNAHScore.exe (and not forced into --setup), launch the app directly
  if (_wcsicmp(exeName, L"UNAHScore.exe") == 0 && (!lpCmdLine || wcsstr(lpCmdLine, L"--setup") == NULL)) {
    RunInstalledApp(exeDir);
    return 0;
  }

  CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  INITCOMMONCONTROLSEX icc = { sizeof(icc), ICC_PROGRESS_CLASS | ICC_STANDARD_CLASSES };
  InitCommonControlsEx(&icc);

  const wchar_t *clsName = L"UNAHScoreSetupWizardClass";
  WNDCLASSEXW wc;
  ZeroMemory(&wc, sizeof(wc));
  wc.cbSize = sizeof(wc);
  wc.lpfnWndProc = WndProc;
  wc.hInstance = hInstance;
  wc.hCursor = LoadCursorW(NULL, IDC_ARROW);
  wc.hbrBackground = CreateSolidBrush(RGB(248, 250, 252));
  wc.lpszClassName = clsName;
  wc.hIcon = (HICON)LoadImageW(hInstance, MAKEINTRESOURCEW(IDI_APP_ICON), IMAGE_ICON, 32, 32, LR_DEFAULTCOLOR);
  wc.hIconSm = (HICON)LoadImageW(hInstance, MAKEINTRESOURCEW(IDI_APP_ICON), IMAGE_ICON, 16, 16, LR_DEFAULTCOLOR);
  RegisterClassExW(&wc);

  int winW = 548;
  int winH = 412;
  int screenW = GetSystemMetrics(SM_CXSCREEN);
  int screenH = GetSystemMetrics(SM_CYSCREEN);
  int posX = (screenW - winW) / 2;
  int posY = (screenH - winH) / 2;

  HWND hWnd = CreateWindowExW(
    0,
    clsName,
    L"Asistente de Instalación — UNAH Score (Windows 10 / 11)",
    WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX,
    posX,
    posY,
    winW,
    winH,
    NULL,
    NULL,
    hInstance,
    NULL
  );

  if (!hWnd) {
    CoUninitialize();
    return 1;
  }

  ShowWindow(hWnd, nCmdShow);
  UpdateWindow(hWnd);

  MSG msg;
  while (GetMessageW(&msg, NULL, 0, 0) > 0) {
    if (!IsDialogMessageW(hWnd, &msg)) {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
  }

  CoUninitialize();
  return (int)msg.wParam;
}
