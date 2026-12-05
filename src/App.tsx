import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Cloud,
  CloudOff,
  Lock,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type {
  AIAnalysisResult,
  CloudWorkspaceSnapshot,
  DecryptedSnapshotContent,
  ExportFormat,
  ImageJob,
  PdfPageSize,
  UpscaleSettings,
  UserPreset,
  WorkspaceTab,
} from './types';
import { DEFAULT_UPSCALE_SETTINGS } from './types';
import {
  analyzeImageLocally,
  computeTargetDimensions,
  createCompactPreviewBase64,
  loadImageElement,
  loadSampleAsDataUrl,
  processImageUpscale,
} from './lib/upscaleEngine';
import { createBatchZip, triggerBlobDownload } from './lib/converter';
import {
  createVaultVerifier,
  encryptJsonObject,
  verifyVaultPassphrase,
} from './lib/cryptoVault';
import {
  deleteOfflinePreset,
  getMetaValue,
  loadOfflineJobs,
  loadOfflinePresets,
  saveOfflineJobs,
  saveOfflinePreset,
  setMetaValue,
} from './lib/offlineStorage';
import {
  auth,
  deletePresetFromCloud,
  deleteSnapshotFromCloud,
  ensureUserVaultProfile,
  saveEncryptedSnapshotToCloud,
  savePresetToCloud,
  signInWithGoogle,
  signOutCloud,
  subscribeCloudPresets,
  subscribeCloudSnapshots,
  syncThemeToCloud,
  syncVaultVerifierToCloud,
} from './lib/firebase';
import { BatchQueueSidebar, STUDIO_SAMPLES } from './components/BatchQueueSidebar';
import { ComparisonViewport } from './components/ComparisonViewport';
import { InspectorPanel } from './components/InspectorPanel';
import { FormatConverterView } from './components/FormatConverterView';
import { VaultCloudView } from './components/VaultCloudView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useOnlineStatus } from './hooks/useOnlineStatus';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const globalFileInputRef = useRef<HTMLInputElement>(null);

  // Navigation & Theme
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('upscale');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('luminascale-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // Workspace Batch Jobs
  const [jobs, setJobs] = useState<ImageJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  // Real-time Live Preview State
  const [livePreviewUrl, setLivePreviewUrl] = useState<string | null>(null);
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);

  // Batch & Export State
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [exportQuality, setExportQuality] = useState<number>(92);
  const [pdfPageSize, setPdfPageSize] = useState<PdfPageSize>('fit');

  // Toast Feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Encryption Vault State (Passphrase kept strictly in JS memory, never written to storage)
  const [vaultVerifier, setVaultVerifier] = useState<string>('');
  const [vaultPassphrase, setVaultPassphrase] = useState<string>('');
  const vaultUnlocked = Boolean(vaultPassphrase);

  // Firebase Auth & Cloud Sync State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [localPresets, setLocalPresets] = useState<UserPreset[]>([]);
  const [cloudPresets, setCloudPresets] = useState<UserPreset[]>([]);
  const [cloudSnapshots, setCloudSnapshots] = useState<CloudWorkspaceSnapshot[]>([]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3400);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('luminascale-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (user && isOnline) {
      void syncThemeToCloud(user, next).catch(() => {});
    }
  };

  // Load sample image helper
  const loadSampleIntoQueue = useCallback(async (sampleUrl: string, sampleName: string) => {
    try {
      const sample = await loadSampleAsDataUrl(sampleUrl, 720);
      const settings: UpscaleSettings = { ...DEFAULT_UPSCALE_SETTINGS };
      const target = computeTargetDimensions(sample.width, sample.height, settings.scale);
      const newJob: ImageJob = {
        id: makeId('job'),
        name: sampleName,
        originalDataUrl: sample.dataUrl,
        originalWidth: sample.width,
        originalHeight: sample.height,
        originalSizeBytes: sample.sizeBytes,
        mimeType: 'image/jpeg',
        processedDataUrl: null,
        outputWidth: target.width,
        outputHeight: target.height,
        status: 'idle',
        progress: 0,
        settings,
        history: [
          {
            id: makeId('hist'),
            timestamp: Date.now(),
            label: 'Gambar sampel dimuat',
            settings: { ...settings },
          },
        ],
        historyIndex: 0,
        createdAt: Date.now(),
        isSample: true,
      };
      setJobs((prev) => [...prev, newJob]);
      setSelectedJobId(newJob.id);
    } catch {
      showToast('Gagal memuat gambar sampel.');
    }
  }, [showToast]);

  // Initial offline hydration from IndexedDB (and auto-load primary studio sample on first visit)
  useEffect(() => {
    let active = true;
    (async () => {
      const [savedJobs, savedPresets, savedVerifier] = await Promise.all([
        loadOfflineJobs(),
        loadOfflinePresets(),
        getMetaValue<string>('vault_verifier'),
      ]);
      if (!active) return;

      setLocalPresets(savedPresets);
      if (savedVerifier) {
        setVaultVerifier(savedVerifier);
      }

      if (savedJobs.length > 0) {
        setJobs(savedJobs);
        setSelectedJobId(savedJobs[0].id);
      } else {
        // Auto-load primary documentary portrait sample so user sees live before/after immediately
        const first = STUDIO_SAMPLES[0];
        await loadSampleIntoQueue(first.url, first.name);
      }
      setIsHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, [loadSampleIntoQueue]);

  // Persist jobs offline (debounced) whenever jobs change
  useEffect(() => {
    if (!isHydrated) return;
    const t = window.setTimeout(() => {
      void saveOfflineJobs(jobs);
    }, 500);
    return () => window.clearTimeout(t);
  }, [jobs, isHydrated]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        try {
          const profile = await ensureUserVaultProfile(nextUser, {
            theme,
            encryptionEnabled: Boolean(vaultVerifier),
            vaultVerifier,
          });
          if (profile.vaultVerifier && !vaultVerifier) {
            setVaultVerifier(profile.vaultVerifier);
            await setMetaValue('vault_verifier', profile.vaultVerifier);
          }
          if (profile.theme && profile.theme !== theme) {
            setTheme(profile.theme);
          }
        } catch (err) {
          console.error('Failed ensuring cloud profile:', err);
        }
      } else {
        setCloudPresets([]);
        setCloudSnapshots([]);
      }
    });
    return unsub;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Subscribe to Firestore Presets & Encrypted Snapshots when authenticated
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubPresets = subscribeCloudPresets(
      uid,
      (items) => setCloudPresets(items),
      (err) => console.error('Cloud presets sync error:', err.message)
    );
    const unsubSnapshots = subscribeCloudSnapshots(
      uid,
      (items) => setCloudSnapshots(items),
      (err) => console.error('Cloud snapshots sync error:', err.message)
    );
    return () => {
      unsubPresets();
      unsubSnapshots();
    };
  }, [authReady, uid]);

  // Merge cloud + local presets cleanly (deduplicated by ID)
  const mergedPresets = useMemo(() => {
    const map = new Map<string, UserPreset>();
    for (const p of localPresets) map.set(p.id, p);
    for (const p of cloudPresets) map.set(p.id, p);
    return Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [localPresets, cloudPresets]);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? null,
    [jobs, selectedJobId]
  );

  // Real-Time Debounced Preview Engine: renders authentic pixel-level CAS sharpening, denoise & detail recovery
  // so users immediately see real-time comparison changes before saving!
  const previewSettingsSignature = selectedJob
    ? `${selectedJob.id}|${selectedJob.settings.model}|${selectedJob.settings.scale}|${selectedJob.settings.sharpness}|${selectedJob.settings.denoise}|${selectedJob.settings.detailRecovery}|${selectedJob.settings.clarity}`
    : '';

  useEffect(() => {
    if (!selectedJob) {
      setLivePreviewUrl(null);
      return;
    }

    // If full resolution is already rendered for current settings, show it directly
    if (selectedJob.status === 'done' && selectedJob.processedDataUrl) {
      setLivePreviewUrl(selectedJob.processedDataUrl);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsRenderingPreview(true);
      try {
        // Fast high-fidelity real-time preview capped at 1120px edge for sub-250ms interactive response
        const res = await processImageUpscale(
          selectedJob.originalDataUrl,
          selectedJob.settings,
          undefined,
          1120
        );
        if (!cancelled) {
          setLivePreviewUrl(res.dataUrl);
        }
      } catch {
        // Keep previous preview on transient error
      } finally {
        if (!cancelled) {
          setIsRenderingPreview(false);
        }
      }
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [previewSettingsSignature, selectedJob?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Add uploaded files to Batch Queue
  const handleAddFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) {
        showToast('Pilih berkas gambar berformat PNG, JPG, atau WebP.');
        return;
      }

      const added: ImageJob[] = [];
      for (const file of files) {
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
            reader.readAsDataURL(file);
          });
          const img = await loadImageElement(dataUrl);
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          const settings: UpscaleSettings = { ...DEFAULT_UPSCALE_SETTINGS };
          const target = computeTargetDimensions(w, h, settings.scale);
          added.push({
            id: makeId('job'),
            name: file.name,
            originalDataUrl: dataUrl,
            originalWidth: w,
            originalHeight: h,
            originalSizeBytes: file.size,
            mimeType: file.type || 'image/png',
            processedDataUrl: null,
            outputWidth: target.width,
            outputHeight: target.height,
            status: 'idle',
            progress: 0,
            settings,
            history: [
              {
                id: makeId('hist'),
                timestamp: Date.now(),
                label: 'Gambar asli diunggah',
                settings: { ...settings },
              },
            ],
            historyIndex: 0,
            createdAt: Date.now(),
          });
        } catch {
          showToast(`Gagal memuat ${file.name}.`);
        }
      }

      if (added.length > 0) {
        setJobs((prev) => [...prev, ...added]);
        setSelectedJobId(added[0].id);
        showToast(`${added.length} gambar ditambahkan ke antrean batch.`);
      }
    },
    [showToast]
  );

  // Update active image settings + record Edit History
  const handleUpdateSettings = useCallback(
    (partial: Partial<UpscaleSettings>, historyLabel?: string) => {
      if (!selectedJobId) return;
      setJobs((prev) =>
        prev.map((job) => {
          if (job.id !== selectedJobId) return job;
          const nextSettings: UpscaleSettings = { ...job.settings, ...partial };
          const target = computeTargetDimensions(
            job.originalWidth,
            job.originalHeight,
            nextSettings.scale
          );

          // Coalesce rapid slider drags of the same parameter into one clean history step within 900ms
          const now = Date.now();
          const baseHistory = job.history.slice(0, job.historyIndex + 1);
          const lastEntry = baseHistory[baseHistory.length - 1];
          const label = historyLabel || 'Penyesuaian parameter';
          const sameSliderBurst =
            lastEntry &&
            now - lastEntry.timestamp < 900 &&
            lastEntry.label.split(':')[0] === label.split(':')[0];

          const nextHistory = sameSliderBurst
            ? [
                ...baseHistory.slice(0, -1),
                { ...lastEntry, timestamp: now, label, settings: { ...nextSettings } },
              ]
            : [
                ...baseHistory.slice(-29),
                {
                  id: makeId('hist'),
                  timestamp: now,
                  label,
                  settings: { ...nextSettings },
                },
              ];

          return {
            ...job,
            settings: nextSettings,
            outputWidth: target.width,
            outputHeight: target.height,
            status: 'idle',
            processedDataUrl: null,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        })
      );
    },
    [selectedJobId]
  );

  // Undo / Redo / Jump History
  const handleJumpHistory = useCallback(
    (targetIndex: number) => {
      if (!selectedJobId) return;
      setJobs((prev) =>
        prev.map((job) => {
          if (job.id !== selectedJobId) return job;
          if (targetIndex < 0 || targetIndex >= job.history.length) return job;
          const entry = job.history[targetIndex];
          const target = computeTargetDimensions(
            job.originalWidth,
            job.originalHeight,
            entry.settings.scale
          );
          return {
            ...job,
            settings: { ...entry.settings },
            outputWidth: target.width,
            outputHeight: target.height,
            status: 'idle',
            processedDataUrl: null,
            historyIndex: targetIndex,
          };
        })
      );
    },
    [selectedJobId]
  );

  const canUndo = Boolean(selectedJob && selectedJob.historyIndex > 0);
  const canRedo = Boolean(selectedJob && selectedJob.historyIndex < selectedJob.history.length - 1);

  const handleUndo = useCallback(() => {
    if (selectedJob && selectedJob.historyIndex > 0) {
      handleJumpHistory(selectedJob.historyIndex - 1);
    }
  }, [selectedJob, handleJumpHistory]);

  const handleRedo = useCallback(() => {
    if (selectedJob && selectedJob.historyIndex < selectedJob.history.length - 1) {
      handleJumpHistory(selectedJob.historyIndex + 1);
    }
  }, [selectedJob, handleJumpHistory]);

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Run Full-Resolution Upscale on a single job
  const runUpscaleForJob = useCallback(async (jobToProcess: ImageJob): Promise<boolean> => {
    setJobs((prev) =>
      prev.map((j) =>
        j.id === jobToProcess.id ? { ...j, status: 'processing', progress: 5, errorMessage: undefined } : j
      )
    );
    try {
      const result = await processImageUpscale(
        jobToProcess.originalDataUrl,
        jobToProcess.settings,
        (progress) => {
          setJobs((prev) =>
            prev.map((j) => (j.id === jobToProcess.id ? { ...j, progress } : j))
          );
        }
      );

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== jobToProcess.id) return j;
          const nextHistory = [
            ...j.history.slice(0, j.historyIndex + 1).slice(-29),
            {
              id: makeId('hist'),
              timestamp: Date.now(),
              label: `Render penuh ${j.settings.scale}× (${result.width}×${result.height})`,
              settings: { ...j.settings },
            },
          ];
          return {
            ...j,
            processedDataUrl: result.dataUrl,
            outputWidth: result.width,
            outputHeight: result.height,
            status: 'done',
            progress: 100,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        })
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal merender gambar.';
      setJobs((prev) =>
        prev.map((j) =>
          j.id === jobToProcess.id ? { ...j, status: 'error', progress: 0, errorMessage: msg } : j
        )
      );
      return false;
    }
  }, []);

  const handleRunFullUpscaleCurrent = async () => {
    if (!selectedJob) return;
    const ok = await runUpscaleForJob(selectedJob);
    if (ok) {
      showToast(`Upscale ${selectedJob.settings.scale}× selesai tanpa pecah.`);
    }
  };

  // Batch Processing Queue Execution
  const handleRunBatchAll = async () => {
    if (jobs.length === 0 || isBatchRunning) return;
    setIsBatchRunning(true);
    let done = 0;
    const snapshotJobs = [...jobs];
    for (let i = 0; i < snapshotJobs.length; i++) {
      setBatchProgressText(`Batch ${i + 1} / ${snapshotJobs.length}: ${snapshotJobs[i].name}`);
      const ok = await runUpscaleForJob(snapshotJobs[i]);
      if (ok) done++;
    }
    setBatchProgressText(null);
    setIsBatchRunning(false);
    showToast(`Pemrosesan batch selesai (${done}/${snapshotJobs.length} gambar).`);
  };

  // Export Batch as ZIP
  const handleExportBatchZip = async () => {
    const completed = jobs.filter((j) => j.status === 'done' && j.processedDataUrl);
    if (completed.length === 0) return;
    setIsExportingZip(true);
    try {
      const zipBlob = await createBatchZip(
        completed.map((j) => ({ name: j.name, dataUrl: j.processedDataUrl! })),
        exportFormat,
        exportQuality,
        { pageSize: pdfPageSize, marginMm: 8, quality: exportQuality / 100 }
      );
      triggerBlobDownload(
        zipBlob,
        `LuminaScale_Batch_${completed.length}_${exportFormat.toUpperCase()}.zip`
      );
      showToast(`Arsip ZIP berisi ${completed.length} hasil upscale berhasil diunduh.`);
    } catch {
      showToast('Gagal membuat arsip ZIP batch.');
    } finally {
      setIsExportingZip(false);
    }
  };

  // Smart AI Auto-Analyze (Server-side Gemini when online, automatic local offline analyzer fallback!)
  const handleAnalyzeAI = async () => {
    if (!selectedJob || isAnalyzingAI) return;
    setIsAnalyzingAI(true);
    try {
      let analysis: AIAnalysisResult;

      if (isOnline) {
        try {
          const preview = await createCompactPreviewBase64(selectedJob.originalDataUrl, 512, 0.8);
          const resp = await fetch('/api/analyze-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: preview.base64,
              mimeType: preview.mimeType,
              width: selectedJob.originalWidth,
              height: selectedJob.originalHeight,
            }),
          });
          if (!resp.ok) {
            throw new Error('Server AI tidak tersedia');
          }
          const data = await resp.json();
          analysis = {
            category: data.category,
            recommendedModel: data.recommendedModel,
            sharpness: data.sharpness,
            denoise: data.denoise,
            detailRecovery: data.detailRecovery,
            clarity: data.clarity,
            summary: data.summary,
            source: 'gemini-cloud',
          };
        } catch {
          analysis = await analyzeImageLocally(selectedJob.originalDataUrl);
        }
      } else {
        analysis = await analyzeImageLocally(selectedJob.originalDataUrl);
      }

      const nextSettings: UpscaleSettings = {
        ...selectedJob.settings,
        model: analysis.recommendedModel,
        sharpness: analysis.sharpness,
        denoise: analysis.denoise,
        detailRecovery: analysis.detailRecovery,
        clarity: analysis.clarity,
      };

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== selectedJob.id) return j;
          const nextHistory = [
            ...j.history.slice(0, j.historyIndex + 1).slice(-29),
            {
              id: makeId('hist'),
              timestamp: Date.now(),
              label: `Optimasi AI (${analysis.category})`,
              settings: { ...nextSettings },
            },
          ];
          return {
            ...j,
            settings: nextSettings,
            aiAnalysis: analysis,
            status: 'idle',
            processedDataUrl: null,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        })
      );

      showToast(
        analysis.source === 'gemini-cloud'
          ? `Optimasi AI diterapkan: ${analysis.category}.`
          : `Optimasi lokal offline diterapkan: ${analysis.category}.`
      );
    } finally {
      setIsAnalyzingAI(false);
    }
  };

  // Preset Save / Apply / Delete (Local IndexedDB + Cloud Firestore Sync)
  const handleSavePreset = async (name: string) => {
    if (!selectedJob) return;
    const id = makeId('preset');
    let encryptedPayload = '';
    let encrypted = false;
    if (vaultUnlocked && vaultPassphrase) {
      encryptedPayload = await encryptJsonObject(selectedJob.settings, vaultPassphrase);
      encrypted = true;
    }

    const preset: UserPreset = {
      id,
      ownerId: user?.uid || 'local',
      name,
      encrypted,
      encryptedPayload,
      model: selectedJob.settings.model,
      scale: selectedJob.settings.scale,
      sharpness: selectedJob.settings.sharpness,
      denoise: selectedJob.settings.denoise,
      detailRecovery: selectedJob.settings.detailRecovery,
      clarity: selectedJob.settings.clarity,
      createdAtMs: Date.now(),
      syncedToCloud: Boolean(user && isOnline),
    };

    setLocalPresets((prev) => [preset, ...prev]);
    await saveOfflinePreset(preset);

    if (user && isOnline) {
      try {
        await savePresetToCloud(user, preset);
        showToast(`Preset "${name}" disimpan dan disinkronkan ke cloud.`);
        return;
      } catch {
        // Fallback to local
      }
    }
    showToast(`Preset "${name}" disimpan di penyimpanan lokal offline.`);
  };

  const handleApplyPreset = (preset: UserPreset) => {
    handleUpdateSettings(
      {
        model: preset.model,
        scale: preset.scale,
        sharpness: preset.sharpness,
        denoise: preset.denoise,
        detailRecovery: preset.detailRecovery,
        clarity: preset.clarity,
      },
      `Preset diterapkan: ${preset.name}`
    );
  };

  const handleDeletePreset = async (id: string) => {
    setLocalPresets((prev) => prev.filter((p) => p.id !== id));
    await deleteOfflinePreset(id);
    if (user && isOnline) {
      try {
        await deletePresetFromCloud(user, id);
      } catch {
        // ignore if local-only
      }
    }
  };

  // Vault AES-256-GCM Setup / Unlock
  const handleSetupOrUnlockVault = async (passphrase: string) => {
    if (vaultVerifier) {
      const ok = await verifyVaultPassphrase(passphrase, vaultVerifier);
      if (!ok) {
        throw new Error('Kata sandi brankas tidak cocok.');
      }
      setVaultPassphrase(passphrase);
      return;
    }

    const newVerifier = await createVaultVerifier(passphrase);
    setVaultVerifier(newVerifier);
    setVaultPassphrase(passphrase);
    await setMetaValue('vault_verifier', newVerifier);
    if (user && isOnline) {
      await syncVaultVerifierToCloud(user, true, newVerifier);
    }
  };

  const handleSyncEncryptedSnapshot = async (title: string) => {
    if (!user) throw new Error('Masuk dengan Google terlebih dahulu.');
    if (!vaultPassphrase) throw new Error('Buka brankas AES-256-GCM terlebih dahulu.');

    const payloadObj: DecryptedSnapshotContent = {
      exportedAt: Date.now(),
      jobs: jobs.slice(0, 30).map((j) => ({
        name: j.name,
        originalWidth: j.originalWidth,
        originalHeight: j.originalHeight,
        outputWidth: j.outputWidth,
        outputHeight: j.outputHeight,
        settings: j.settings,
        historyCount: j.history.length,
      })),
    };

    const encryptedPayload = await encryptJsonObject(payloadObj, vaultPassphrase);
    await saveEncryptedSnapshotToCloud(user, {
      id: makeId('snap'),
      title,
      encryptedPayload,
      itemCount: Math.max(1, payloadObj.jobs.length),
      formatSummary: `${exportFormat.toUpperCase()} · ${exportQuality}%`,
    });
  };

  const handleApplyRestoredSettings = (content: DecryptedSnapshotContent) => {
    if (!content.jobs || content.jobs.length === 0) return;
    const firstSettings = content.jobs[0].settings;
    if (selectedJobId) {
      handleUpdateSettings(firstSettings, 'Pengaturan dipulihkan dari snapshot terenkripsi');
    }
  };

  const handleSignInGoogle = async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      showToast('Berhasil masuk ke sinkronisasi cloud Google.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal masuk dengan Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutCloud();
    showToast('Keluar dari sinkronisasi cloud.');
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#F4F5F7] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100">
      {/* Hidden Global Multi-File Picker */}
      <input
        ref={globalFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleAddFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 px-5 border-b border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#13161D] flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('upscale');
          }}
          className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          LuminaScale
        </a>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
          {(
            [
              { id: 'upscale', label: 'Studio Upscale' },
              { id: 'converter', label: 'Konverter Format' },
              { id: 'vault', label: 'Brankas & Cloud' },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-600 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => globalFileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Gambar
          </button>
        </div>
      </header>

      {/* Workspace Utility Sub-Toolbar (Theme, PWA Desktop Install, Encryption Vault, Cloud Account) */}
      <div className="shrink-0 px-5 py-2 border-b border-slate-200 dark:border-[#252A36] bg-slate-50/90 dark:bg-[#0F1218] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            {vaultUnlocked ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            )}
            <span>
              {vaultUnlocked
                ? 'Brankas AES-256 Terbuka'
                : vaultVerifier
                ? 'Brankas AES-256 Terkunci'
                : 'Enkripsi AES-256 Siap Diaktifkan'}
            </span>
          </button>

          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>

          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            {user && isOnline ? (
              <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            ) : (
              <CloudOff className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            )}
            <span>
              {!isOnline
                ? 'Mode Offline Lokal'
                : user
                ? `Cloud Aktif (${user.displayName?.split(' ')[0] || 'Google'})`
                : 'Masuk Cloud Sync'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <PWAInstallButton />

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#252A36] bg-white dark:bg-[#1A1E27] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] transition-colors whitespace-nowrap shrink-0"
            aria-label="Ubah tema terang atau gelap"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                Mode Terang
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-700" />
                Mode Gelap
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Workspace Area */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {activeTab === 'upscale' && (
          <>
            <BatchQueueSidebar
              jobs={jobs}
              selectedJobId={selectedJobId}
              isBatchRunning={isBatchRunning}
              batchProgressText={batchProgressText}
              isExportingZip={isExportingZip}
              onSelectJob={setSelectedJobId}
              onAddFiles={(files) => void handleAddFiles(files)}
              onLoadSample={(url, name) => void loadSampleIntoQueue(url, name)}
              onRemoveJob={(id) => {
                setJobs((prev) => {
                  const next = prev.filter((j) => j.id !== id);
                  if (selectedJobId === id) {
                    setSelectedJobId(next[0]?.id ?? null);
                  }
                  return next;
                });
              }}
              onClearAll={() => {
                setJobs([]);
                setSelectedJobId(null);
              }}
              onRunBatchAll={() => void handleRunBatchAll()}
              onExportBatchZip={() => void handleExportBatchZip()}
            />

            <ComparisonViewport
              job={selectedJob}
              livePreviewUrl={livePreviewUrl}
              isRenderingPreview={isRenderingPreview}
              isAnalyzingAI={isAnalyzingAI}
              isOnline={isOnline}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onAnalyzeAI={() => void handleAnalyzeAI()}
              onTriggerUpload={() => globalFileInputRef.current?.click()}
              onLoadDefaultSample={() =>
                void loadSampleIntoQueue(STUDIO_SAMPLES[0].url, STUDIO_SAMPLES[0].name)
              }
            />

            <InspectorPanel
              job={selectedJob}
              livePreviewUrl={livePreviewUrl}
              presets={mergedPresets}
              isSignedIn={Boolean(user)}
              onUpdateSettings={handleUpdateSettings}
              onRunFullUpscale={() => void handleRunFullUpscaleCurrent()}
              onJumpHistory={handleJumpHistory}
              onResetOriginal={() => handleJumpHistory(0)}
              onSavePreset={(name) => void handleSavePreset(name)}
              onApplyPreset={handleApplyPreset}
              onDeletePreset={(id) => void handleDeletePreset(id)}
              exportFormat={exportFormat}
              exportQuality={exportQuality}
              pdfPageSize={pdfPageSize}
              onChangeExportFormat={setExportFormat}
              onChangeExportQuality={setExportQuality}
              onChangePdfPageSize={setPdfPageSize}
            />
          </>
        )}

        {activeTab === 'converter' && (
          <FormatConverterView
            jobs={jobs}
            onAddFiles={(files) => void handleAddFiles(files)}
          />
        )}

        {activeTab === 'vault' && (
          <VaultCloudView
            user={user}
            authLoading={authLoading}
            isOnline={isOnline}
            hasVaultConfigured={Boolean(vaultVerifier)}
            vaultUnlocked={vaultUnlocked}
            vaultPassphrase={vaultPassphrase}
            cloudSnapshots={cloudSnapshots}
            jobs={jobs}
            presets={mergedPresets}
            onSignInGoogle={handleSignInGoogle}
            onSignOut={handleSignOut}
            onSetupOrUnlockVault={handleSetupOrUnlockVault}
            onLockVault={() => {
              setVaultPassphrase('');
              showToast('Brankas enkripsi dikunci.');
            }}
            onSyncEncryptedSnapshot={handleSyncEncryptedSnapshot}
            onDeleteCloudSnapshot={async (id) => {
              if (!user) return;
              await deleteSnapshotFromCloud(user, id);
              showToast('Snapshot cloud dihapus.');
            }}
            onApplyRestoredSettings={handleApplyRestoredSettings}
          />
        )}
      </main>

      {/* Non-intrusive Action Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 rounded-lg border border-slate-200 dark:border-[#2E3545] bg-white dark:bg-[#1A1E27] px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100 shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />
    </div>
  );
}
