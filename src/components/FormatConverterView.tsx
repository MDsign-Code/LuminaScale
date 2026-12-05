import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileImage,
  FileText,
  FolderPlus,
  Loader2,
  Square,
} from 'lucide-react';
import type { ExportFormat, ImageJob, PdfPageSize } from '../types';
import {
  createBatchZip,
  createPdfFromImages,
  exportSingleImage,
  formatBytes,
  stripFileExtension,
  triggerBlobDownload,
} from '../lib/converter';

interface FormatConverterViewProps {
  jobs: ImageJob[];
  onAddFiles: (files: FileList | File[]) => void;
}

export const FormatConverterView: React.FC<FormatConverterViewProps> = ({
  jobs,
  onAddFiles,
}) => {
  const [targetFormat, setTargetFormat] = useState<ExportFormat>('pdf');
  const [quality, setQuality] = useState<number>(90);
  const [pdfPageSize, setPdfPageSize] = useState<PdfPageSize>('a4');
  const [pdfMarginMm, setPdfMarginMm] = useState<number>(10);
  const [combinePdf, setCombinePdf] = useState<boolean>(true);
  const [useUpscaledSource, setUseUpscaledSource] = useState<boolean>(true);
  const [deselectedIds, setDeselectedIds] = useState<Set<string>>(new Set());
  const [isConverting, setIsConverting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const selectedJobs = useMemo(
    () => jobs.filter((j) => !deselectedIds.has(j.id)),
    [jobs, deselectedIds]
  );

  const toggleJob = (id: string) => {
    setDeselectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConvert = async () => {
    if (selectedJobs.length === 0) return;
    setIsConverting(true);
    setStatusMessage(null);
    try {
      const items = selectedJobs.map((job) => ({
        name: job.name,
        dataUrl: useUpscaledSource && job.processedDataUrl ? job.processedDataUrl : job.originalDataUrl,
      }));

      const pdfOpts = {
        pageSize: pdfPageSize,
        marginMm: pdfMarginMm,
        quality: quality / 100,
      };

      if (targetFormat === 'pdf' && combinePdf) {
        const pdfBlob = await createPdfFromImages(
          items.map((i) => i.dataUrl),
          pdfOpts
        );
        const fileName =
          items.length === 1
            ? `${stripFileExtension(items[0].name)}.pdf`
            : `LuminaScale_Gabungan_${items.length}_Halaman.pdf`;
        triggerBlobDownload(pdfBlob, fileName);
        setStatusMessage(
          `Berhasil membuat dokumen PDF (${items.length} halaman · ${formatBytes(pdfBlob.size)}).`
        );
      } else if (items.length === 1) {
        const res = await exportSingleImage(items[0].dataUrl, targetFormat, quality, pdfOpts);
        const fileName = `${stripFileExtension(items[0].name)}_converted.${res.extension}`;
        triggerBlobDownload(res.blob, fileName);
        setStatusMessage(
          `Berhasil mengonversi ke ${targetFormat.toUpperCase()} (${formatBytes(res.sizeBytes)}).`
        );
      } else {
        const zipBlob = await createBatchZip(items, targetFormat, quality, pdfOpts);
        triggerBlobDownload(
          zipBlob,
          `LuminaScale_Konversi_${targetFormat.toUpperCase()}_${items.length}_Berkas.zip`
        );
        setStatusMessage(
          `Berhasil mengemas ${items.length} berkas ${targetFormat.toUpperCase()} ke ZIP (${formatBytes(
            zipBlob.size
          )}).`
        );
      }
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : 'Gagal mengonversi gambar. Coba lagi.'
      );
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F4F5F7] dark:bg-[#0B0D11] p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-[#252A36] pb-5">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Konverter Format Gambar (PDF, PNG, JPG, WebP)
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Konversi satu berkas atau seluruh antrean batch sekaligus dengan kompresi optimal dan dukungan penggabungan PDF multi-halaman.
            </p>
          </div>
          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1D222E] transition-colors whitespace-nowrap">
            <FolderPlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Tambah Gambar untuk Konversi
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: File Selection Table */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#252A36] flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Daftar Berkas Sumber ({selectedJobs.length}/{jobs.length} dipilih)
              </span>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setDeselectedIds(new Set())}
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setDeselectedIds(new Set(jobs.map((j) => j.id)))}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Batalkan
                </button>
              </div>
            </div>

            {jobs.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <FileImage className="w-7 h-7 mx-auto text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Belum ada gambar dalam antrean
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Klik "Tambah Gambar untuk Konversi" di kanan atas untuk memilih berkas PNG, JPG, atau WebP.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E232E] max-h-[480px] overflow-y-auto">
                {jobs.map((job) => {
                  const checked = !deselectedIds.has(job.id);
                  const hasUpscaled = Boolean(job.processedDataUrl);
                  return (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => toggleJob(job.id)}
                      className="w-full px-4 py-3 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#191D26] transition-colors"
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <img
                        src={hasUpscaled && useUpscaledSource ? job.processedDataUrl! : job.originalDataUrl}
                        alt={job.name}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded object-cover border border-slate-200 dark:border-[#252A36] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {job.name}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {hasUpscaled && useUpscaledSource
                            ? `${job.outputWidth}×${job.outputHeight} px (Hasil AI ${job.settings.scale}×)`
                            : `${job.originalWidth}×${job.originalHeight} px (Asli)`}
                          {' · '}
                          {formatBytes(job.originalSizeBytes)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Format & Compression Settings */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] p-5 space-y-5">
            <div className="space-y-2.5">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                Format Tujuan
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'pdf', title: 'PDF Dokumen', desc: 'Siap cetak & arsip multi-halaman', icon: FileText },
                    { id: 'png', title: 'PNG Lossless', desc: 'Kualitas penuh tanpa kompresi', icon: FileImage },
                    { id: 'jpeg', title: 'JPG Optimal', desc: 'Kompatibel universal, hemat ruang', icon: FileImage },
                    { id: 'webp', title: 'WebP Ringkas', desc: 'Kompresi tinggi untuk web modern', icon: FileImage },
                  ] as const
                ).map(({ id, title, desc, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTargetFormat(id)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      targetFormat === id
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35'
                        : 'border-slate-200 dark:border-[#252A36] bg-slate-50/70 dark:bg-[#0F1218] hover:border-slate-300 dark:hover:border-[#343C4E]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon
                        className={`w-3.5 h-3.5 ${
                          targetFormat === id
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      <span
                        className={`text-xs font-semibold ${
                          targetFormat === id
                            ? 'text-blue-700 dark:text-blue-300'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      {desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Source preference */}
            <label className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-[#252A36] cursor-pointer">
              <div>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Gunakan hasil AI Upscale jika tersedia
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Otomatis memakai versi beresolusi tinggi untuk gambar yang sudah diproses.
                </p>
              </div>
              <input
                type="checkbox"
                checked={useUpscaledSource}
                onChange={(e) => setUseUpscaledSource(e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>

            {/* Compression quality */}
            {targetFormat !== 'png' && (
              <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-[#252A36]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Kualitas Kompresi
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {quality}%
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full studio-slider"
                />
              </div>
            )}

            {/* PDF layout options */}
            {targetFormat === 'pdf' && (
              <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-[#252A36]">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                    Ukuran Halaman PDF
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'a4', label: 'A4' },
                        { id: 'letter', label: 'Letter' },
                        { id: 'fit', label: 'Pas Gambar' },
                      ] as const
                    ).map((size) => (
                      <button
                        key={size.id}
                        type="button"
                        onClick={() => setPdfPageSize(size.id)}
                        className={`py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          pdfPageSize === size.id
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 dark:border-[#252A36] bg-slate-50 dark:bg-[#0F1218] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {size.label}
                      </button>
                    ))}
                  </div>
                </div>

                {pdfPageSize !== 'fit' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300">Margin Halaman</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {pdfMarginMm} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={25}
                      value={pdfMarginMm}
                      onChange={(e) => setPdfMarginMm(Number(e.target.value))}
                      className="w-full studio-slider"
                    />
                  </div>
                )}

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    Gabungkan semua gambar terpilih menjadi 1 berkas PDF
                  </span>
                  <input
                    type="checkbox"
                    checked={combinePdf}
                    onChange={(e) => setCombinePdf(e.target.checked)}
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                </label>
              </div>
            )}

            {statusMessage && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
                {statusMessage}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleConvert()}
              disabled={selectedJobs.length === 0 || isConverting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 transition-colors"
            >
              {isConverting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Mengonversi {selectedJobs.length} Berkas...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Konversi & Unduh {selectedJobs.length} Berkas ({targetFormat.toUpperCase()})
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
