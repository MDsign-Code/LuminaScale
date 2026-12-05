import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BASE64_LEN = 3_500_000; // ~2.5 MB preview payload cap

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', aiReady: Boolean(getGeminiClient()) });
  });

  app.get('/api/download-windows-package', async (req, res) => {
    try {
      const SAFE_ORIGIN_RE = /^https?:\/\/[a-zA-Z0-9.-]+(:[0-9]{1,5})?$/;
      const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
      const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : req.protocol || 'https';
      const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const derivedOrigin = rawHost ? `${proto}://${rawHost}` : '';

      let appUrl = 'http://localhost:3000';
      if (envUrl && SAFE_ORIGIN_RE.test(envUrl)) {
        appUrl = envUrl;
      } else if (derivedOrigin && SAFE_ORIGIN_RE.test(derivedOrigin)) {
        appUrl = derivedOrigin;
      }

      const zip = new JSZip();
      const rootFolder = zip.folder('LuminaScale-Windows-Installer');
      if (!rootFolder) {
        res.status(500).json({ error: 'Gagal menyiapkan arsip installer Windows.' });
        return;
      }

      // 1. Native Windows 10/11 One-Click Desktop Installer (.bat)
      const installBat = [
        '@echo off',
        'setlocal enabledelayedexpansion',
        'title Installer LuminaScale untuk Windows',
        '',
        'echo ==========================================================',
        'echo   LuminaScale Studio v1.0.0 — Installer Desktop Windows',
        'echo ==========================================================',
        'echo.',
        '',
        'set "INSTALL_DIR=%LOCALAPPDATA%\\LuminaScale"',
        `set "APP_URL=${appUrl}"`,
        'set "BROWSER_EXE="',
        '',
        'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
        'if not defined BROWSER_EXE if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER_EXE=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
        'if not defined BROWSER_EXE if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER_EXE=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
        'if not defined BROWSER_EXE if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
        '',
        'if not defined BROWSER_EXE (',
        '  echo [ERROR] Microsoft Edge atau Google Chrome tidak ditemukan.',
        '  echo Pasang Microsoft Edge/Chrome atau gunakan folder electron-kit untuk build .EXE mandiri.',
        '  pause',
        '  exit /b 1',
        ')',
        '',
        'echo [1/4] Membuat folder aplikasi di %INSTALL_DIR%...',
        'if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"',
        'if not exist "%INSTALL_DIR%\\profile" mkdir "%INSTALL_DIR%\\profile"',
        'copy /Y "%~dp0LuminaScale.ico" "%INSTALL_DIR%\\LuminaScale.ico" >nul',
        'copy /Y "%~dp0Uninstall-LuminaScale.bat" "%INSTALL_DIR%\\Uninstall-LuminaScale.bat" >nul',
        '',
        'echo [2/4] Membuat launcher desktop standalone...',
        '(',
        '  echo @echo off',
        '  echo start "" "%BROWSER_EXE%" --app="%APP_URL%" --user-data-dir="%INSTALL_DIR%\\profile" --class="LuminaScale"',
        ') > "%INSTALL_DIR%\\LuminaScale.cmd"',
        '',
        'echo [3/4] Membuat pintasan Desktop dan Start Menu...',
        'powershell -NoProfile -ExecutionPolicy Bypass -Command ^',
        '  "$ws = New-Object -ComObject WScript.Shell; ^',
        '   $desktop = [Environment]::GetFolderPath(\'Desktop\'); ^',
        '   $startMenu = [Environment]::GetFolderPath(\'Programs\'); ^',
        '   foreach ($dir in @($desktop, $startMenu)) { ^',
        '     $sc = $ws.CreateShortcut((Join-Path $dir \'LuminaScale.lnk\')); ^',
        '     $sc.TargetPath = $env:BROWSER_EXE; ^',
        '     $sc.Arguments = \'--app=\' + $env:APP_URL + \' --user-data-dir="\' + $env:INSTALL_DIR + \'\\profile"\'; ^',
        '     $sc.IconLocation = (Join-Path $env:INSTALL_DIR \'LuminaScale.ico\'); ^',
        '     $sc.WorkingDirectory = $env:INSTALL_DIR; ^',
        '     $sc.Description = \'LuminaScale — Studio AI Image Upscaler & Konverter\'; ^',
        '     $sc.Save(); ^',
        '   }"',
        '',
        'echo [4/4] Mendaftarkan LuminaScale di Windows Apps ^& Features...',
        'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /v "DisplayName" /t REG_SZ /d "LuminaScale Studio" /f >nul',
        'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /v "DisplayVersion" /t REG_SZ /d "1.0.0" /f >nul',
        'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /v "Publisher" /t REG_SZ /d "LuminaScale Studio" /f >nul',
        'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /v "DisplayIcon" /t REG_SZ /d "%INSTALL_DIR%\\LuminaScale.ico" /f >nul',
        'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /v "InstallLocation" /t REG_SZ /d "%INSTALL_DIR%" /f >nul',
        'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /v "UninstallString" /t REG_SZ /d "\\"%INSTALL_DIR%\\Uninstall-LuminaScale.bat\\"" /f >nul',
        'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /v "NoModify" /t REG_DWORD /d 1 /f >nul',
        'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /v "NoRepair" /t REG_DWORD /d 1 /f >nul',
        '',
        'echo.',
        'echo ==========================================================',
        'echo   INSTALASI BERHASIL!',
        'echo   Pintasan LuminaScale tersedia di Desktop ^& Start Menu.',
        'echo   Membuka LuminaScale Studio sekarang...',
        'echo ==========================================================',
        'start "" "%BROWSER_EXE%" --app="%APP_URL%" --user-data-dir="%INSTALL_DIR%\\profile"',
        'timeout /t 3 >nul',
      ].join('\r\n');

      // 2. Clean Windows Uninstaller (.bat)
      const uninstallBat = [
        '@echo off',
        'setlocal',
        'title Uninstaller LuminaScale untuk Windows',
        'echo Menghapus pintasan dan data instalasi LuminaScale...',
        'del /F /Q "%USERPROFILE%\\Desktop\\LuminaScale.lnk" 2>nul',
        'del /F /Q "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\LuminaScale.lnk" 2>nul',
        'reg delete "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LuminaScale" /f 2>nul',
        'echo.',
        'echo LuminaScale berhasil dihapus dari Windows.',
        'echo Menghapus direktori lokal %LOCALAPPDATA%\\LuminaScale...',
        'start /b "" cmd /c "timeout /t 2 >nul & rmdir /S /Q \"%LOCALAPPDATA%\\LuminaScale\""',
        'exit /b 0',
      ].join('\r\n');

      // 3. README in Indonesian
      const readmeTxt = [
        '================================================================',
        '  LuminaScale Studio v1.0.0 — Paket Instalasi Windows 10 / 11',
        '================================================================',
        '',
        'OPSI 1: INSTALASI CEPAT DESKTOP WINDOWS (1-KLIK, TANPA NODE.JS)',
        '----------------------------------------------------------------',
        '1. Ekstrak seluruh isi file ZIP ini ke folder di PC Windows Anda.',
        '2. Klik ganda berkas "Install-LuminaScale.bat".',
        '3. Installer otomatis akan:',
        '   - Memasang LuminaScale sebagai jendela aplikasi desktop mandiri',
        '   - Membuat pintasan (shortcut) berikon di Desktop & Start Menu',
        '   - Mendaftarkan LuminaScale di Windows Apps & Features',
        '   - Menyimpan cache PWA & IndexedDB agar bekerja penuh saat offline',
        '4. Untuk menghapus aplikasi kapan saja, gunakan Settings > Apps',
        '   di Windows atau jalankan "Uninstall-LuminaScale.bat".',
        '',
        'OPSI 2: BUILD INSTALLER STANDALONE .EXE (ELECTRON + NSIS)',
        '----------------------------------------------------------------',
        'Jika Anda ingin mengompilasi berkas LuminaScale-Setup-1.0.0-x64.exe',
        'dan LuminaScale-Portable.exe dari kode sumber proyek:',
        '1. Pastikan Node.js LTS (https://nodejs.org) terpasang di PC Windows.',
        '2. Unduh kode sumber proyek dan jalankan:',
        '      windows-installer\\build-windows-exe.bat',
        '   atau lewat terminal di direktori proyek:',
        '      npm install',
        '      npm install --save-dev electron electron-builder',
        '      npm run build:win',
        '3. Berkas .exe hasil kompilasi akan muncul di folder "release-windows\\".',
      ].join('\r\n');

      rootFolder.file('Install-LuminaScale.bat', installBat);
      rootFolder.file('Uninstall-LuminaScale.bat', uninstallBat);
      rootFolder.file('CARA-INSTAL-WINDOWS.txt', readmeTxt);

      const iconPath = path.join(__dirname, 'public', 'icon.ico');
      if (fs.existsSync(iconPath)) {
        rootFolder.file('LuminaScale.ico', fs.readFileSync(iconPath));
      }

      // Include Electron EXE build kit inside electron-kit/
      const kitFolder = rootFolder.folder('electron-kit');
      if (kitFolder) {
        const kitFiles: Array<[string, string]> = [
          ['electron/main.cjs', path.join(__dirname, 'electron', 'main.cjs')],
          ['electron/preload.cjs', path.join(__dirname, 'electron', 'preload.cjs')],
          ['electron-builder.yml', path.join(__dirname, 'electron-builder.yml')],
          ['build-windows-exe.bat', path.join(__dirname, 'windows-installer', 'build-windows-exe.bat')],
        ];
        for (const [zipName, diskPath] of kitFiles) {
          if (fs.existsSync(diskPath)) {
            kitFolder.file(zipName, fs.readFileSync(diskPath));
          }
        }
      }

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="LuminaScale-Windows-Installer.zip"'
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (error) {
      console.error('Windows package generation error:', error);
      res.status(500).json({ error: 'Gagal membuat paket installer Windows.' });
    }
  });

  app.post('/api/analyze-image', async (req, res) => {
    try {
      const { imageBase64, mimeType, width, height } = req.body ?? {};

      if (
        typeof imageBase64 !== 'string' ||
        imageBase64.length === 0 ||
        imageBase64.length > MAX_IMAGE_BASE64_LEN
      ) {
        res.status(400).json({ error: 'Payload gambar tidak valid atau melebihi batas ukuran pratinjau.' });
        return;
      }

      if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Format gambar tidak didukung untuk analisis AI.' });
        return;
      }

      const safeWidth = typeof width === 'number' && Number.isFinite(width) && width > 0 ? Math.round(width) : 0;
      const safeHeight = typeof height === 'number' && Number.isFinite(height) && height > 0 ? Math.round(height) : 0;

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Kunci API Gemini belum dikonfigurasi di server. Gunakan mode optimasi lokal offline.',
        });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            {
              text:
                `Analisis kualitas visual gambar ini (${safeWidth}x${safeHeight} px) untuk proses AI Image Upscaling. ` +
                `Identifikasi kategori subjek, tingkat noise/artefak kompresi JPEG, ketajaman tepi, dan rekomendasikan ` +
                `preset mesin terbaik serta nilai slider optimal (0-100) dalam Bahasa Indonesia yang ringkas dan akurat.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                description: 'Kategori visual singkat, misal: Fotografi Potret, Arsitektur, Makro Alam, Ilustrasi, atau Dokumen.',
              },
              recommendedModel: {
                type: Type.STRING,
                enum: ['esr-ultra', 'portrait-restore', 'anime-hd', 'document-crisp'],
                description: 'Preset mesin upscale yang paling cocok.',
              },
              sharpness: {
                type: Type.INTEGER,
                description: 'Tingkat ketajaman optimal antara 20 dan 95.',
              },
              denoise: {
                type: Type.INTEGER,
                description: 'Tingkat reduksi noise optimal antara 5 dan 85.',
              },
              detailRecovery: {
                type: Type.INTEGER,
                description: 'Tingkat pemulihan detail mikro antara 15 dan 90.',
              },
              clarity: {
                type: Type.INTEGER,
                description: 'Tingkat kejelasan warna dan kontras antara 5 dan 60.',
              },
              summary: {
                type: Type.STRING,
                description: 'Ringkasan singkat 1-2 kalimat dalam Bahasa Indonesia menjelaskan alasan rekomendasi.',
              },
            },
            required: [
              'category',
              'recommendedModel',
              'sharpness',
              'denoise',
              'detailRecovery',
              'clarity',
              'summary',
            ],
          },
        },
      });

      const raw = (response.text ?? '').trim();
      if (!raw) {
        res.status(502).json({ error: 'Respons analisis AI kosong.' });
        return;
      }

      const parsed = JSON.parse(raw);
      const clamp = (val: unknown, min: number, max: number, fallback: number) => {
        const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
        return Math.max(min, Math.min(max, n));
      };
      const validModels = new Set(['esr-ultra', 'portrait-restore', 'anime-hd', 'document-crisp']);

      res.json({
        category: typeof parsed.category === 'string' ? parsed.category.slice(0, 60) : 'Fotografi Umum',
        recommendedModel: validModels.has(parsed.recommendedModel) ? parsed.recommendedModel : 'esr-ultra',
        sharpness: clamp(parsed.sharpness, 0, 100, 65),
        denoise: clamp(parsed.denoise, 0, 100, 28),
        detailRecovery: clamp(parsed.detailRecovery, 0, 100, 52),
        clarity: clamp(parsed.clarity, 0, 100, 22),
        summary:
          typeof parsed.summary === 'string'
            ? parsed.summary.slice(0, 260)
            : 'Parameter ketajaman dan reduksi noise telah disesuaikan berdasarkan tekstur gambar.',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Terjadi kesalahan saat menganalisis gambar.';
      console.error('Gemini analyze-image error:', message);
      res.status(500).json({ error: 'Gagal menghubungi layanan analisis AI. Anda tetap dapat menggunakan optimasi lokal.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LuminaScale server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
