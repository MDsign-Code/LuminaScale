import React, { useRef, useState } from 'react';
import {
  Archive,
  Check,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Loader2,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type { ImageJob } from '../types';
import { formatBytes } from '../lib/converter';

export const STUDIO_SAMPLES = [
  {
    id: 'sample-batik',
    name: 'potret_pengrajin_batik.jpg',
    label: 'Potret Pengrajin Batik',
    url: '/src/assets/images/sample_portrait_studio_1796445875003.jpg',
  },
  {
    id: 'sample-botanical',
    name: 'makro_embun_pakis.jpg',
    label: 'Makro Embun Daun Pakis',
    url: '/src/assets/images/sample_macro_botanical_1796445876672.jpg',
  },
  {
    id: 'sample-architecture',
    name: 'fasad_katedral_batu.jpg',
    label: 'Fasad Katedral Batu',
    url: '/src/assets/images/sample_architecture_detail_1796445875623.jpg',
  },
] as const;

interface BatchQueueSidebarProps {
  jobs: ImageJob[];
  selectedJobId: string | null;
  isBatchRunning: boolean;
  batchProgressText: string | null;
  isExportingZip: boolean;
  onSelectJob: (id: string) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onLoadSample: (sampleUrl: string, sampleName: string) => void;
  onRemoveJob: (id: string) => void;
  onClearAll: () => void;
  onRunBatchAll: () => void;
  onExportBatchZip: () => void;
}

export const BatchQueueSidebar: React.FC<BatchQueueSidebarProps> = ({
  jobs,
  selectedJobId,
  isBatchRunning,
  batchProgressText,
  isExportingZip,
  onSelectJob,
  onAddFiles,
  onLoadSample,
  onRemoveJob,
  onClearAll,
  onRunBatchAll,
  onExportBatchZip,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const completedCount = jobs.filter((j) => j.status === 'done').length;

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <aside className="w-full lg:w-[276px] shrink-0 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] h-auto lg:h-full">
      {/* Section Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-[#252A36] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            Antrean Batch
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
            {jobs.length} berkas · {completedCount} selesai
          </p>
        </div>
        {jobs.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            disabled={isBatchRunning}
            className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            title="Bersihkan seluruh antrean"
          >
            Bersihkan
          </button>
        )}
      </div>

      {/* Drag & Drop Upload Zone */}
      <div className="p-3.5 border-b border-slate-200 dark:border-[#252A36]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`cursor-pointer rounded-lg border border-dashed px-3 py-3.5 text-center transition-colors ${
            isDragOver
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
              : 'border-slate-300 dark:border-[#2D3445] bg-slate-50/70 dark:bg-[#0F1218] hover:border-blue-500/70'
          }`}
        >
          <input
            ref={inputRef}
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
          <FolderPlus className="w-5 h-5 mx-auto text-blue-600 dark:text-blue-400 mb-1.5" />
          <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
            Seret banyak gambar ke sini
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            PNG, JPG, WebP · Klik untuk memilih berkas
          </p>
        </div>

        {/* Quick Studio Sample Loader */}
        <div className="mt-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            Muat sampel uji resolusi:
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {STUDIO_SAMPLES.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => onLoadSample(sample.url, sample.name)}
                className="group relative rounded-md overflow-hidden border border-slate-200 dark:border-[#252A36] bg-slate-100 dark:bg-[#1A1E27] aspect-[4/3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                title={`Muat sampel: ${sample.label}`}
              >
                <img
                  src={sample.url}
                  alt={sample.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-1 py-1">
                  <span className="block text-[10px] leading-tight text-white truncate">
                    {sample.label.split(' ')[0]}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Scrollable Queue List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E232E] max-h-64 lg:max-h-none">
        {jobs.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2">
            <Layers className="w-6 h-6 mx-auto text-slate-400 dark:text-slate-500" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Antrean batch masih kosong
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Unggah satu atau banyak gambar, atau pilih sampel di atas untuk memulai.
            </p>
          </div>
        ) : (
          jobs.map((job) => {
            const isSelected = job.id === selectedJobId;
            return (
              <div
                key={job.id}
                onClick={() => onSelectJob(job.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectJob(job.id);
                  }
                }}
                className={`group px-3.5 py-2.5 flex items-center gap-3 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-blue-50/80 dark:bg-blue-950/35'
                    : 'hover:bg-slate-50 dark:hover:bg-[#191D26]'
                }`}
              >
                {/* Thumbnail with zero-broken fallback */}
                <div className="w-12 h-12 rounded-md overflow-hidden shrink-0 border border-slate-200 dark:border-[#252A36] bg-slate-100 dark:bg-[#0B0D11] flex items-center justify-center">
                  {job.originalDataUrl ? (
                    <img
                      src={job.processedDataUrl || job.originalDataUrl}
                      alt={job.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-slate-400" />
                  )}
                </div>

                {/* Metadata */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <p
                      className={`text-xs font-medium truncate ${
                        isSelected
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {job.name}
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveJob(job.id);
                      }}
                      disabled={job.status === 'processing'}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-slate-400 hover:text-red-500 transition-opacity disabled:opacity-20"
                      aria-label={`Hapus ${job.name}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {job.originalWidth}×{job.originalHeight} · {formatBytes(job.originalSizeBytes)}
                  </p>

                  {/* Explicit text + icon semantic status */}
                  <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                    {job.status === 'processing' && (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                        <span className="text-blue-600 dark:text-blue-400 font-mono tabular-nums">
                          Memproses {job.progress}%
                        </span>
                      </>
                    )}
                    {job.status === 'done' && (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                          Selesai {job.settings.scale}× ({job.outputWidth}×{job.outputHeight})
                        </span>
                      </>
                    )}
                    {job.status === 'idle' && (
                      <span className="text-slate-500 dark:text-slate-400">
                        Siap · Target {job.settings.scale}×
                      </span>
                    )}
                    {job.status === 'error' && (
                      <span className="text-red-600 dark:text-red-400 truncate">
                        Gagal diproses
                      </span>
                    )}
                  </div>

                  {job.status === 'processing' && (
                    <div className="mt-1.5 h-1 w-full rounded-full bg-slate-200 dark:bg-[#252A36] overflow-hidden">
                      <div
                        className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-150"
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Batch Action Footer */}
      <div className="p-3.5 border-t border-slate-200 dark:border-[#252A36] bg-slate-50/70 dark:bg-[#0F1218] space-y-2">
        {batchProgressText && (
          <p className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400 text-center">
            {batchProgressText}
          </p>
        )}
        <button
          type="button"
          onClick={onRunBatchAll}
          disabled={jobs.length === 0 || isBatchRunning}
          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          {isBatchRunning ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Memproses Batch...
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" />
              Proses Semua Batch ({jobs.length})
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onExportBatchZip}
          disabled={completedCount === 0 || isBatchRunning || isExportingZip}
          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#1A1E27] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          {isExportingZip ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Mengemas ZIP...
            </>
          ) : (
            <>
              <Archive className="w-3.5 h-3.5" />
              Unduh Semua Hasil (ZIP)
            </>
          )}
        </button>

        {jobs.length > 0 && completedCount === 0 && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            Jalankan upscale untuk mengaktifkan ekspor ZIP batch.
          </p>
        )}
      </div>
    </aside>
  );
};
