import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Columns2,
  Eye,
  ImagePlus,
  Loader2,
  Maximize2,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CompareViewMode, ImageJob } from '../types';
import { MODEL_DESCRIPTIONS } from '../types';

interface ComparisonViewportProps {
  job: ImageJob | null;
  livePreviewUrl: string | null;
  isRenderingPreview: boolean;
  isAnalyzingAI: boolean;
  isOnline: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAnalyzeAI: () => void;
  onTriggerUpload: () => void;
  onLoadDefaultSample: () => void;
}

export const ComparisonViewport: React.FC<ComparisonViewportProps> = ({
  job,
  livePreviewUrl,
  isRenderingPreview,
  isAnalyzingAI,
  isOnline,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onAnalyzeAI,
  onTriggerUpload,
  onLoadDefaultSample,
}) => {
  const [viewMode, setViewMode] = useState<CompareViewMode>('split');
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [zoom, setZoom] = useState<number>(1);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const afterImageSrc = livePreviewUrl || job?.processedDataUrl || job?.originalDataUrl || '';

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(2, Math.min(98, pct)));
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingSplit, updateSplitFromClientX]);

  if (!job) {
    return (
      <section className="flex-1 flex flex-col items-center justify-center p-8 bg-[#F4F5F7] dark:bg-[#0B0D11]">
        <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl mx-auto bg-blue-600/10 dark:bg-blue-500/15 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <ImagePlus className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Mulai Upscale Gambar Tanpa Pecah
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Unggah satu atau banyak gambar untuk memperbesar resolusi hingga 8× dengan pratinjau perbandingan real-time dan ketajaman yang dapat diatur.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onTriggerUpload}
              className="px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              Pilih Gambar dari PC
            </button>
            <button
              type="button"
              onClick={onLoadDefaultSample}
              className="px-4 py-2.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-slate-50 dark:bg-[#1A1E27] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] transition-colors whitespace-nowrap"
            >
              Coba Foto Sampel
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="flex-1 min-w-0 flex flex-col bg-[#ECEEF2] dark:bg-[#0B0D11] h-full overflow-hidden">
      {/* Viewport Toolbar */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] flex flex-wrap items-center justify-between gap-3">
        {/* View Mode Segmented Control */}
        <div
          className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F1218] border border-slate-200 dark:border-[#252A36]"
          role="tablist"
          aria-label="Mode Pratinjau Perbandingan"
        >
          {(
            [
              { id: 'split', label: 'Geser Split', icon: SlidersHorizontal },
              { id: 'side-by-side', label: 'Berdampingan', icon: Columns2 },
              { id: 'processed', label: 'Hasil AI', icon: Eye },
              { id: 'original', label: 'Asli', icon: Maximize2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={viewMode === id}
              onClick={() => setViewMode(id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === id
                  ? 'bg-white dark:bg-[#1F2533] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Center/Right Precision Controls: Undo/Redo, Zoom, AI Auto-Tune */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center border border-slate-200 dark:border-[#252A36] rounded-lg overflow-hidden bg-slate-50 dark:bg-[#0F1218]">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Batalkan perubahan (Ctrl+Z)"
              aria-label="Batalkan perubahan"
              className="p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1F2533] disabled:opacity-35 transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-slate-200 dark:bg-[#252A36]" />
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Ulangi perubahan (Ctrl+Y)"
              aria-label="Ulangi perubahan"
              className="p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1F2533] disabled:opacity-35 transition-colors"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Zoom Selector */}
          <div className="inline-flex items-center border border-slate-200 dark:border-[#252A36] rounded-lg overflow-hidden bg-slate-50 dark:bg-[#0F1218]">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.5).toFixed(1))))}
              aria-label="Perkecil pratinjau"
              className="p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1F2533] transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-2 py-1 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1F2533] whitespace-nowrap"
              title="Reset zoom ke pas layar"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
              aria-label="Perbesar pratinjau"
              className="p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1F2533] transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Smart AI Auto-Optimize */}
          <button
            type="button"
            onClick={onAnalyzeAI}
            disabled={isAnalyzingAI || job.status === 'processing'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-blue-600/30 bg-blue-600/10 text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            {isAnalyzingAI ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isAnalyzingAI
              ? 'Menganalisis...'
              : isOnline
              ? 'Optimasi AI Otomatis'
              : 'Optimasi Lokal Offline'}
          </button>
        </div>
      </div>

      {/* Optional AI Analysis Insight Strip (Unboxed clean bar) */}
      {job.aiAnalysis && (
        <div className="px-4 py-2 border-b border-slate-200 dark:border-[#252A36] bg-blue-50/60 dark:bg-[#101726] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 min-w-0">
            <span className="font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
              {job.aiAnalysis.category}
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="truncate">{job.aiAnalysis.summary}</span>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {job.aiAnalysis.source === 'gemini-cloud' ? 'Analisis AI Cloud' : 'Analisis Lokal Offline'}
          </span>
        </div>
      )}

      {/* Main Interactive Canvas Viewport */}
      <div className="flex-1 relative overflow-auto studio-checkerboard flex items-center justify-center p-6">
        {viewMode === 'side-by-side' ? (
          <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            <div className="flex flex-col rounded-lg overflow-hidden border border-slate-300 dark:border-[#252A36] bg-white dark:bg-[#13161D]">
              <div className="px-3 py-1.5 border-b border-slate-200 dark:border-[#252A36] flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Sebelum (Asli)</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {job.originalWidth}×{job.originalHeight} px
                </span>
              </div>
              <div className="flex-1 overflow-auto flex items-center justify-center p-2 min-h-[280px]">
                <img
                  src={job.originalDataUrl}
                  alt={`Asli: ${job.name}`}
                  referrerPolicy="no-referrer"
                  className="max-h-[56vh] object-contain transition-transform duration-150"
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                />
              </div>
            </div>

            <div className="flex flex-col rounded-lg overflow-hidden border border-slate-300 dark:border-[#252A36] bg-white dark:bg-[#13161D]">
              <div className="px-3 py-1.5 border-b border-slate-200 dark:border-[#252A36] flex items-center justify-between text-xs">
                <span className="font-medium text-blue-700 dark:text-blue-400">
                  Sesudah (AI Upscale {job.settings.scale}×)
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {job.outputWidth}×{job.outputHeight} px
                </span>
              </div>
              <div className="flex-1 overflow-auto flex items-center justify-center p-2 min-h-[280px] relative">
                <img
                  src={afterImageSrc}
                  alt={`Hasil AI: ${job.name}`}
                  referrerPolicy="no-referrer"
                  className="max-h-[56vh] object-contain transition-transform duration-150"
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                />
              </div>
            </div>
          </div>
        ) : (
          <div
            ref={containerRef}
            onPointerDown={(e) => {
              if (viewMode === 'split') {
                setIsDraggingSplit(true);
                updateSplitFromClientX(e.clientX);
              }
            }}
            className={`relative inline-block rounded-lg overflow-hidden border border-slate-300 dark:border-[#2A3140] shadow-lg select-none ${
              viewMode === 'split' ? 'cursor-ew-resize' : 'cursor-default'
            }`}
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isDraggingSplit ? 'none' : 'transform 0.16s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {/* Base layer: Processed AI Upscaled Result (or Original if viewMode === 'original') */}
            <img
              src={viewMode === 'original' ? job.originalDataUrl : afterImageSrc}
              alt={job.name}
              referrerPolicy="no-referrer"
              draggable={false}
              className="block max-w-[min(64vw,860px)] max-h-[62vh] w-auto h-auto object-contain"
            />

            {/* Split Overlay: Original Image clipped on the left side */}
            {viewMode === 'split' && (
              <>
                <div
                  className="absolute inset-0 overflow-hidden pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                >
                  <img
                    src={job.originalDataUrl}
                    alt={`Asli: ${job.name}`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="w-full h-full object-contain"
                  />
                </div>

                {/* Split Divider Hairline + Precision Handle */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.65)] pointer-events-none"
                  style={{ left: `${splitPercent}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-slate-900 shadow-md border border-slate-300 flex items-center justify-center">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </div>
                </div>

                {/* Contrast-scrimmed corner labels */}
                <div className="absolute top-3 left-3 pointer-events-none px-2.5 py-1 rounded bg-black/70 text-[11px] font-medium text-white backdrop-blur-xs">
                  Sebelum ({job.originalWidth}×{job.originalHeight})
                </div>
                <div className="absolute top-3 right-3 pointer-events-none px-2.5 py-1 rounded bg-blue-600/85 text-[11px] font-medium text-white backdrop-blur-xs">
                  Sesudah AI {job.settings.scale}× ({job.outputWidth}×{job.outputHeight})
                </div>
              </>
            )}
          </div>
        )}

        {/* Real-time preview / full processing progress overlay */}
        {(isRenderingPreview || job.status === 'processing') && (
          <div className="absolute bottom-5 right-5 flex items-center gap-2 rounded-lg border border-slate-200 dark:border-[#252A36] bg-white/95 dark:bg-[#13161D]/95 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 shadow-md">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
            <span className="font-mono tabular-nums">
              {job.status === 'processing'
                ? `Merender resolusi penuh (${job.progress}%)`
                : 'Memperbarui pratinjau real-time...'}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Precision Spec Bar (Clean unboxed tabular metadata) */}
      <div className="px-4 py-2 border-t border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex items-center gap-2 min-w-0 font-mono tabular-nums">
          <span className="font-sans font-medium text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
            {job.name}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {job.originalWidth}×{job.originalHeight} → {job.outputWidth}×{job.outputHeight} px
          </span>
          <span aria-hidden="true">·</span>
          <span>{job.settings.scale}×</span>
        </div>
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <span className="font-sans">{MODEL_DESCRIPTIONS[job.settings.model].label}</span>
          <span aria-hidden="true">·</span>
          <span>Ketajaman {job.settings.sharpness}%</span>
          <span aria-hidden="true">·</span>
          <span>Reduksi Noise {job.settings.denoise}%</span>
        </div>
      </div>
    </section>
  );
};
