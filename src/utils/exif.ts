import exifr from 'exifr';
import type { ExifInfo, GeoLocation } from '../types';
import { findNearestPresetLocation, wgs84ToGcj02 } from './geo';

export interface ParsedPhotoMeta {
  exif: ExifInfo;
  capturedAt: string;
  location?: GeoLocation;
  fileSize: string;
}

function formatShutter(exposureTime?: number): string | undefined {
  if (!exposureTime || exposureTime <= 0) return undefined;
  if (exposureTime >= 1) return `${exposureTime.toFixed(1)}s`;
  const denom = Math.round(1 / exposureTime);
  return `1/${denom}s`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Generate a lightweight compressed WebP/JPEG preview thumbnail (max 720px) so importing
 * hundreds of high-res photos never exhausts browser RAM or IndexedDB quota.
 */
async function createFastThumbnailDataUrl(
  file: File,
  maxEdge = 720
): Promise<{ dataUrl: string; resolution?: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法解码图片'));
      el.src = objectUrl;
    });

    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const resolution = `${w} × ${h}`;

    const scale = Math.min(1, maxEdge / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 不可用');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for 60%+ smaller storage footprint, fallback to JPEG
    const webp = canvas.toDataURL('image/webp', 0.82);
    const dataUrl = webp.startsWith('data:image/webp')
      ? webp
      : canvas.toDataURL('image/jpeg', 0.82);

    return { dataUrl, resolution };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function parseLocalImageFile(file: File): Promise<{
  dataUrl: string;
  meta: ParsedPhotoMeta;
}> {
  const [{ dataUrl, resolution }, parsed] = await Promise.all([
    createFastThumbnailDataUrl(file),
    exifr
      .parse(file, {
        gps: true,
        tiff: true,
        exif: true,
      })
      .catch(() => null),
  ]);

  let exif: ExifInfo = { resolution };
  let capturedAt = new Date(file.lastModified || Date.now()).toISOString().slice(0, 10);
  let location: GeoLocation | undefined;

  if (parsed) {
    const make = parsed.Make ? String(parsed.Make).trim() : '';
    const model = parsed.Model ? String(parsed.Model).trim() : '';
    const camera = model
      ? model.toLowerCase().startsWith(make.toLowerCase())
        ? model
        : `${make} ${model}`.trim()
      : make || undefined;

    exif = {
      camera,
      lens: parsed.LensModel ? String(parsed.LensModel).trim() : undefined,
      iso: typeof parsed.ISO === 'number' ? parsed.ISO : undefined,
      aperture: typeof parsed.FNumber === 'number' ? `f/${parsed.FNumber.toFixed(1)}` : undefined,
      shutter: formatShutter(parsed.ExposureTime),
      focalLength:
        typeof parsed.FocalLength === 'number' ? `${Math.round(parsed.FocalLength)}mm` : undefined,
      resolution,
    };

    if (parsed.DateTimeOriginal instanceof Date && !Number.isNaN(parsed.DateTimeOriginal.getTime())) {
      capturedAt = parsed.DateTimeOriginal.toISOString().slice(0, 10);
    }

    if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
      const gcj = wgs84ToGcj02(parsed.latitude, parsed.longitude);
      location = findNearestPresetLocation(gcj.lat, gcj.lng);
    }
  }

  return {
    dataUrl,
    meta: {
      exif,
      capturedAt,
      location,
      fileSize: formatFileSize(file.size),
    },
  };
}
