import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import type { ExportFormat, PdfPageSize } from '../types';
import { loadImageElement } from './upscaleEngine';

export interface EncodedExportResult {
  blob: Blob;
  sizeBytes: number;
  extension: string;
  mimeType: string;
}

export interface PdfExportOptions {
  pageSize: PdfPageSize;
  marginMm: number;
  quality: number; // 0.1 - 1.0
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '');
}

async function canvasFromDataUrl(dataUrl: string, fillWhiteBackground: boolean): Promise<HTMLCanvasElement> {
  const img = await loadImageElement(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas ekspor tidak tersedia.');

  if (fillWhiteBackground) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengenkode gambar untuk ekspor.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

export async function exportSingleImage(
  dataUrl: string,
  format: ExportFormat,
  qualityPercent: number,
  pdfOptions: PdfExportOptions = { pageSize: 'fit', marginMm: 8, quality: 0.92 }
): Promise<EncodedExportResult> {
  const q = Math.max(0.1, Math.min(1, qualityPercent / 100));

  if (format === 'pdf') {
    const blob = await createPdfFromImages([dataUrl], {
      pageSize: pdfOptions.pageSize,
      marginMm: pdfOptions.marginMm,
      quality: q,
    });
    return {
      blob,
      sizeBytes: blob.size,
      extension: 'pdf',
      mimeType: 'application/pdf',
    };
  }

  const isJpeg = format === 'jpeg';
  const mimeType =
    format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
  const extension = format === 'jpeg' ? 'jpg' : format;

  const canvas = await canvasFromDataUrl(dataUrl, isJpeg);
  const blob = await canvasToBlob(canvas, mimeType, q);

  return {
    blob,
    sizeBytes: blob.size,
    extension,
    mimeType,
  };
}

export async function createPdfFromImages(
  dataUrls: string[],
  options: PdfExportOptions
): Promise<Blob> {
  if (dataUrls.length === 0) {
    throw new Error('Tidak ada gambar untuk dikonversi ke PDF.');
  }

  let pdf: jsPDF | null = null;
  const pxToMm = 0.264583;

  for (let i = 0; i < dataUrls.length; i++) {
    const canvas = await canvasFromDataUrl(dataUrls[i], true);
    const jpegDataUrl = canvas.toDataURL('image/jpeg', Math.max(0.3, Math.min(1, options.quality)));
    const imgW = canvas.width;
    const imgH = canvas.height;
    const orientation = imgW >= imgH ? 'landscape' : 'portrait';

    if (options.pageSize === 'fit') {
      const pageW = Math.max(40, imgW * pxToMm);
      const pageH = Math.max(40, imgH * pxToMm);
      if (!pdf) {
        pdf = new jsPDF({
          orientation,
          unit: 'mm',
          format: [pageW, pageH],
          compress: true,
        });
      } else {
        pdf.addPage([pageW, pageH], orientation);
      }
      pdf.addImage(jpegDataUrl, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
    } else {
      const formatName = options.pageSize === 'a4' ? 'a4' : 'letter';
      if (!pdf) {
        pdf = new jsPDF({
          orientation,
          unit: 'mm',
          format: formatName,
          compress: true,
        });
      } else {
        pdf.addPage(formatName, orientation);
      }

      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = Math.max(0, Math.min(25, options.marginMm));
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const scale = Math.min(availW / imgW, availH / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const offsetX = (pageW - drawW) / 2;
      const offsetY = (pageH - drawH) / 2;

      pdf.addImage(jpegDataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
    }
  }

  if (!pdf) {
    throw new Error('Gagal membuat dokumen PDF.');
  }

  return pdf.output('blob');
}

export async function createBatchZip(
  items: Array<{ name: string; dataUrl: string }>,
  format: ExportFormat,
  qualityPercent: number,
  pdfOptions: PdfExportOptions,
  onProgress?: (completed: number, total: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const encoded = await exportSingleImage(item.dataUrl, format, qualityPercent, pdfOptions);
    const base = stripFileExtension(item.name).replace(/[^a-zA-Z0-9_\-. ]/g, '_') || `gambar_${i + 1}`;
    let fileName = `${base}_upscaled.${encoded.extension}`;
    let counter = 2;
    while (usedNames.has(fileName)) {
      fileName = `${base}_upscaled_${counter}.${encoded.extension}`;
      counter++;
    }
    usedNames.add(fileName);
    zip.file(fileName, encoded.blob);
    onProgress?.(i + 1, items.length);
  }

  return zip.generateAsync({ type: 'blob' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
