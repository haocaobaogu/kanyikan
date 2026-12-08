export type AppView = 'gallery' | 'map' | 'timeline' | 'architecture';

export type AmapTileStyle = 'dark' | 'standard' | 'satellite';

export interface GeoLocation {
  name: string;
  province: string;
  city: string;
  lat: number;
  lng: number;
  coordSystem: 'GCJ02' | 'WGS84';
}

export interface ExifInfo {
  camera?: string;
  lens?: string;
  iso?: number;
  aperture?: string;
  shutter?: string;
  focalLength?: string;
  resolution?: string;
}

export interface PhotoItem {
  id: string;
  albumId: string;
  title: string;
  url: string;
  capturedAt: string;
  fileSize?: string;
  exif: ExifInfo;
  location?: GeoLocation;
  notes?: string;
  favorite?: boolean;
  isLocal?: boolean;
}

export interface Album {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  coverPhotoId: string;
  createdAt: string;
  dateRange: string;
  location: GeoLocation | null;
  tags: string[];
  folderPath?: string;
}

export interface ChinaPresetLocation {
  name: string;
  province: string;
  city: string;
  lat: number;
  lng: number;
  keywords: string[];
}
