import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlbumGalleryView, type LibraryMode } from './components/AlbumGalleryView';
import { AmapFootprintView } from './components/AmapFootprintView';
import { GeoTagModal } from './components/GeoTagModal';
import { ImportModal } from './components/ImportModal';
import { LightboxModal } from './components/LightboxModal';
import { RustArchitectureView } from './components/RustArchitectureView';
import { TimelineView } from './components/TimelineView';
import { TopBar } from './components/TopBar';
import { SEED_ALBUMS, SEED_PHOTOS } from './data/seedAlbums';
import type { Album, AppView, GeoLocation, PhotoItem } from './types';
import { parseLocalImageFile } from './utils/exif';
import { buildMassivePhotoIndex, getMassivePhotoMeta } from './utils/massiveIndex';
import { loadLibraryState, saveLibraryState } from './utils/storage';

type GeoModalTarget =
  | { type: 'album'; albumId: string }
  | { type: 'photo'; photoId: string }
  | null;

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('gallery');
  const [libraryMode, setLibraryMode] = useState<LibraryMode>('albums');
  const [albums, setAlbums] = useState<Album[]>(SEED_ALBUMS);
  const [photos, setPhotos] = useState<PhotoItem[]>(SEED_PHOTOS);
  const [hydrated, setHydrated] = useState(false);

  // Build 300,000-photo columnar index once in ~20ms (~5.4MB RAM)
  const massiveIndex = useMemo(() => buildMassivePhotoIndex(300_000), []);
  const [massiveFavRevision, setMassiveFavRevision] = useState(0);
  const [lightboxMassiveIdx, setLightboxMassiveIdx] = useState<number | null>(null);

  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [focusedMapAlbumId, setFocusedMapAlbumId] = useState<string | null>(null);
  const [focusedMapCoords, setFocusedMapCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);
  const [geoTarget, setGeoTarget] = useState<GeoModalTarget>(null);
  const [importModalAlbumId, setImportModalAlbumId] = useState<string | null | undefined>(
    undefined
  );

  // Hydrate persisted albums & photos from local IndexedDB
  useEffect(() => {
    let active = true;
    loadLibraryState().then((snapshot) => {
      if (!active) return;
      if (snapshot && snapshot.albums.length > 0) {
        setAlbums(snapshot.albums);
        setPhotos(snapshot.photos);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist changes locally whenever albums or photos update
  useEffect(() => {
    if (!hydrated) return;
    void saveLibraryState({ albums, photos });
  }, [albums, photos, hydrated]);

  const lightboxPhoto = useMemo(() => {
    if (lightboxMassiveIdx !== null) {
      const m = getMassivePhotoMeta(massiveIndex, lightboxMassiveIdx);
      return {
        id: m.id,
        albumId: 'massive-virtual',
        title: m.title,
        url: m.url,
        capturedAt: m.capturedAt,
        fileSize: '14.2 MB',
        favorite: m.favorite,
        exif: {
          camera: m.camera,
          lens: `${m.focalLength} ${m.aperture}`,
          iso: m.iso,
          aperture: m.aperture,
          shutter: m.shutter,
          focalLength: m.focalLength,
          resolution: '6000 × 4000',
        },
        location: m.hasGeo
          ? {
              name: m.locationName,
              province: m.province,
              city: m.city,
              lat: m.lat,
              lng: m.lng,
              coordSystem: 'GCJ02' as const,
            }
          : undefined,
        notes: `本地路径：${m.folderPath}\\${m.title}`,
      } satisfies PhotoItem;
    }
    return photos.find((p) => p.id === lightboxPhotoId) ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos, lightboxPhotoId, lightboxMassiveIdx, massiveIndex, massiveFavRevision]);

  const lightboxSiblings = useMemo(() => {
    if (!lightboxPhoto || lightboxMassiveIdx !== null) return [];
    if (selectedAlbumId) {
      const albumList = photos.filter((p) => p.albumId === selectedAlbumId);
      // If the album only contains 1 photo, display full library photos as adjacent filmstrip
      return albumList.length > 1 ? albumList : photos;
    }
    return photos;
  }, [photos, lightboxPhoto, selectedAlbumId, lightboxMassiveIdx]);

  const lightboxIndex = useMemo(() => {
    if (!lightboxPhoto || lightboxMassiveIdx !== null) return -1;
    return lightboxSiblings.findIndex((p) => p.id === lightboxPhoto.id);
  }, [lightboxSiblings, lightboxPhoto, lightboxMassiveIdx]);

  const lightboxAdjacentThumbs = useMemo(() => {
    if (lightboxMassiveIdx !== null) {
      const start = Math.max(0, lightboxMassiveIdx - 12);
      const end = Math.min(massiveIndex.count - 1, lightboxMassiveIdx + 12);
      const list = [];
      for (let i = start; i <= end; i++) {
        const m = getMassivePhotoMeta(massiveIndex, i);
        list.push({
          id: m.id,
          title: m.title,
          url: m.url,
          caption: m.city,
        });
      }
      return list;
    }
    return lightboxSiblings.map((p) => ({
      id: p.id,
      title: p.title,
      url: p.url,
      caption: p.location?.city,
    }));
  }, [lightboxMassiveIdx, massiveIndex, lightboxSiblings]);

  const lightboxPositionLabel = useMemo(() => {
    if (lightboxMassiveIdx !== null) {
      return `${(lightboxMassiveIdx + 1).toLocaleString()} / ${massiveIndex.count.toLocaleString()}`;
    }
    if (lightboxIndex >= 0) {
      return `${lightboxIndex + 1} / ${lightboxSiblings.length}`;
    }
    return '';
  }, [lightboxMassiveIdx, massiveIndex.count, lightboxIndex, lightboxSiblings.length]);

  const handleJumpToMap = useCallback((albumId: string) => {
    setFocusedMapCoords(null);
    setFocusedMapAlbumId(albumId);
    setActiveView('map');
  }, []);

  const handleToggleMassiveFavorite = useCallback(
    (massiveIdx: number) => {
      massiveIndex.flags[massiveIdx] ^= 1;
      setMassiveFavRevision((r) => r + 1);
    },
    [massiveIndex]
  );

  const handleCreateAlbum = useCallback((title: string, subtitle: string) => {
    const now = new Date();
    const id = `alb-${Date.now()}`;
    const newAlbum: Album = {
      id,
      title,
      subtitle,
      description: subtitle,
      coverPhotoId: '',
      createdAt: now.toISOString().slice(0, 10),
      dateRange: `${now.getFullYear()}年${String(now.getMonth() + 1).padStart(2, '0')}月`,
      location: null,
      tags: ['本地相册'],
      folderPath: `D:\\Photos\\${now.getFullYear()}\\${title}`,
    };
    setAlbums((prev) => [newAlbum, ...prev]);
    setSelectedAlbumId(id);
  }, []);

  const handleDeleteAlbum = useCallback((albumId: string) => {
    setAlbums((prev) => prev.filter((a) => a.id !== albumId));
    setPhotos((prev) => prev.filter((p) => p.albumId !== albumId));
  }, []);

  const handleToggleFavorite = useCallback(
    (photoId: string) => {
      if (photoId.startsWith('massive-')) {
        const idx = Number(photoId.replace('massive-', ''));
        if (!Number.isNaN(idx)) {
          handleToggleMassiveFavorite(idx);
        }
        return;
      }
      setPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? { ...p, favorite: !p.favorite } : p))
      );
    },
    [handleToggleMassiveFavorite]
  );

  const handleUpdatePhotoNotes = useCallback(
    (photoId: string, title: string, notes: string) => {
      if (photoId.startsWith('massive-')) return;
      setPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? { ...p, title, notes } : p))
      );
    },
    []
  );

  const handleAssignAlbumLocation = useCallback(
    (albumId: string, location: GeoLocation | null) => {
      setAlbums((prev) =>
        prev.map((a) => (a.id === albumId ? { ...a, location } : a))
      );
      if (location) {
        setPhotos((prev) =>
          prev.map((p) =>
            p.albumId === albumId && !p.location ? { ...p, location } : p
          )
        );
      }
    },
    []
  );

  const handleSaveGeoModal = useCallback(
    (location: GeoLocation | null) => {
      if (!geoTarget) return;
      if (geoTarget.type === 'album') {
        handleAssignAlbumLocation(geoTarget.albumId, location);
      } else {
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === geoTarget.photoId ? { ...p, location: location ?? undefined } : p
          )
        );
      }
      setGeoTarget(null);
    },
    [geoTarget, handleAssignAlbumLocation]
  );

  const handleImportComplete = useCallback(
    (payload: {
      targetAlbumId: string | 'new';
      newAlbumTitle?: string;
      newAlbumLocation?: GeoLocation | null;
      photos: Omit<PhotoItem, 'albumId'>[];
    }) => {
      let destinationId = payload.targetAlbumId;

      if (payload.targetAlbumId === 'new') {
        const now = new Date();
        destinationId = `alb-${Date.now()}`;
        const createdAlbum: Album = {
          id: destinationId,
          title: payload.newAlbumTitle || '新建本地相册',
          subtitle: `本地导入 ${payload.photos.length} 张原片`,
          description: '由本地目录导入并自动完成 EXIF 解析与坐标归档。',
          coverPhotoId: payload.photos[0]?.id ?? '',
          createdAt: payload.photos[0]?.capturedAt || now.toISOString().slice(0, 10),
          dateRange: `${now.getFullYear()}年${String(now.getMonth() + 1).padStart(2, '0')}月`,
          location: payload.newAlbumLocation ?? null,
          tags: ['本地导入'],
          folderPath: `D:\\Photos\\${payload.newAlbumTitle || 'Imported'}`,
        };
        setAlbums((prev) => [createdAlbum, ...prev]);
      } else if (payload.photos.length > 0) {
        setAlbums((prev) =>
          prev.map((a) => {
            if (a.id !== destinationId) return a;
            const nextCover = a.coverPhotoId || payload.photos[0].id;
            const nextLoc = a.location ?? payload.newAlbumLocation ?? null;
            return { ...a, coverPhotoId: nextCover, location: nextLoc };
          })
        );
      }

      const fullPhotos: PhotoItem[] = payload.photos.map((p) => ({
        ...p,
        albumId: destinationId,
      }));

      setPhotos((prev) => [...fullPhotos, ...prev]);
      setImportModalAlbumId(undefined);
      setLibraryMode('albums');
      setSelectedAlbumId(destinationId);
      setActiveView('gallery');
    },
    []
  );

  const handleDirectDropFiles = useCallback(
    async (albumId: string, fileList: FileList) => {
      const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;

      const parsed: PhotoItem[] = [];
      for (const file of imageFiles.slice(0, 48)) {
        const { dataUrl, meta } = await parseLocalImageFile(file);
        parsed.push({
          id: `drop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          albumId,
          title: file.name.replace(/\.[^.]+$/, ''),
          url: dataUrl,
          capturedAt: meta.capturedAt,
          fileSize: meta.fileSize,
          exif: meta.exif,
          location: meta.location,
          isLocal: true,
        });
      }

      setPhotos((prev) => [...parsed, ...prev]);
      const detectedLoc = parsed.find((p) => p.location)?.location;
      setAlbums((prev) =>
        prev.map((a) => {
          if (a.id !== albumId) return a;
          return {
            ...a,
            coverPhotoId: a.coverPhotoId || parsed[0]?.id || '',
            location: a.location ?? detectedLoc ?? null,
          };
        })
      );
    },
    []
  );

  const geoModalProps = useMemo(() => {
    if (!geoTarget) return null;
    if (geoTarget.type === 'album') {
      const targetAlbum = albums.find((a) => a.id === geoTarget.albumId);
      if (!targetAlbum) return null;
      return {
        subjectTitle: targetAlbum.title,
        initialLocation: targetAlbum.location,
      };
    }
    const targetPhoto = photos.find((p) => p.id === geoTarget.photoId);
    if (!targetPhoto) return null;
    const parentAlbum = albums.find((a) => a.id === targetPhoto.albumId);
    return {
      subjectTitle: targetPhoto.title,
      initialLocation: targetPhoto.location ?? parentAlbum?.location ?? null,
    };
  }, [geoTarget, albums, photos]);

  return (
    <div className="min-h-screen bg-[#050505] text-[#F4F4F5] flex flex-col">
      <TopBar
        activeView={activeView}
        onSelectView={(view) => {
          setActiveView(view);
          if (view !== 'gallery') {
            setSelectedAlbumId(null);
          }
        }}
        onOpenImport={() => setImportModalAlbumId(null)}
      />

      <div className="flex-1">
        {activeView === 'gallery' && (
          <AlbumGalleryView
            albums={albums}
            photos={photos}
            libraryMode={libraryMode}
            onChangeLibraryMode={(mode) => {
              setLibraryMode(mode);
              setSelectedAlbumId(null);
            }}
            massiveIndex={massiveIndex}
            massiveFavRevision={massiveFavRevision}
            onSelectMassivePhoto={(idx) => {
              setLightboxPhotoId(null);
              setLightboxMassiveIdx(idx);
            }}
            onToggleMassiveFavorite={handleToggleMassiveFavorite}
            selectedAlbumId={selectedAlbumId}
            onSelectAlbum={setSelectedAlbumId}
            onOpenPhoto={(id) => {
              setLightboxMassiveIdx(null);
              setLightboxPhotoId(id);
            }}
            onEditAlbumLocation={(albumId) => setGeoTarget({ type: 'album', albumId })}
            onJumpToMap={handleJumpToMap}
            onCreateAlbum={handleCreateAlbum}
            onDeleteAlbum={handleDeleteAlbum}
            onToggleFavorite={handleToggleFavorite}
            onOpenImportForAlbum={(albumId) => setImportModalAlbumId(albumId)}
            onDirectDropFiles={(albumId, files) => void handleDirectDropFiles(albumId, files)}
          />
        )}

        {activeView === 'map' && (
          <AmapFootprintView
            albums={albums}
            photos={photos}
            massiveIndex={massiveIndex}
            defaultMassiveMap={libraryMode === 'massive'}
            focusedAlbumId={focusedMapAlbumId}
            focusedCoords={focusedMapCoords}
            onClearFocus={() => {
              setFocusedMapAlbumId(null);
              setFocusedMapCoords(null);
            }}
            onOpenAlbumDetail={(albumId) => {
              setLibraryMode('albums');
              setSelectedAlbumId(albumId);
              setActiveView('gallery');
            }}
            onOpenPhoto={(id) => {
              setLightboxMassiveIdx(null);
              setLightboxPhotoId(id);
            }}
            onOpenMassivePhoto={(idx) => {
              setLightboxPhotoId(null);
              setLightboxMassiveIdx(idx);
            }}
            onEditAlbumLocation={(albumId) => setGeoTarget({ type: 'album', albumId })}
            onQuickAssignLocation={handleAssignAlbumLocation}
          />
        )}

        {activeView === 'timeline' && (
          <TimelineView
            albums={albums}
            photos={photos}
            onOpenPhoto={(id) => {
              setLightboxMassiveIdx(null);
              setLightboxPhotoId(id);
            }}
            onJumpToMap={handleJumpToMap}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {activeView === 'architecture' && (
          <RustArchitectureView albums={albums} photos={photos} />
        )}
      </div>

      {/* Fullscreen Darkroom Lightbox */}
      {lightboxPhoto && (
        <LightboxModal
          photo={lightboxPhoto}
          album={
            lightboxMassiveIdx !== null
              ? {
                  id: 'massive-virtual',
                  title: getMassivePhotoMeta(massiveIndex, lightboxMassiveIdx).folderName,
                  subtitle: '',
                  description: '',
                  coverPhotoId: '',
                  createdAt: '',
                  dateRange: '',
                  location: lightboxPhoto.location ?? null,
                  tags: [],
                }
              : albums.find((a) => a.id === lightboxPhoto.albumId)
          }
          adjacentPhotos={lightboxAdjacentThumbs}
          positionLabel={lightboxPositionLabel}
          hasPrev={
            lightboxMassiveIdx !== null ? lightboxMassiveIdx > 0 : lightboxIndex > 0
          }
          hasNext={
            lightboxMassiveIdx !== null
              ? lightboxMassiveIdx < massiveIndex.count - 1
              : lightboxIndex >= 0 && lightboxIndex < lightboxSiblings.length - 1
          }
          onSelectAdjacent={(id) => {
            if (id.startsWith('massive-')) {
              const nextIdx = Number(id.replace('massive-', ''));
              if (!Number.isNaN(nextIdx)) {
                setLightboxPhotoId(null);
                setLightboxMassiveIdx(nextIdx);
              }
            } else {
              setLightboxMassiveIdx(null);
              setLightboxPhotoId(id);
            }
          }}
          onClose={() => {
            setLightboxPhotoId(null);
            setLightboxMassiveIdx(null);
          }}
          onPrev={() => {
            if (lightboxMassiveIdx !== null && lightboxMassiveIdx > 0) {
              setLightboxMassiveIdx(lightboxMassiveIdx - 1);
            } else if (lightboxIndex > 0) {
              setLightboxPhotoId(lightboxSiblings[lightboxIndex - 1].id);
            }
          }}
          onNext={() => {
            if (lightboxMassiveIdx !== null && lightboxMassiveIdx < massiveIndex.count - 1) {
              setLightboxMassiveIdx(lightboxMassiveIdx + 1);
            } else if (lightboxIndex >= 0 && lightboxIndex < lightboxSiblings.length - 1) {
              setLightboxPhotoId(lightboxSiblings[lightboxIndex + 1].id);
            }
          }}
          onToggleFavorite={handleToggleFavorite}
          onUpdatePhotoNotes={handleUpdatePhotoNotes}
          onEditPhotoLocation={(photoId) => {
            if (photoId.startsWith('massive-')) return;
            setGeoTarget({ type: 'photo', photoId });
          }}
          onJumpToMap={(albumId) => {
            if (albumId === 'massive-virtual' && lightboxPhoto.location) {
              setFocusedMapAlbumId(null);
              setFocusedMapCoords({
                lat: lightboxPhoto.location.lat,
                lng: lightboxPhoto.location.lng,
              });
              setActiveView('map');
            } else {
              handleJumpToMap(albumId);
            }
          }}
        />
      )}

      {/* Amap Interactive Geotagging Studio */}
      {geoModalProps && (
        <GeoTagModal
          subjectTitle={geoModalProps.subjectTitle}
          initialLocation={geoModalProps.initialLocation}
          onSave={handleSaveGeoModal}
          onClose={() => setGeoTarget(null)}
        />
      )}

      {/* Local Windows Photo & Folder Import Modal */}
      {importModalAlbumId !== undefined && (
        <ImportModal
          albums={albums}
          defaultAlbumId={importModalAlbumId}
          onImportComplete={handleImportComplete}
          onClose={() => setImportModalAlbumId(undefined)}
        />
      )}
    </div>
  );
}
