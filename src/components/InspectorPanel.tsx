import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Cloud,
  Download,
  History,
  Loader2,
  RotateCcw,
  Sliders,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  ExportFormat,
  ImageJob,
  PdfPageSize,
  ScaleFactor,
  UpscaleModel,
  UpscaleSettings,
  UserPreset,
} from '../types';
import { DEFAULT_UPSCALE_SETTINGS, MODEL_DESCRIPTIONS } from '../types';
import {
  exportSingleImage,
  formatBytes,
  stripFileExtension,
  triggerBlobDownload,
} from '../lib/converter';
import { computeTargetDimensions } from '../lib/upscaleEngine';

interface InspectorPanelProps {
  job: ImageJob | null;
  livePreviewUrl: string | null;
  presets: UserPreset[];
  isSignedIn: boolean;
  onUpdateSettings: (partial: Partial<UpscaleSettings>, historyLabel?: string) => void;
  onRunFullUpscale: () => void;
  onJumpHistory: (index: number) => void;
  onResetOriginal: () => void;
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: UserPreset) => void;
  onDeletePreset: (id: string) => void;
  exportFormat: ExportFormat;
  exportQuality: number;
  pdfPageSize: PdfPageSize;
  onChangeExportFormat: (fmt: ExportFormat) => void;
  onChangeExportQuality: (q: number) => void;
  onChangePdfPageSize: (size: PdfPageSize) => void;
}

type InspectorTab = 'upscale' | 'export' | 'history';

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  job,
  livePreviewUrl,
  presets,
  isSignedIn,
  onUpdateSettings,
  onRunFullUpscale,
  onJumpHistory,
  onResetOriginal,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
  exportFormat,
  exportQuality,
  pdfPageSize,
  onChangeExportFormat,
  onChangeExportQuality,
  onChangePdfPageSize,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('upscale');
  const [presetName, setPresetName] = useState('');
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [estimatedSize, setEstimatedSize] = useState<number | null>(null);
  const [isEstimating, setIsEstimating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  const exportSourceUrl = job?.processedDataUrl || livePreviewUrl || job?.originalDataUrl || null;

  // Compute live real encoded output size whenever format or compression changes on Export tab
  useEffect(() => {
    if (activeTab !== 'export' || !exportSourceUrl) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsEstimating(true);
      try {
        const res = await exportSingleImage(exportSourceUrl, exportFormat, exportQuality, {
          pageSize: pdfPageSize,
          marginMm: 8,
          quality: exportQuality / 100,
        });
        if (!cancelled) {
          setEstimatedSize(res.sizeBytes);
        }
      } catch {
        if (!cancelled) setEstimatedSize(null);
      } finally {
        if (!cancelled) setIsEstimating(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeTab, exportSourceUrl, exportFormat, exportQuality, pdfPageSize]);

  const handleDownloadCurrent = async () => {
    if (!job || !exportSourceUrl) return;
    setIsDownloading(true);
    try {
      const encoded = await exportSingleImage(exportSourceUrl, exportFormat, exportQuality, {
        pageSize: pdfPageSize,
        marginMm: 8,
        quality: exportQuality / 100,
      });
      const base = stripFileExtension(job.name);
      triggerBlobDownload(encoded.blob, `${base}_${job.settings.scale}x.${encoded.extension}`);
    } finally {
      setIsDownloading(false);
    }
  };

  const targetDims = job
    ? computeTargetDimensions(job.originalWidth, job.originalHeight, job.settings.scale)
    : null;

  return (
    <aside className="w-full lg:w-[336px] shrink-0 flex flex-col border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] h-auto lg:h-full">
      {/* Inspector Segmented Tabs */}
      <div className="p-3 border-b border-slate-200 dark:border-[#252A36]">
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F1218] border border-slate-200 dark:border-[#252A36]">
          {(
            [
              { id: 'upscale', label: 'Upscale', icon: Sliders },
              { id: 'export', label: 'Ekspor', icon: Download },
              { id: 'history', label: 'Histori', icon: History },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === id
                  ? 'bg-white dark:bg-[#1F2533] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {!job ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
            Pilih gambar pada antrean batch untuk mengatur parameter upscale, ketajaman, dan ekspor.
          </p>
        ) : activeTab === 'upscale' ? (
          <>
            {/* Scale Factor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Faktor Resolusi
                </label>
                {targetDims && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {targetDims.width}×{targetDims.height} px
                    {targetDims.clamped ? ' (maks 4K)' : ''}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([2, 4, 8] as ScaleFactor[]).map((factor) => (
                  <button
                    key={factor}
                    type="button"
                    onClick={() => onUpdateSettings({ scale: factor }, `Skala diubah ke ${factor}×`)}
                    className={`py-2 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                      job.settings.scale === factor
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-[#252A36] bg-slate-50 dark:bg-[#0F1218] text-slate-700 dark:text-slate-300 hover:border-blue-500/60'
                    }`}
                  >
                    {factor}× HD
                  </button>
                ))}
              </div>
            </div>

            {/* AI Algorithm Model */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                Algoritma Super-Resolusi AI
              </label>
              <div className="space-y-1.5">
                {(Object.keys(MODEL_DESCRIPTIONS) as UpscaleModel[]).map((modelKey) => {
                  const info = MODEL_DESCRIPTIONS[modelKey];
                  const active = job.settings.model === modelKey;
                  return (
                    <button
                      key={modelKey}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ model: modelKey }, `Model diubah: ${info.label}`)
                      }
                      className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35'
                          : 'border-slate-200 dark:border-[#252A36] bg-slate-50/60 dark:bg-[#0F1218] hover:border-slate-300 dark:hover:border-[#343C4E]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-medium ${
                            active
                              ? 'text-blue-700 dark:text-blue-300'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {info.label}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {info.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Adjustable Sharpness & Quality Sliders */}
            <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-[#252A36]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Kontrol Ketajaman & Kejernihan
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings(DEFAULT_UPSCALE_SETTINGS, 'Reset parameter default')
                  }
                  className="text-[11px] text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 transition-colors"
                >
                  Reset
                </button>
              </div>

              {(
                [
                  {
                    key: 'sharpness',
                    label: 'Tingkat Ketajaman (CAS)',
                    hint: 'Mempertajam tepi tanpa artefak halo',
                  },
                  {
                    key: 'denoise',
                    label: 'Reduksi Noise & Blok JPEG',
                    hint: 'Menghaluskan bintik sambil menjaga kontur',
                  },
                  {
                    key: 'detailRecovery',
                    label: 'Pemulihan Detail Mikro',
                    hint: 'Mengembalikan tekstur halus permukaan',
                  },
                  {
                    key: 'clarity',
                    label: 'Kejelasan & Kontras Warna',
                    hint: 'Meningkatkan kejernihan tonal secara alami',
                  },
                ] as const
              ).map((slider) => (
                <div key={slider.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor={`slider-${slider.key}`}
                      className="font-medium text-slate-700 dark:text-slate-300"
                    >
                      {slider.label}
                    </label>
                    <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {job.settings[slider.key]}%
                    </span>
                  </div>
                  <input
                    id={`slider-${slider.key}`}
                    type="range"
                    min={0}
                    max={100}
                    value={job.settings[slider.key]}
                    onChange={(e) =>
                      onUpdateSettings(
                        { [slider.key]: Number(e.target.value) },
                        `${slider.label}: ${e.target.value}%`
                      )
                    }
                    className="w-full studio-slider"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{slider.hint}</p>
                </div>
              ))}
            </div>

            {/* Primary Render Full Resolution CTA */}
            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={onRunFullUpscale}
                disabled={job.status === 'processing'}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 transition-colors"
              >
                {job.status === 'processing' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Merender {job.progress}%...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    Terapkan Upscale Penuh ({job.settings.scale}×)
                  </>
                )}
              </button>

              {!showPresetForm ? (
                <button
                  type="button"
                  onClick={() => setShowPresetForm(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-slate-50 dark:bg-[#0F1218] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1D222E] transition-colors"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Simpan Pengaturan sebagai Preset
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!presetName.trim()) return;
                    onSavePreset(presetName.trim());
                    setPresetName('');
                    setShowPresetForm(false);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Nama preset (mis. Cetak 4K)..."
                    maxLength={64}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-[#2E3545] bg-white dark:bg-[#0F1218] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                  >
                    Simpan
                  </button>
                </form>
              )}
            </div>

            {/* Saved Presets List (Synced via Firebase when logged in) */}
            <div className="pt-3 border-t border-slate-200 dark:border-[#252A36] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Preset Tersimpan
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <Cloud className="w-3 h-3" />
                  {isSignedIn ? 'Tersinkron Cloud' : 'Lokal Offline'}
                </span>
              </div>

              {presets.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Belum ada preset kustom. Simpan kombinasi ketajaman favorit Anda di atas.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {presets.map((preset) => (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-[#252A36] bg-slate-50/70 dark:bg-[#0F1218]"
                    >
                      <button
                        type="button"
                        onClick={() => onApplyPreset(preset)}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {preset.name}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {preset.scale}× · Tajam {preset.sharpness}% · Noise {preset.denoise}%
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePreset(preset.id)}
                        className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                        aria-label={`Hapus preset ${preset.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : activeTab === 'export' ? (
          <>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                Format Ekspor
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'png', label: 'PNG', desc: 'Lossless transparan' },
                    { id: 'jpeg', label: 'JPG', desc: 'Kompresi foto optimal' },
                    { id: 'webp', label: 'WebP', desc: 'Ukuran ringkas modern' },
                    { id: 'pdf', label: 'PDF', desc: 'Siap cetak & dokumen' },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onChangeExportFormat(fmt.id)}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      exportFormat === fmt.id
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35'
                        : 'border-slate-200 dark:border-[#252A36] bg-slate-50/60 dark:bg-[#0F1218] hover:border-slate-300 dark:hover:border-[#343C4E]'
                    }`}
                  >
                    <div
                      className={`text-xs font-mono font-semibold ${
                        exportFormat === fmt.id
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {fmt.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {fmt.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {exportFormat !== 'png' && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#252A36]">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="export-quality"
                    className="font-medium text-slate-700 dark:text-slate-300"
                  >
                    Kualitas Kompresi
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {exportQuality}%
                  </span>
                </div>
                <input
                  id="export-quality"
                  type="range"
                  min={20}
                  max={100}
                  value={exportQuality}
                  onChange={(e) => onChangeExportQuality(Number(e.target.value))}
                  className="w-full studio-slider"
                />
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Ukuran kecil</span>
                  <span>Seimbang (88%)</span>
                  <span>Maksimal</span>
                </div>
              </div>
            )}

            {exportFormat === 'pdf' && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#252A36]">
                <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                  Ukuran Halaman PDF
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'fit', label: 'Sesuai Gambar' },
                      { id: 'a4', label: 'A4' },
                      { id: 'letter', label: 'Letter' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangePdfPageSize(opt.id)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                        pdfPageSize === opt.id
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 dark:border-[#252A36] bg-slate-50 dark:bg-[#0F1218] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Output Summary Metrics */}
            <div className="pt-3 border-t border-slate-200 dark:border-[#252A36] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Resolusi Ekspor</span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                  {job.outputWidth} × {job.outputHeight} px
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Ukuran Asli</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {formatBytes(job.originalSizeBytes)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Perkiraan Output</span>
                <span className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                  {isEstimating
                    ? 'Menghitung...'
                    : estimatedSize !== null
                    ? formatBytes(estimatedSize)
                    : '—'}
                </span>
              </div>
            </div>

            {!job.processedDataUrl && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">
                Tip: Klik "Terapkan Upscale Penuh" terlebih dahulu agar ekspor menggunakan hasil resolusi penuh {job.settings.scale}×.
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleDownloadCurrent()}
              disabled={isDownloading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 transition-colors"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menyiapkan Berkas...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Simpan sebagai {exportFormat.toUpperCase()}
                </>
              )}
            </button>
          </>
        ) : (
          /* Edit History Timeline Tab */
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Histori Perubahan
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Langkah {job.historyIndex + 1} dari {job.history.length}
                </p>
              </div>
              <button
                type="button"
                onClick={onResetOriginal}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-[#252A36] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1D222E] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Asli
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[#1F2532] border border-slate-200 dark:border-[#252A36] rounded-lg overflow-hidden">
              {job.history.map((entry, idx) => {
                const isCurrent = idx === job.historyIndex;
                const isFuture = idx > job.historyIndex;
                const timeText = new Date(entry.timestamp).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onJumpHistory(idx)}
                    className={`w-full text-left px-3 py-2.5 transition-colors flex items-start justify-between gap-2 ${
                      isCurrent
                        ? 'bg-blue-50/80 dark:bg-blue-950/35'
                        : isFuture
                        ? 'opacity-50 hover:opacity-80 bg-white dark:bg-[#13161D]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#181C25] bg-white dark:bg-[#13161D]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-medium truncate ${
                          isCurrent
                            ? 'text-blue-700 dark:text-blue-300'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {idx + 1}. {entry.label}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {entry.settings.scale}× · Tajam {entry.settings.sharpness}% · Noise{' '}
                        {entry.settings.denoise}%
                      </p>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {timeText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
