import { CHINA_PRESET_LOCATIONS } from './geo';
import { SEED_PHOTOS } from '../data/seedAlbums';

export interface VirtualFolderNode {
  id: number;
  year: number;
  name: string;
  fullPath: string;
  photoCount: number;
  locationIndex: number;
}

export interface SpatialCluster {
  id: string;
  lat: number;
  lng: number;
  count: number;
  sampleIndex: number;
  coverUrl: string;
  cityLabel: string;
  provinceLabel: string;
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
}

export interface MassivePhotoIndex {
  count: number;
  buildMs: number;
  memoryKb: number;
  folders: VirtualFolderNode[];
  years: number[];
  cameras: string[];
  coverUrls: string[];
  // Columnar typed arrays (~18 bytes/photo => ~5.4 MB for 300,000 photos)
  timestamps: Int32Array; // unix days since 1970-01-01
  folderIds: Uint16Array;
  locationIds: Uint8Array;
  cameraIds: Uint8Array;
  coverIds: Uint8Array;
  isos: Uint16Array;
  lats: Float32Array;
  lngs: Float32Array;
  flags: Uint8Array; // bit 0 = favorite, bit 1 = hasGeo
}

const CAMERAS = [
  'Leica M11',
  'Sony A7R V',
  'Hasselblad X2D 100C',
  'Fujifilm GFX 100 II',
  'Nikon Z8',
  'Leica Q3',
  'Canon EOS R5 II',
  'iPhone 16 Pro Raw',
];

const ISO_POOL = [64, 100, 200, 400, 800, 1600, 3200];
const SHUTTER_POOL = ['1/2000s', '1/1000s', '1/500s', '1/250s', '1/125s', '1/60s', '1/15s'];
const APERTURE_POOL = ['f/1.4', 'f/2.0', 'f/2.8', 'f/4.0', 'f/5.6', 'f/8.0', 'f/11'];
const FOCAL_POOL = ['24mm', '28mm', '35mm', '50mm', '85mm', '135mm'];

const FOLDER_THEMES = [
  '晨雾光影',
  '日落金山',
  '蓝调夜景',
  '人文纪实',
  '古建飞檐',
  '秋林河谷',
  '街巷雨夜',
  '航拍山海',
  '胶片扫街',
  '黑白建筑',
  '高原湖泊',
  '海岸微光',
];

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildMassivePhotoIndex(totalPhotos = 300_000): MassivePhotoIndex {
  const t0 = performance.now();
  const rng = mulberry32(20261208);

  const coverUrls = SEED_PHOTOS.map((p) => p.url);
  const years = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019];
  const folders: VirtualFolderNode[] = [];

  // Build 120 realistic nested Windows folders (8 years x 15 folders/year)
  let folderId = 0;
  for (const year of years) {
    for (let m = 0; m < 15; m++) {
      const locIdx = (folderId * 5 + m) % CHINA_PRESET_LOCATIONS.length;
      const loc = CHINA_PRESET_LOCATIONS[locIdx];
      const theme = FOLDER_THEMES[(folderId + m) % FOLDER_THEMES.length];
      const monthStr = String(((m * 12) % 12) + 1).padStart(2, '0');
      const name = `${monthStr}_${loc.city}_${theme}`;
      folders.push({
        id: folderId,
        year,
        name,
        fullPath: `D:\\Photos\\${year}\\${name}`,
        photoCount: 0,
        locationIndex: locIdx,
      });
      folderId++;
    }
  }

  const timestamps = new Int32Array(totalPhotos);
  const folderIds = new Uint16Array(totalPhotos);
  const locationIds = new Uint8Array(totalPhotos);
  const cameraIds = new Uint8Array(totalPhotos);
  const coverIds = new Uint8Array(totalPhotos);
  const isos = new Uint16Array(totalPhotos);
  const lats = new Float32Array(totalPhotos);
  const lngs = new Float32Array(totalPhotos);
  const flags = new Uint8Array(totalPhotos);

  const folderCounts = new Uint32Array(folders.length);
  const baseDay2019 = Math.floor(Date.UTC(2019, 0, 1) / 86_400_000);
  const totalDaySpan = 8 * 365;

  // Populate in descending chronological order so index 0 is newest (zero sort cost!)
  for (let i = 0; i < totalPhotos; i++) {
    const progress = i / totalPhotos;
    const fIdx = Math.min(folders.length - 1, Math.floor(progress * folders.length));
    const folder = folders[fIdx];
    folderCounts[fIdx]++;

    const locIdx = folder.locationIndex;
    const baseLoc = CHINA_PRESET_LOCATIONS[locIdx];

    // Subtle organic geographic scatter around each photography landmark
    const jitterLat = (rng() - 0.5) * 0.42;
    const jitterLng = (rng() - 0.5) * 0.55;

    const dayOffset = Math.max(0, Math.floor((1 - progress) * totalDaySpan));
    timestamps[i] = baseDay2019 + dayOffset;
    folderIds[i] = fIdx;
    locationIds[i] = locIdx;
    cameraIds[i] = Math.floor(rng() * CAMERAS.length);
    coverIds[i] = (locIdx + (i % 3)) % coverUrls.length;
    isos[i] = ISO_POOL[Math.floor(rng() * ISO_POOL.length)];
    lats[i] = baseLoc.lat + jitterLat;
    lngs[i] = baseLoc.lng + jitterLng;

    const isFav = rng() < 0.04 ? 1 : 0;
    const hasGeo = rng() < 0.94 ? 2 : 0;
    flags[i] = isFav | hasGeo;
  }

  for (let f = 0; f < folders.length; f++) {
    folders[f].photoCount = folderCounts[f];
  }

  const totalBytes =
    timestamps.byteLength +
    folderIds.byteLength +
    locationIds.byteLength +
    cameraIds.byteLength +
    coverIds.byteLength +
    isos.byteLength +
    lats.byteLength +
    lngs.byteLength +
    flags.byteLength;

  return {
    count: totalPhotos,
    buildMs: Number((performance.now() - t0).toFixed(1)),
    memoryKb: Math.round(totalBytes / 1024),
    folders,
    years,
    cameras: CAMERAS,
    coverUrls,
    timestamps,
    folderIds,
    locationIds,
    cameraIds,
    coverIds,
    isos,
    lats,
    lngs,
    flags,
  };
}

export function formatUnixDay(unixDay: number): string {
  const d = new Date(unixDay * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMassivePhotoMeta(index: MassivePhotoIndex, idx: number) {
  const folder = index.folders[index.folderIds[idx]];
  const loc = CHINA_PRESET_LOCATIONS[index.locationIds[idx]];
  const camera = index.cameras[index.cameraIds[idx]];
  const dateStr = formatUnixDay(index.timestamps[idx]);
  return {
    id: `massive-${idx}`,
    title: `${loc.city}_${String(idx + 1).padStart(6, '0')}.JPG`,
    url: index.coverUrls[index.coverIds[idx]],
    capturedAt: dateStr,
    folderPath: folder.fullPath,
    folderName: folder.name,
    camera,
    iso: index.isos[idx],
    aperture: APERTURE_POOL[idx % APERTURE_POOL.length],
    shutter: SHUTTER_POOL[idx % SHUTTER_POOL.length],
    focalLength: FOCAL_POOL[idx % FOCAL_POOL.length],
    lat: Number(index.lats[idx].toFixed(5)),
    lng: Number(index.lngs[idx].toFixed(5)),
    locationName: loc.name,
    province: loc.province,
    city: loc.city,
    favorite: (index.flags[idx] & 1) === 1,
    hasGeo: (index.flags[idx] & 2) === 2,
  };
}

/**
 * Filter 300,000 columnar photo records into a compact Int32Array of matching indices in < 15ms.
 */
export function filterMassiveIndex(
  index: MassivePhotoIndex,
  options: {
    folderId: number | null;
    year: number | null;
    favoritesOnly: boolean;
    geotaggedOnly: boolean;
    query: string;
  }
): { indices: Int32Array; elapsedMs: number } {
  const t0 = performance.now();
  const { folderId, year, favoritesOnly, geotaggedOnly, query } = options;
  const q = query.trim().toLowerCase();

  // Precompute allowed folder/camera/location bitmasks for O(1) per-photo checks
  let allowedFolders: Uint8Array | null = null;
  let allowedCameras: Uint8Array | null = null;
  let allowedLocations: Uint8Array | null = null;

  if (year !== null) {
    allowedFolders = new Uint8Array(index.folders.length);
    for (let f = 0; f < index.folders.length; f++) {
      if (index.folders[f].year === year) allowedFolders[f] = 1;
    }
  }

  if (q.length > 0) {
    allowedCameras = new Uint8Array(index.cameras.length);
    for (let c = 0; c < index.cameras.length; c++) {
      if (index.cameras[c].toLowerCase().includes(q)) allowedCameras[c] = 1;
    }
    allowedLocations = new Uint8Array(CHINA_PRESET_LOCATIONS.length);
    for (let l = 0; l < CHINA_PRESET_LOCATIONS.length; l++) {
      const loc = CHINA_PRESET_LOCATIONS[l];
      if (
        loc.name.toLowerCase().includes(q) ||
        loc.city.toLowerCase().includes(q) ||
        loc.province.toLowerCase().includes(q) ||
        loc.keywords.some((k) => k.toLowerCase().includes(q))
      ) {
        allowedLocations[l] = 1;
      }
    }
    const qFolders = new Uint8Array(index.folders.length);
    for (let f = 0; f < index.folders.length; f++) {
      if (index.folders[f].fullPath.toLowerCase().includes(q)) {
        qFolders[f] = 1;
      }
    }
    // Check if query matches any folder, camera, or location
    const matchesAnyMask = (i: number) =>
      qFolders[index.folderIds[i]] === 1 ||
      allowedCameras![index.cameraIds[i]] === 1 ||
      allowedLocations![index.locationIds[i]] === 1;

    const buf = new Int32Array(index.count);
    let len = 0;
    for (let i = 0; i < index.count; i++) {
      if (folderId !== null && index.folderIds[i] !== folderId) continue;
      if (allowedFolders && allowedFolders[index.folderIds[i]] === 0) continue;
      if (favoritesOnly && (index.flags[i] & 1) === 0) continue;
      if (geotaggedOnly && (index.flags[i] & 2) === 0) continue;
      if (!matchesAnyMask(i)) continue;
      buf[len++] = i;
    }
    return {
      indices: buf.subarray(0, len),
      elapsedMs: Number((performance.now() - t0).toFixed(1)),
    };
  }

  // Fast path without text search
  const buf = new Int32Array(index.count);
  let len = 0;
  for (let i = 0; i < index.count; i++) {
    if (folderId !== null && index.folderIds[i] !== folderId) continue;
    if (allowedFolders && allowedFolders[index.folderIds[i]] === 0) continue;
    if (favoritesOnly && (index.flags[i] & 1) === 0) continue;
    if (geotaggedOnly && (index.flags[i] & 2) === 0) continue;
    buf[len++] = i;
  }

  return {
    indices: buf.subarray(0, len),
    elapsedMs: Number((performance.now() - t0).toFixed(1)),
  };
}

/**
 * Viewport-culled spatial grid clustering over 300,000 points for 60fps Amap rendering.
 */
export function clusterMassivePhotosInViewport(
  index: MassivePhotoIndex,
  bounds: { south: number; north: number; west: number; east: number },
  zoom: number
): { clusters: SpatialCluster[]; visiblePhotoCount: number; queryMs: number } {
  const t0 = performance.now();

  // Grid cell size adapts dynamically to Amap zoom level (degrees)
  const cellSizeDeg = Math.max(0.015, 22 / Math.pow(2, zoom));

  const buckets = new Map<
    string,
    {
      sumLat: number;
      sumLng: number;
      count: number;
      sampleIndex: number;
      minLat: number;
      maxLat: number;
      minLng: number;
      maxLng: number;
    }
  >();

  let visiblePhotoCount = 0;
  const { lats, lngs, flags } = index;

  for (let i = 0; i < index.count; i++) {
    if ((flags[i] & 2) === 0) continue;
    const lat = lats[i];
    const lng = lngs[i];
    if (lat < bounds.south || lat > bounds.north || lng < bounds.west || lng > bounds.east) {
      continue;
    }
    visiblePhotoCount++;
    const gx = Math.floor(lng / cellSizeDeg);
    const gy = Math.floor(lat / cellSizeDeg);
    const key = `${gx}:${gy}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.sumLat += lat;
      existing.sumLng += lng;
      existing.count++;
      if (lat < existing.minLat) existing.minLat = lat;
      if (lat > existing.maxLat) existing.maxLat = lat;
      if (lng < existing.minLng) existing.minLng = lng;
      if (lng > existing.maxLng) existing.maxLng = lng;
    } else {
      buckets.set(key, {
        sumLat: lat,
        sumLng: lng,
        count: 1,
        sampleIndex: i,
        minLat: lat,
        maxLat: lat,
        minLng: lng,
        maxLng: lng,
      });
    }
  }

  const clusters: SpatialCluster[] = [];
  for (const [key, b] of buckets.entries()) {
    const loc = CHINA_PRESET_LOCATIONS[index.locationIds[b.sampleIndex]];
    clusters.push({
      id: key,
      lat: b.sumLat / b.count,
      lng: b.sumLng / b.count,
      count: b.count,
      sampleIndex: b.sampleIndex,
      coverUrl: index.coverUrls[index.coverIds[b.sampleIndex]],
      cityLabel: loc.city,
      provinceLabel: loc.province,
      bounds: {
        minLat: b.minLat,
        maxLat: b.maxLat,
        minLng: b.minLng,
        maxLng: b.maxLng,
      },
    });
  }

  // Sort by count descending so major clusters always sit cleanly on top; cap rendered DOM pins
  clusters.sort((a, b) => b.count - a.count);

  return {
    clusters: clusters.slice(0, 72),
    visiblePhotoCount,
    queryMs: Number((performance.now() - t0).toFixed(1)),
  };
}
