export type UpscaleModel =
  | 'esr-ultra'
  | 'portrait-restore'
  | 'anime-hd'
  | 'document-crisp';

export type ScaleFactor = 2 | 4 | 8;

export type ExportFormat = 'png' | 'jpeg' | 'webp' | 'pdf';

export type PdfPageSize = 'fit' | 'a4' | 'letter';

export type CompareViewMode = 'split' | 'side-by-side' | 'processed' | 'original';

export type WorkspaceTab = 'upscale' | 'converter' | 'vault';

export interface UpscaleSettings {
  model: UpscaleModel;
  scale: ScaleFactor;
  sharpness: number; // 0 - 100
  denoise: number; // 0 - 100
  detailRecovery: number; // 0 - 100
  clarity: number; // 0 - 100
}

export interface EditHistoryEntry {
  id: string;
  timestamp: number;
  label: string;
  settings: UpscaleSettings;
}

export interface AIAnalysisResult {
  category: string;
  recommendedModel: UpscaleModel;
  sharpness: number;
  denoise: number;
  detailRecovery: number;
  clarity: number;
  summary: string;
  source: 'gemini-cloud' | 'local-offline';
}

export interface ImageJob {
  id: string;
  name: string;
  originalDataUrl: string;
  originalWidth: number;
  originalHeight: number;
  originalSizeBytes: number;
  mimeType: string;
  processedDataUrl: string | null;
  outputWidth: number;
  outputHeight: number;
  status: 'idle' | 'processing' | 'done' | 'error';
  progress: number;
  errorMessage?: string;
  settings: UpscaleSettings;
  history: EditHistoryEntry[];
  historyIndex: number;
  aiAnalysis?: AIAnalysisResult;
  createdAt: number;
  isSample?: boolean;
}

export interface UserPreset {
  id: string;
  ownerId: string;
  name: string;
  encrypted: boolean;
  encryptedPayload?: string;
  model: UpscaleModel;
  scale: ScaleFactor;
  sharpness: number;
  denoise: number;
  detailRecovery: number;
  clarity: number;
  createdAtMs: number;
  syncedToCloud: boolean;
}

export interface CloudWorkspaceSnapshot {
  id: string;
  ownerId: string;
  title: string;
  encrypted: boolean;
  encryptedPayload: string;
  itemCount: number;
  formatSummary: string;
  createdAtMs: number;
}

export interface DecryptedSnapshotContent {
  exportedAt: number;
  jobs: Array<{
    name: string;
    originalWidth: number;
    originalHeight: number;
    outputWidth: number;
    outputHeight: number;
    settings: UpscaleSettings;
    historyCount: number;
    thumbnailDataUrl?: string;
  }>;
}

export const DEFAULT_UPSCALE_SETTINGS: UpscaleSettings = {
  model: 'esr-ultra',
  scale: 2,
  sharpness: 62,
  denoise: 24,
  detailRecovery: 48,
  clarity: 18,
};

export const MODEL_DESCRIPTIONS: Record<
  UpscaleModel,
  { label: string; subtitle: string }
> = {
  'esr-ultra': {
    label: 'ESR-Ultra (Foto & Umum)',
    subtitle: 'Super-resolusi progresif untuk fotografi dan tekstur alami',
  },
  'portrait-restore': {
    label: 'Restorasi Potret & Kain',
    subtitle: 'Menjaga detail halus kulit dan serat tanpa halo berlebih',
  },
  'anime-hd': {
    label: 'Ilustrasi & Anime HD',
    subtitle: 'Garis tepi bersih, anti-aliasing halus, warna solid',
  },
  'document-crisp': {
    label: 'Dokumen & Teks Tajam',
    subtitle: 'Acutance tinggi untuk huruf, diagram, dan pindaian cetak',
  },
};
