import React, { useState } from 'react';
import { Download, Loader2, MonitorDown, Package, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);
  const [isDownloadingWin, setIsDownloadingWin] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handleDownloadWindowsPackage = async () => {
    setIsDownloadingWin(true);
    setDownloadError(null);
    try {
      const resp = await fetch('/api/download-windows-package');
      if (!resp.ok) {
        throw new Error('Gagal mengunduh paket installer Windows.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'LuminaScale-Windows-Installer.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Gagal menyiapkan paket Windows. Pastikan koneksi aktif.'
      );
    } finally {
      setIsDownloadingWin(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2">
        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => void install()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#1A1E27] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#232836] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Pasang Aplikasi PC
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#1A1E27] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#232836] transition-colors whitespace-nowrap shrink-0"
        >
          <MonitorDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          {isIOS ? 'Pasang di iOS' : 'Paket Windows'}
        </button>
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Paket Instalasi Windows LuminaScale"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isIOS
                    ? 'Pasang LuminaScale di iPhone / iPad'
                    : 'Instal LuminaScale di PC Windows 10 / 11'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isIOS
                    ? 'Tambahkan aplikasi ke layar utama untuk akses cepat dan offline.'
                    : 'Unduh paket installer Windows lengkap dengan pintasan Desktop, Start Menu, ikon .ICO, dan kit build .EXE (Electron NSIS).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                aria-label="Tutup dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-slate-600 dark:text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Ketuk tombol <strong>Bagikan (Share)</strong> di bilah Safari.</li>
                <li>Gulir ke bawah dan pilih <strong>Tambah ke Layar Utama</strong>.</li>
                <li>Buka LuminaScale dari layar utama untuk bekerja penuh secara offline.</li>
              </ol>
            ) : (
              <div className="space-y-4">
                {/* Option 1: Direct Windows Installer ZIP */}
                <div className="rounded-lg border border-slate-200 dark:border-[#252A36] bg-slate-50/70 dark:bg-[#0F1218] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Package className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        1. Paket Installer Windows (.zip)
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Windows 10 / 11 x64
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Berisi <span className="font-mono text-slate-800 dark:text-slate-200">Install-LuminaScale.bat</span> (instalasi 1-klik ke Desktop, Start Menu &amp; Windows Apps), <span className="font-mono text-slate-800 dark:text-slate-200">Uninstall-LuminaScale.bat</span>, ikon <span className="font-mono text-slate-800 dark:text-slate-200">LuminaScale.ico</span>, serta folder <span className="font-mono text-slate-800 dark:text-slate-200">electron-kit/</span> untuk kompilasi file <span className="font-mono text-slate-800 dark:text-slate-200">.exe</span> mandiri.
                  </p>
                  {downloadError && (
                    <p className="text-xs text-red-600 dark:text-red-400">{downloadError}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDownloadWindowsPackage()}
                    disabled={isDownloadingWin}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 transition-colors"
                  >
                    {isDownloadingWin ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Menyiapkan Paket Windows...
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        Unduh LuminaScale-Windows-Installer.zip
                      </>
                    )}
                  </button>
                </div>

                {/* Option 2: Native Electron .EXE build command */}
                <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    2. Kompilasi Standalone NSIS Setup (.exe) &amp; Portable (.exe)
                  </p>
                  <p className="leading-relaxed">
                    Di PC Windows dengan Node.js terpasang, jalankan <span className="font-mono text-slate-800 dark:text-slate-200">windows-installer\build-windows-exe.bat</span> atau perintah <span className="font-mono text-slate-800 dark:text-slate-200">npm run build:win</span> pada folder proyek untuk menghasilkan <span className="font-mono text-slate-800 dark:text-slate-200">LuminaScale-Setup-1.0.0-x64-nsis.exe</span>.
                  </p>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2330] transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
