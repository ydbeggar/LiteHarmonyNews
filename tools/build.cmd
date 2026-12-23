@echo off
rem ===================================================================
rem  LiteHarmonyNews one-click build entry
rem  Runs tools\build.ps1 with -ExecutionPolicy Bypass.
rem  NOTE: keep this file ASCII-only (cmd.exe reads legacy code page).
rem  Usage:
rem    tools\build.cmd                full flow (smoke -> build -> pack -> verify)
rem    tools\build.cmd -SkipSmoke     skip smoke tests
rem    tools\build.cmd -SkipPack      hvigor output only
rem ===================================================================
setlocal
set "PSBIN=pwsh"
where pwsh >nul 2>nul || set "PSBIN=powershell"
"%PSBIN%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
exit /b %ERRORLEVEL%