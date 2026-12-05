import type { AIAnalysisResult, ScaleFactor, UpscaleModel, UpscaleSettings } from '../types';

const MAX_OUTPUT_EDGE = 4096;

export interface UpscaleOutput {
  dataUrl: string;
  width: number;
  height: number;
  durationMs: number;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  scale: ScaleFactor
): { width: number; height: number; clamped: boolean } {
  let width = Math.max(1, Math.round(srcWidth * scale));
  let height = Math.max(1, Math.round(srcHeight * scale));
  let clamped = false;

  const longest = Math.max(width, height);
  if (longest > MAX_OUTPUT_EDGE) {
    const ratio = MAX_OUTPUT_EDGE / longest;
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
    clamped = true;
  }

  return { width, height, clamped };
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat sumber gambar.'));
    img.src = src;
  });
}

/**
 * Progressive multi-step resampling prevents blurry single-step interpolation
 * and preserves high-frequency structure before detail reconstruction.
 */
function progressiveUpscaleCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number
): HTMLCanvasElement {
  let currentCanvas = document.createElement('canvas');
  currentCanvas.width = srcW;
  currentCanvas.height = srcH;
  const initCtx = currentCanvas.getContext('2d', { willReadFrequently: true });
  if (!initCtx) {
    throw new Error('Konteks kanvas 2D tidak tersedia.');
  }
  initCtx.imageSmoothingEnabled = true;
  initCtx.imageSmoothingQuality = 'high';
  initCtx.drawImage(source, 0, 0, srcW, srcH);

  let curW = srcW;
  let curH = srcH;

  while (curW < targetW || curH < targetH) {
    const nextW = Math.min(targetW, Math.round(curW * 1.5));
    const nextH = Math.min(targetH, Math.round(curH * 1.5));
    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextW;
    stepCanvas.height = nextH;
    const stepCtx = stepCanvas.getContext('2d', { willReadFrequently: true });
    if (!stepCtx) {
      throw new Error('Gagal membuat kanvas tahap super-resolusi.');
    }
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = 'high';
    stepCtx.drawImage(currentCanvas, 0, 0, curW, curH, 0, 0, nextW, nextH);

    currentCanvas = stepCanvas;
    curW = nextW;
    curH = nextH;

    if (nextW === targetW && nextH === targetH) break;
  }

  return currentCanvas;
}

/**
 * Edge-preserving fast bilateral denoise (3x3 weighted spatial + range kernel).
 * Removes JPEG artifacts and sensor noise while keeping hard contours crisp.
 */
function applyEdgePreservingDenoise(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  strength01: number,
  model: UpscaleModel
): void {
  if (strength01 <= 0.01) return;

  const src = new Uint8ClampedArray(data);
  const rangeThreshold =
    model === 'anime-hd'
      ? 24 + strength01 * 48
      : model === 'portrait-restore'
      ? 18 + strength01 * 34
      : 14 + strength01 * 28;
  const invRangeSq = 1 / (2 * rangeThreshold * rangeThreshold);
  const blend = Math.min(0.88, strength01 * (model === 'anime-hd' ? 0.92 : 0.72));

  for (let y = 1; y < height - 1; y++) {
    const rowOffset = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = (rowOffset + x) * 4;
      const cr = src[idx];
      const cg = src[idx + 1];
      const cb = src[idx + 2];

      let sumR = cr;
      let sumG = cg;
      let sumB = cb;
      let wSum = 1.0;

      // 4-connected + diagonal neighbors
      for (let dy = -1; dy <= 1; dy++) {
        const nRow = (y + dy) * width;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nIdx = (nRow + x + dx) * 4;
          const nr = src[nIdx];
          const ng = src[nIdx + 1];
          const nb = src[nIdx + 2];

          const dr = nr - cr;
          const dg = ng - cg;
          const db = nb - cb;
          const distSq = dr * dr + dg * dg + db * db;
          const spatial = dx === 0 || dy === 0 ? 0.75 : 0.45;
          const w = spatial * Math.exp(-distSq * invRangeSq);

          sumR += nr * w;
          sumG += ng * w;
          sumB += nb * w;
          wSum += w;
        }
      }

      const avgR = sumR / wSum;
      const avgG = sumG / wSum;
      const avgB = sumB / wSum;

      data[idx] = Math.round(cr + (avgR - cr) * blend);
      data[idx + 1] = Math.round(cg + (avgG - cg) * blend);
      data[idx + 2] = Math.round(cb + (avgB - cb) * blend);
    }
  }
}

/**
 * Luminance-Space Contrast Adaptive Sharpening (CAS) + Multi-Scale Micro-Contrast Recovery.
 * Sharpens edges cleanly without introducing chromatic aberration or bright ringing halos.
 */
function applyCASAndDetailRecovery(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sharpness01: number,
  detail01: number,
  clarity01: number,
  model: UpscaleModel
): void {
  const pixelCount = width * height;
  const luma = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    luma[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  // Model-specific gain curves
  const sharpGain =
    sharpness01 *
    (model === 'document-crisp'
      ? 2.25
      : model === 'anime-hd'
      ? 1.75
      : model === 'portrait-restore'
      ? 1.35
      : 1.65);

  const detailGain =
    detail01 *
    (model === 'document-crisp'
      ? 0.9
      : model === 'portrait-restore'
      ? 0.52
      : 0.72);

  const haloLimit = model === 'document-crisp' ? 54 : model === 'portrait-restore' ? 28 : 38;
  const contrastFactor = 1 + clarity01 * (model === 'document-crisp' ? 0.34 : 0.22);
  const satBoost = model === 'document-crisp' ? 0 : clarity01 * 0.26;

  // Fast 2-pass separable box blur (radius 2) for micro-contrast local detail mask
  let blurLuma: Float32Array | null = null;
  if (detailGain > 0.01) {
    const tmp = new Float32Array(pixelCount);
    blurLuma = new Float32Array(pixelCount);

    // Horizontal pass
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - 2);
        const x1 = Math.max(0, x - 1);
        const x3 = Math.min(width - 1, x + 1);
        const x4 = Math.min(width - 1, x + 2);
        tmp[row + x] =
          (luma[row + x0] + luma[row + x1] + luma[row + x] + luma[row + x3] + luma[row + x4]) *
          0.2;
      }
    }
    // Vertical pass
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - 2) * width;
      const y1 = Math.max(0, y - 1) * width;
      const y2 = y * width;
      const y3 = Math.min(height - 1, y + 1) * width;
      const y4 = Math.min(height - 1, y + 2) * width;
      for (let x = 0; x < width; x++) {
        blurLuma[y2 + x] =
          (tmp[y0 + x] + tmp[y1 + x] + tmp[y2 + x] + tmp[y3 + x] + tmp[y4 + x]) * 0.2;
      }
    }
  }

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    const prevRow = (y - 1) * width;
    const nextRow = (y + 1) * width;

    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      const c = luma[i];
      const n = luma[prevRow + x];
      const s = luma[nextRow + x];
      const w = luma[i - 1];
      const e = luma[i + 1];

      // Local min/max for Contrast Adaptive Sharpening weight
      const minL = Math.min(c, n, s, w, e);
      const maxL = Math.max(c, n, s, w, e);
      const localContrast = maxL - minL;

      // High-pass Laplacian edge signal
      const laplacian = c - 0.25 * (n + s + w + e);

      // Adaptive weight attenuates overshoot on extreme high-contrast edges & quiet flat noise
      const noiseGate = localContrast < 3.5 ? localContrast / 3.5 : 1.0;
      const adaptiveAtten = 1.0 - Math.min(0.65, localContrast / 255);
      let deltaL = laplacian * sharpGain * adaptiveAtten * noiseGate;

      // Multi-scale micro-contrast residual
      if (blurLuma) {
        const highPass = c - blurLuma[i];
        deltaL += highPass * detailGain * noiseGate;
      }

      // Soft-clamp delta to prevent ringing artifacts
      if (deltaL > haloLimit) deltaL = haloLimit;
      if (deltaL < -haloLimit) deltaL = -haloLimit;

      const p = i * 4;
      let r = data[p] + deltaL;
      let g = data[p + 1] + deltaL;
      let b = data[p + 2] + deltaL;

      // Clarity S-curve contrast & smart vibrance
      if (clarity01 > 0.01) {
        r = (r - 128) * contrastFactor + 128;
        g = (g - 128) * contrastFactor + 128;
        b = (b - 128) * contrastFactor + 128;

        if (satBoost > 0) {
          const avg = (r + g + b) / 3;
          const maxCh = Math.max(r, g, b);
          const minCh = Math.min(r, g, b);
          const curSat = maxCh > 0 ? (maxCh - minCh) / maxCh : 0;
          // Protect skin/already saturated pixels
          const vibrance = satBoost * (1 - curSat * 0.7);
          r += (r - avg) * vibrance;
          g += (g - avg) * vibrance;
          b += (b - avg) * vibrance;
        }
      }

      data[p] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      data[p + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      data[p + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    }
  }
}

/**
 * Full-resolution super-resolution upscale pipeline.
 * Runs cleanly offline and online with progress callbacks.
 */
export async function processImageUpscale(
  sourceDataUrl: string,
  settings: UpscaleSettings,
  onProgress?: (progress: number) => void,
  previewMaxEdge?: number
): Promise<UpscaleOutput> {
  const start = performance.now();
  onProgress?.(10);
  await yieldToMain();

  const img = await loadImageElement(sourceDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  let { width: targetW, height: targetH } = computeTargetDimensions(srcW, srcH, settings.scale);

  // Optional fast preview cap for real-time slider scrubbing without blocking UI
  if (previewMaxEdge && Math.max(targetW, targetH) > previewMaxEdge) {
    const ratio = previewMaxEdge / Math.max(targetW, targetH);
    targetW = Math.max(srcW, Math.round(targetW * ratio));
    targetH = Math.max(srcH, Math.round(targetH * ratio));
  }

  onProgress?.(28);
  await yieldToMain();

  const canvas = progressiveUpscaleCanvas(img, srcW, srcH, targetW, targetH);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Tidak dapat membaca data piksel kanvas.');
  }

  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  onProgress?.(52);
  await yieldToMain();

  // Stage 2: Edge-preserving denoise
  applyEdgePreservingDenoise(
    imageData.data,
    targetW,
    targetH,
    settings.denoise / 100,
    settings.model
  );
  onProgress?.(74);
  await yieldToMain();

  // Stage 3 & 4: Luminance CAS Sharpening + Micro-contrast Detail Recovery + Clarity
  applyCASAndDetailRecovery(
    imageData.data,
    targetW,
    targetH,
    settings.sharpness / 100,
    settings.detailRecovery / 100,
    settings.clarity / 100,
    settings.model
  );
  onProgress?.(92);
  await yieldToMain();

  ctx.putImageData(imageData, 0, 0);

  // Use PNG for lossless master canvas output (final format conversion happens on export)
  const dataUrl = canvas.toDataURL('image/png');
  onProgress?.(100);

  return {
    dataUrl,
    width: targetW,
    height: targetH,
    durationMs: Math.round(performance.now() - start),
  };
}

/**
 * Generates a compact resized JPEG base64 preview for fast AI analysis or encrypted thumbnails.
 */
export async function createCompactPreviewBase64(
  sourceDataUrl: string,
  maxEdge = 512,
  quality = 0.82
): Promise<{ base64: string; dataUrl: string; mimeType: string }> {
  const img = await loadImageElement(sourceDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const ratio = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * ratio));
  const h = Math.max(1, Math.round(srcH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas pratinjau tidak tersedia.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] ?? '';
  return { base64, dataUrl, mimeType: 'image/jpeg' };
}

/**
 * 100% offline local image metrics analyzer (edge gradient variance, flatness, high-frequency noise).
 * Automatically determines ideal upscale model & sharpness when offline.
 */
export async function analyzeImageLocally(sourceDataUrl: string): Promise<AIAnalysisResult> {
  const img = await loadImageElement(sourceDataUrl);
  const sampleEdge = 256;
  const ratio = Math.min(1, sampleEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(32, Math.round((img.naturalWidth || 256) * ratio));
  const h = Math.max(32, Math.round((img.naturalHeight || 256) * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      category: 'Fotografi Umum',
      recommendedModel: 'esr-ultra',
      sharpness: 65,
      denoise: 25,
      detailRecovery: 50,
      clarity: 20,
      summary: 'Pengaturan seimbang lokal untuk ketajaman alami tanpa artefak.',
      source: 'local-offline',
    };
  }

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  let flatPixels = 0;
  let highContrastEdges = 0;
  let lowSaturationPixels = 0;
  let totalGradient = 0;
  const total = (w - 2) * (h - 2);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;

      const right = (y * w + x + 1) * 4;
      const down = ((y + 1) * w + x) * 4;
      const lr = 0.299 * data[right] + 0.587 * data[right + 1] + 0.114 * data[right + 2];
      const ld = 0.299 * data[down] + 0.587 * data[down + 1] + 0.114 * data[down + 2];
      const grad = Math.abs(l - lr) + Math.abs(l - ld);
      totalGradient += grad;

      if (grad < 4) flatPixels++;
      if (grad > 45) highContrastEdges++;

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (maxC - minC < 18) lowSaturationPixels++;
    }
  }

  const flatRatio = flatPixels / Math.max(1, total);
  const edgeRatio = highContrastEdges / Math.max(1, total);
  const monoRatio = lowSaturationPixels / Math.max(1, total);
  const avgGrad = totalGradient / Math.max(1, total);

  if (monoRatio > 0.72 && edgeRatio > 0.08) {
    return {
      category: 'Dokumen / Teks Kontras Tinggi',
      recommendedModel: 'document-crisp',
      sharpness: 84,
      denoise: 18,
      detailRecovery: 62,
      clarity: 28,
      summary: 'Terdeteksi kontras monokrom tajam; mode Dokumen dipilih untuk memperjelas teks dan garis.',
      source: 'local-offline',
    };
  }

  if (flatRatio > 0.56 && edgeRatio > 0.05) {
    return {
      category: 'Ilustrasi / Grafis Digital',
      recommendedModel: 'anime-hd',
      sharpness: 72,
      denoise: 42,
      detailRecovery: 36,
      clarity: 24,
      summary: 'Bidang warna solid dominan; mode Ilustrasi HD menghaluskan blok kompresi sambil menjaga garis tepi.',
      source: 'local-offline',
    };
  }

  if (avgGrad < 12) {
    return {
      category: 'Fotografi Lembut / Potret',
      recommendedModel: 'portrait-restore',
      sharpness: 68,
      denoise: 30,
      detailRecovery: 58,
      clarity: 16,
      summary: 'Gradasi tonal halus terdeteksi; mode Restorasi Potret meningkatkan ketajaman tanpa halo kasar.',
      source: 'local-offline',
    };
  }

  return {
    category: 'Fotografi Tekstur Kaya',
    recommendedModel: 'esr-ultra',
    sharpness: 64,
    denoise: 22,
    detailRecovery: 54,
    clarity: 20,
    summary: 'Detail mikro tinggi terdeteksi; ESR-Ultra dioptimalkan untuk memulihkan tekstur alami tanpa pecah.',
    source: 'local-offline',
  };
}

/**
 * Loads a sample asset at a controlled baseline resolution (720px wide) so users can immediately
 * experience crisp 2x/4x upscaling & before/after sharpening comparison.
 */
export async function loadSampleAsDataUrl(
  assetUrl: string,
  targetBaseWidth = 720
): Promise<{ dataUrl: string; width: number; height: number; sizeBytes: number }> {
  const img = await loadImageElement(assetUrl);
  const srcW = img.naturalWidth || 1024;
  const srcH = img.naturalHeight || 768;
  const ratio = Math.min(1, targetBaseWidth / srcW);
  const w = Math.round(srcW * ratio);
  const h = Math.round(srcH * ratio);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Gagal memuat sampel gambar.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
  const sizeBytes = Math.round((dataUrl.length * 3) / 4);
  return { dataUrl, width: w, height: h, sizeBytes };
}
