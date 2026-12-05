import React, { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  CloudUpload,
  Download,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type { CloudWorkspaceSnapshot, DecryptedSnapshotContent, ImageJob, UserPreset } from '../types';
import {
  decryptJsonObject,
  encryptJsonObject,
} from '../lib/cryptoVault';
import { triggerBlobDownload } from '../lib/converter';

interface VaultCloudViewProps {
  user: User | null;
  authLoading: boolean;
  isOnline: boolean;
  hasVaultConfigured: boolean;
  vaultUnlocked: boolean;
  vaultPassphrase: string;
  cloudSnapshots: CloudWorkspaceSnapshot[];
  jobs: ImageJob[];
  presets: UserPreset[];
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSetupOrUnlockVault: (passphrase: string) => Promise<void>;
  onLockVault: () => void;
  onSyncEncryptedSnapshot: (title: string) => Promise<void>;
  onDeleteCloudSnapshot: (id: string) => Promise<void>;
  onApplyRestoredSettings: (content: DecryptedSnapshotContent) => void;
}

export const VaultCloudView: React.FC<VaultCloudViewProps> = ({
  user,
  authLoading,
  isOnline,
  hasVaultConfigured,
  vaultUnlocked,
  vaultPassphrase,
  cloudSnapshots,
  jobs,
  presets,
  onSignInGoogle,
  onSignOut,
  onSetupOrUnlockVault,
  onLockVault,
  onSyncEncryptedSnapshot,
  onDeleteCloudSnapshot,
  onApplyRestoredSettings,
}) => {
  const [passInput, setPassInput] = useState('');
  const [snapshotTitle, setSnapshotTitle] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [decryptedPreview, setDecryptedPreview] = useState<{
    id: string;
    title: string;
    data: DecryptedSnapshotContent;
  } | null>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);

  const handleVaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    setVaultNotice(null);
    if (passInput.length < 6) {
      setVaultError('Kata sandi enkripsi minimal 6 karakter.');
      return;
    }
    setIsBusy(true);
    try {
      await onSetupOrUnlockVault(passInput);
      setPassInput('');
      setVaultNotice(
        hasVaultConfigured
          ? 'Brankas AES-256-GCM berhasil dibuka pada sesi ini.'
          : 'Brankas enkripsi AES-256-GCM berhasil diaktifkan. Kata sandi tidak pernah disimpan dalam bentuk teks biasa.'
      );
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Gagal membuka brankas enkripsi.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleUploadSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    setVaultNotice(null);
    if (!vaultUnlocked) {
      setVaultError('Buka atau aktifkan brankas enkripsi terlebih dahulu sebelum menyinkronkan ke cloud.');
      return;
    }
    if (jobs.length === 0) {
      setVaultError('Tambahkan minimal 1 gambar di ruang kerja untuk membuat snapshot terenkripsi.');
      return;
    }
    setIsBusy(true);
    try {
      const label =
        snapshotTitle.trim() ||
        `Sesi Studio ${new Date().toLocaleDateString('id-ID', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })}`;
      await onSyncEncryptedSnapshot(label);
      setSnapshotTitle('');
      setVaultNotice('Snapshot terenkripsi AES-256-GCM berhasil disinkronkan ke cloud.');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Gagal menyinkronkan snapshot ke cloud.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDecryptCloudSnapshot = async (snap: CloudWorkspaceSnapshot) => {
    setVaultError(null);
    setVaultNotice(null);
    if (!vaultUnlocked || !vaultPassphrase) {
      setVaultError('Masukkan dan buka kata sandi brankas terlebih dahulu untuk mendekripsi snapshot cloud.');
      return;
    }
    try {
      const decoded = await decryptJsonObject<DecryptedSnapshotContent>(
        snap.encryptedPayload,
        vaultPassphrase
      );
      setDecryptedPreview({ id: snap.id, title: snap.title, data: decoded });
    } catch (err) {
      setVaultError(
        err instanceof Error
          ? err.message
          : 'Dekripsi gagal. Pastikan kata sandi brankas cocok dengan saat snapshot dibuat.'
      );
    }
  };

  const handleExportLocalEncryptedBackup = async () => {
    setVaultError(null);
    setVaultNotice(null);
    if (!vaultUnlocked || !vaultPassphrase) {
      setVaultError('Aktifkan atau buka brankas terlebih dahulu untuk mengekspor cadangan terenkripsi.');
      return;
    }
    setIsBusy(true);
    try {
      const payload: DecryptedSnapshotContent = {
        exportedAt: Date.now(),
        jobs: jobs.map((j) => ({
          name: j.name,
          originalWidth: j.originalWidth,
          originalHeight: j.originalHeight,
          outputWidth: j.outputWidth,
          outputHeight: j.outputHeight,
          settings: j.settings,
          historyCount: j.history.length,
        })),
      };
      const encryptedText = await encryptJsonObject(payload, vaultPassphrase);
      const blob = new Blob([encryptedText], { type: 'application/octet-stream' });
      triggerBlobDownload(blob, `LuminaScale_Cadangan_${Date.now()}.lumina.enc`);
      setVaultNotice('Berkas cadangan terenkripsi (.lumina.enc) berhasil diunduh.');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Gagal mengekspor cadangan terenkripsi.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleImportLocalEncryptedBackup = async (file: File) => {
    setVaultError(null);
    setVaultNotice(null);
    if (!vaultUnlocked || !vaultPassphrase) {
      setVaultError('Buka brankas dengan kata sandi yang sesuai sebelum mengimpor berkas .lumina.enc.');
      return;
    }
    try {
      const text = await file.text();
      const decoded = await decryptJsonObject<DecryptedSnapshotContent>(text.trim(), vaultPassphrase);
      onApplyRestoredSettings(decoded);
      setVaultNotice(
        `Cadangan terenkripsi berhasil didekripsi (${decoded.jobs.length} konfigurasi gambar diterapkan).`
      );
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Gagal mendekripsi berkas cadangan.');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F4F5F7] dark:bg-[#0B0D11] p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="border-b border-slate-200 dark:border-[#252A36] pb-5 space-y-1">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Brankas Enkripsi AES-256 & Sinkronisasi Cloud
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Lindungi preset, histori edit, dan snapshot sesi kerja Anda dengan enkripsi ujung-ke-ujung (AES-256-GCM + PBKDF2-SHA256) sebelum disimpan lokal atau disinkronkan lintas perangkat.
          </p>
        </div>

        {(vaultError || vaultNotice) && (
          <div
            className={`rounded-lg border px-4 py-3 text-xs font-medium ${
              vaultError
                ? 'border-red-500/40 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                : 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {vaultError || vaultNotice}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Left Column: AES-256-GCM Local & End-to-End Encryption Vault */}
          <div className="rounded-xl border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {vaultUnlocked ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Enkripsi Ujung-ke-Ujung (AES-256-GCM)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {vaultUnlocked
                      ? 'Brankas terbuka · Enkripsi aktif untuk cadangan & sinkronisasi'
                      : hasVaultConfigured
                      ? 'Brankas terkunci · Masukkan kata sandi untuk mendekripsi'
                      : 'Belum diaktifkan · Buat kata sandi brankas lokal Anda'}
                  </p>
                </div>
              </div>
              {vaultUnlocked && (
                <button
                  type="button"
                  onClick={onLockVault}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2330] whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Kunci Brankas
                </button>
              )}
            </div>

            {!vaultUnlocked && (
              <form onSubmit={(e) => void handleVaultSubmit(e)} className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="vault-passphrase"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300 block"
                  >
                    {hasVaultConfigured ? 'Kata Sandi Brankas' : 'Buat Kata Sandi Brankas Baru'}
                  </label>
                  <input
                    id="vault-passphrase"
                    type="password"
                    value={passInput}
                    onChange={(e) => setPassInput(e.target.value)}
                    placeholder="Minimal 6 karakter (hanya disimpan di memori sesi)"
                    className="w-full px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-[#2E3545] bg-slate-50 dark:bg-[#0F1218] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    autoComplete="off"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 transition-colors"
                >
                  {isBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : hasVaultConfigured ? (
                    <Unlock className="w-4 h-4" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  {hasVaultConfigured ? 'Buka Brankas Enkripsi' : 'Aktifkan Enkripsi AES-256-GCM'}
                </button>
              </form>
            )}

            <div className="pt-4 border-t border-slate-200 dark:border-[#252A36] space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Cadangan Berkas Terenkripsi Offline (.lumina.enc)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Simpan atau pulihkan pengaturan batch & histori edit secara aman tanpa koneksi internet.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportLocalEncryptedBackup()}
                  disabled={!vaultUnlocked || jobs.length === 0 || isBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-slate-50 dark:bg-[#0F1218] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2330] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Ekspor .lumina.enc
                </button>
                <button
                  type="button"
                  onClick={() => backupFileRef.current?.click()}
                  disabled={!vaultUnlocked || isBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-slate-50 dark:bg-[#0F1218] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2330] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Impor .lumina.enc
                </button>
                <input
                  ref={backupFileRef}
                  type="file"
                  accept=".enc,.lumina.enc"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void handleImportLocalEncryptedBackup(file);
                      e.target.value = '';
                    }
                  }}
                />
              </div>
            </div>
          </div>

          {/* Right Column: Firebase Cloud Sync Across Devices */}
          <div className="rounded-xl border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cloud className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Sinkronisasi Cloud Lintas Perangkat
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {user
                      ? `Masuk sebagai ${user.displayName || user.email}`
                      : 'Masuk dengan akun Google untuk menyinkronkan preset & snapshot terenkripsi'}
                  </p>
                </div>
              </div>
              {user && (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar
                </button>
              )}
            </div>

            {!user ? (
              <div className="space-y-3 pt-1">
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Semua snapshot ruang kerja dienkripsi lokal di perangkat Anda menggunakan AES-256-GCM sebelum dikirim ke penyimpanan cloud. Akses kembali preset dan histori edit Anda dari PC mana pun.
                </p>
                <button
                  type="button"
                  onClick={() => void onSignInGoogle()}
                  disabled={authLoading || !isOnline}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 transition-colors"
                >
                  {authLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  {isOnline ? 'Masuk dengan Google untuk Sinkronisasi' : 'Butuh Koneksi untuk Masuk Cloud'}
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-[#252A36] bg-slate-50/70 dark:bg-[#0F1218]">
                    <span className="text-slate-500 dark:text-slate-400 block">Preset Tersinkron</span>
                    <span className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5 block">
                      {presets.filter((p) => p.syncedToCloud).length}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-[#252A36] bg-slate-50/70 dark:bg-[#0F1218]">
                    <span className="text-slate-500 dark:text-slate-400 block">Snapshot Cloud</span>
                    <span className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5 block">
                      {cloudSnapshots.length}
                    </span>
                  </div>
                </div>

                {/* Upload New Encrypted Snapshot */}
                <form onSubmit={(e) => void handleUploadSnapshot(e)} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-[#252A36]">
                  <label
                    htmlFor="snapshot-title"
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200 block"
                  >
                    Simpan Snapshot Sesi Terenkripsi ke Cloud
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="snapshot-title"
                      type="text"
                      value={snapshotTitle}
                      onChange={(e) => setSnapshotTitle(e.target.value)}
                      placeholder="Judul sesi (mis. Batch Katalog Produk)..."
                      maxLength={80}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-[#2E3545] bg-slate-50 dark:bg-[#0F1218] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={isBusy || !vaultUnlocked || !isOnline || jobs.length === 0}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                    >
                      <CloudUpload className="w-3.5 h-3.5" />
                      Sinkronkan
                    </button>
                  </div>
                  {!vaultUnlocked && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      Buka brankas AES-256-GCM di kolom kiri untuk mengenkripsi snapshot sebelum diunggah.
                    </p>
                  )}
                </form>

                {/* Synced Snapshots List */}
                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-[#252A36]">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Riwayat Snapshot Cloud
                  </h3>
                  {cloudSnapshots.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                      Belum ada snapshot tersimpan di cloud.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-[#1E232E] border border-slate-200 dark:border-[#252A36] rounded-lg overflow-hidden">
                      {cloudSnapshots.map((snap) => (
                        <div
                          key={snap.id}
                          className="p-3 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-[#0F1218]"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                              {snap.title}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                              {snap.itemCount} gambar · AES-256-GCM ·{' '}
                              {new Date(snap.createdAtMs).toLocaleDateString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleDecryptCloudSnapshot(snap)}
                              disabled={!vaultUnlocked}
                              className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#1A1E27] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] disabled:opacity-40 whitespace-nowrap"
                            >
                              Dekripsi
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteCloudSnapshot(snap.id)}
                              className="p-1.5 text-slate-400 hover:text-red-500 transition-colors"
                              aria-label={`Hapus snapshot ${snap.title}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Decrypted Cloud Snapshot Drawer / Card */}
        {decryptedPreview && (
          <div className="rounded-xl border border-blue-500/40 bg-white dark:bg-[#13161D] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Isi Snapshot Terdekripsi: {decryptedPreview.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {decryptedPreview.data.jobs.length} berkas · Diekspor{' '}
                  {new Date(decryptedPreview.data.exportedAt).toLocaleString('id-ID')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onApplyRestoredSettings(decryptedPreview.data);
                    setVaultNotice(
                      `Pengaturan dari snapshot "${decryptedPreview.title}" berhasil diterapkan ke gambar aktif.`
                    );
                    setDecryptedPreview(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  Terapkan Pengaturan ke Ruang Kerja
                </button>
                <button
                  type="button"
                  onClick={() => setDecryptedPreview(null)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] text-slate-700 dark:text-slate-300"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-t border-slate-200 dark:border-[#252A36]">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#252A36]">
                    <th className="py-2 pr-4 font-medium">Nama Berkas</th>
                    <th className="py-2 px-4 font-medium">Resolusi</th>
                    <th className="py-2 px-4 font-medium">Model & Skala</th>
                    <th className="py-2 pl-4 font-medium text-right">Ketajaman / Noise</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E232E] font-mono tabular-nums">
                  {decryptedPreview.data.jobs.map((item, idx) => (
                    <tr key={`${item.name}-${idx}`}>
                      <td className="py-2 pr-4 font-sans text-slate-900 dark:text-slate-100">
                        {item.name}
                      </td>
                      <td className="py-2 px-4 text-slate-600 dark:text-slate-400">
                        {item.originalWidth}×{item.originalHeight} → {item.outputWidth}×
                        {item.outputHeight}
                      </td>
                      <td className="py-2 px-4 text-slate-700 dark:text-slate-300">
                        {item.settings.model} · {item.settings.scale}×
                      </td>
                      <td className="py-2 pl-4 text-right text-slate-700 dark:text-slate-300">
                        {item.settings.sharpness}% / {item.settings.denoise}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
