@echo off
setlocal enabledelayedexpansion
title Build Installer Windows (.EXE) — LuminaScale

echo ============================================================
echo   LuminaScale — Pembuat Installer Windows (.EXE / Portable)
echo ============================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js belum terpasang di PC Windows ini.
  echo Unduh dan pasang Node.js LTS dari https://nodejs.org terlebih dahulu.
  pause
  exit /b 1
)

cd /d "%~dp0\.."

echo [1/3] Memasang dependensi proyek dan Electron Builder...
call npm install
if %errorlevel% neq 0 (
  echo [ERROR] Gagal memasang dependensi npm.
  pause
  exit /b 1
)

call npm install --save-dev electron electron-builder
if %errorlevel% neq 0 (
  echo [ERROR] Gagal memasang electron dan electron-builder.
  pause
  exit /b 1
)

echo.
echo [2/3] Membangun aplikasi produksi (dist)...
call npm run build
if %errorlevel% neq 0 (
  echo [ERROR] Gagal menjalankan npm run build.
  pause
  exit /b 1
)

echo.
echo [3/3] Mengemas Installer Windows NSIS (.exe) dan Portable (.exe)...
call npx electron-builder --win --config electron-builder.yml
if %errorlevel% neq 0 (
  echo [ERROR] Gagal membuat paket installer Windows.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   SELESAI! Berkas installer Windows tersedia di folder:
echo   %cd%\release-windows\
echo ============================================================
explorer "%cd%\release-windows"
pause
