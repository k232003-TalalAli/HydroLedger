@echo off
title HydroLedger leak Sector_C
cd /d "%~dp0"
echo Running leak trigger...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0trigger-leak-sector-c.ps1"
echo.
echo Exit code: %ERRORLEVEL%
echo.
pause
