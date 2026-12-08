import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ChevronRight,
  Compass,
  Crosshair,
  FolderOpen,
  Layers,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  X,
  Zap,
} from 'lucide-react';
import type { Album, AmapTileStyle, GeoLocation, PhotoItem } from '../types';
import {
  calculateJourneyDistanceKm,
  findNearestPresetLocation,
  formatCoordinates,
  gcj02ToWgs84,
} from '../utils/geo';
import {
  clusterMassivePhotosInViewport,
  type MassivePhotoIndex,
} from '../utils/massiveIndex';
import { ResilientPhoto } from './ResilientPhoto';

interface AmapFootprintViewProps {
  albums: Album[];
  photos: PhotoItem[];
  massiveIndex: MassivePhotoIndex;
  defaultMassiveMap?: boolean;
  focusedAlbumId: string | null;
  focusedCoords?: { lat: number; lng: number } | null;
  onClearFocus: () => void;
  onOpenAlbumDetail: (albumId: string) => void;
  onOpenPhoto: (photoId: string) => void;
  onOpenMassivePhoto: (massiveIdx: number) => void;
  onEditAlbumLocation: (albumId: string) => void;
  onQuickAssignLocation: (albumId: string, location: GeoLocation) => void;
}

const CHINA_CENTER: [number, number] = [35.4, 104.5];
const CHINA_DEFAULT_ZOOM = 4;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatClusterCount(count: number): string {
  if (count >= 10_000) return `${(count / 10_000).toFixed(1)}万`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return String(count);
}

export function AmapFootprintView({
  albums,
  photos,
  massiveIndex,
  defaultMassiveMap = false,
  focusedAlbumId,
  focusedCoords,
  onClearFocus,
  onOpenAlbumDetail,
  onOpenPhoto,
  onOpenMassivePhoto,
  onEditAlbumLocation,
  onQuickAssignLocation,
}: AmapFootprintViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayersRef = useRef<L.TileLayer[]>([]);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);

  const [tileStyle, setTileStyle] = useState<AmapTileStyle>('dark');
  const [mapDataMode, setMapDataMode] = useState<'albums' | 'massive'>(
    defaultMassiveMap ? 'massive' : 'albums'
  );
  const [showRoute, setShowRoute] = useState(true);
  const [showLeftRail, setShowLeftRail] = useState(!defaultMassiveMap);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(focusedAlbumId);
  const [pinningAlbumId, setPinningAlbumId] = useState<string | null>(null);

  const [clusterStats, setClusterStats] = useState({
    visiblePhotos: 0,
    renderedClusters: 0,
    queryMs: 0,
  });
  const [viewportTick, setViewportTick] = useState(0);

  const photosByAlbum = useMemo(() => {
    const map = new Map<string, PhotoItem[]>();
    for (const p of photos) {
      const list = map.get(p.albumId) ?? [];
      list.push(p);
      map.set(p.albumId, list);
    }
    return map;
  }, [photos]);

  const taggedAlbums = useMemo(
    () =>
      albums
        .filter((a) => a.location !== null)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [albums]
  );

  const untaggedAlbums = useMemo(() => albums.filter((a) => a.location === null), [albums]);

  const totalDistanceKm = useMemo(
    () =>
      calculateJourneyDistanceKm(
        taggedAlbums.map((a) => ({ lat: a.location!.lat, lng: a.location!.lng }))
      ),
    [taggedAlbums]
  );

  const selectedAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) ?? null,
    [albums, selectedAlbumId]
  );

  const pinningAlbum = useMemo(
    () => albums.find((a) => a.id === pinningAlbumId) ?? null,
    [albums, pinningAlbumId]
  );

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: CHINA_CENTER,
      zoom: CHINA_DEFAULT_ZOOM,
      minZoom: 3,
      maxZoom: 18,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const onViewportChange = () => setViewportTick((t) => t + 1);
    map.on('moveend', onViewportChange);
    map.on('zoomend', onViewportChange);

    const handleResize = () => {
      map.invalidateSize();
      setViewportTick((t) => t + 1);
    };
    window.addEventListener('resize', handleResize);
    const timer = window.setTimeout(() => {
      map.invalidateSize();
      setViewportTick((t) => t + 1);
    }, 120);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', handleResize);
      map.off('moveend', onViewportChange);
      map.off('zoomend', onViewportChange);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      routeLayerRef.current = null;
      tileLayersRef.current = [];
    };
  }, []);

  // Update Amap tile layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const layer of tileLayersRef.current) {
      map.removeLayer(layer);
    }
    tileLayersRef.current = [];

    if (tileStyle === 'satellite') {
      const sat = L.tileLayer(
        'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}',
        {
          subdomains: ['1', '2', '3', '4'],
          maxZoom: 18,
          attribution: '高德卫星影像 · AutoNavi',
        }
      );
      const labels = L.tileLayer(
        'https://webst0{s}.is.autonavi.com/appmaptile?style=8&x={x}&y={y}&z={z}',
        {
          subdomains: ['1', '2', '3', '4'],
          maxZoom: 18,
        }
      );
      sat.addTo(map);
      labels.addTo(map);
      tileLayersRef.current = [sat, labels];
    } else {
      const vec = L.tileLayer(
        'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
        {
          subdomains: ['1', '2', '3', '4'],
          maxZoom: 18,
          attribution: '高德地图 · AutoNavi',
        }
      );
      vec.addTo(map);
      tileLayersRef.current = [vec];
    }
  }, [tileStyle]);

  // Direct click-to-pin handler
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const onMapClick = (e: L.LeafletMouseEvent) => {
      if (!pinningAlbumId) return;
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      const guessed = findNearestPresetLocation(lat, lng);
      onQuickAssignLocation(pinningAlbumId, guessed);
      setSelectedAlbumId(pinningAlbumId);
      setPinningAlbumId(null);
      map.flyTo([lat, lng], Math.max(map.getZoom(), 9), { duration: 0.7 });
    };

    map.on('click', onMapClick);
    return () => {
      map.off('click', onMapClick);
    };
  }, [pinningAlbumId, onQuickAssignLocation]);

  // Render markers: either Curated Albums OR 300k Viewport Spatial Clusters
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();
    if (routeLayerRef.current) {
      map.removeLayer(routeLayerRef.current);
      routeLayerRef.current = null;
    }

    if (mapDataMode === 'massive') {
      const b = map.getBounds();
      const { clusters, visiblePhotoCount, queryMs } = clusterMassivePhotosInViewport(
        massiveIndex,
        {
          south: b.getSouth(),
          north: b.getNorth(),
          west: b.getWest(),
          east: b.getEast(),
        },
        map.getZoom()
      );

      setClusterStats({
        visiblePhotos: visiblePhotoCount,
        renderedClusters: clusters.length,
        queryMs,
      });

      for (const cluster of clusters) {
        const safeSrc = escapeHtml(cluster.coverUrl);
        const safeCity = escapeHtml(cluster.cityLabel);
        const countLabel = escapeHtml(formatClusterCount(cluster.count));
        const isLarge = cluster.count >= 1000;

        const html = `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);pointer-events:auto;cursor:pointer;">
            <div style="
              position:relative;
              width:${isLarge ? '66px' : '54px'};
              height:${isLarge ? '48px' : '40px'};
              border-radius:10px;
              overflow:hidden;
              border:2px solid ${isLarge ? '#F2B705' : 'rgba(255,255,255,0.82)'};
              box-shadow:0 8px 22px rgba(0,0,0,0.72);
              background:#141418;
            ">
              <img src="${safeSrc}" alt="${safeCity}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;display:block;" />
              <span style="
                position:absolute;
                inset:auto 3px 3px auto;
                background:rgba(5,5,5,0.88);
                color:#F2B705;
                font-family:'JetBrains Mono',monospace;
                font-size:10px;
                font-weight:600;
                line-height:1;
                padding:2px 5px;
                border-radius:4px;
              ">${countLabel}</span>
            </div>
            <div style="
              width:0;
              height:0;
              border-left:5px solid transparent;
              border-right:5px solid transparent;
              border-top:6px solid ${isLarge ? '#F2B705' : 'rgba(255,255,255,0.82)'};
            "></div>
            <div style="
              margin-top:2px;
              padding:1px 6px;
              border-radius:4px;
              background:rgba(5,5,5,0.82);
              color:#e4e4e7;
              font-size:10px;
              white-space:nowrap;
            ">${safeCity}</div>
          </div>
        `;

        const icon = L.divIcon({
          className: 'album-map-marker',
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([cluster.lat, cluster.lng], {
          icon,
          zIndexOffset: isLarge ? 300 : 100,
        });

        marker.on('click', () => {
          if (cluster.count === 1 || map.getZoom() >= 13) {
            onOpenMassivePhoto(cluster.sampleIndex);
          } else {
            const nextZoom = Math.min(14, map.getZoom() + 3);
            map.flyTo([cluster.lat, cluster.lng], nextZoom, { duration: 0.65 });
          }
        });

        marker.addTo(markersGroup);
      }
      return;
    }

    // Curated Albums mode
    if (showRoute && taggedAlbums.length >= 2) {
      const latLngs: L.LatLngExpression[] = taggedAlbums.map((a) => [
        a.location!.lat,
        a.location!.lng,
      ]);
      routeLayerRef.current = L.polyline(latLngs, {
        color: '#F2B705',
        weight: 2,
        opacity: 0.72,
        dashArray: '6 8',
      }).addTo(map);
    }

    for (const album of taggedAlbums) {
      const loc = album.location!;
      const albumPhotos = photosByAlbum.get(album.id) ?? [];
      const cover = albumPhotos.find((p) => p.id === album.coverPhotoId) ?? albumPhotos[0];
      const isSelected = album.id === selectedAlbumId;

      const safeTitle = escapeHtml(album.location?.city || album.title);
      const safeSrc = cover?.url ? escapeHtml(cover.url) : '';
      const count = albumPhotos.length;

      const html = `
        <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);pointer-events:auto;cursor:pointer;">
          <div style="
            position:relative;
            width:${isSelected ? '74px' : '62px'};
            height:${isSelected ? '54px' : '46px'};
            border-radius:10px;
            overflow:hidden;
            border:2px solid ${isSelected ? '#F2B705' : 'rgba(255,255,255,0.88)'};
            box-shadow:${isSelected ? '0 0 0 4px rgba(242,183,5,0.28), 0 12px 26px rgba(0,0,0,0.75)' : '0 8px 20px rgba(0,0,0,0.65)'};
            background:#141418;
          ">
            ${
              safeSrc
                ? `<img src="${safeSrc}" alt="${safeTitle}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;display:block;" />`
                : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#a1a1aa;font-size:11px;">${safeTitle}</div>`
            }
            <span style="
              position:absolute;
              right:4px;
              bottom:4px;
              background:rgba(5,5,5,0.8);
              color:#f4f4f5;
              font-family:'JetBrains Mono',monospace;
              font-size:10px;
              line-height:1;
              padding:2px 4px;
              border-radius:4px;
            ">${count}</span>
          </div>
          <div style="
            width:0;
            height:0;
            border-left:6px solid transparent;
            border-right:6px solid transparent;
            border-top:7px solid ${isSelected ? '#F2B705' : 'rgba(255,255,255,0.88)'};
          "></div>
          <div style="
            margin-top:3px;
            padding:2px 7px;
            border-radius:4px;
            background:rgba(5,5,5,0.84);
            border:1px solid ${isSelected ? 'rgba(242,183,5,0.6)' : 'rgba(255,255,255,0.12)'};
            color:${isSelected ? '#F2B705' : '#f4f4f5'};
            font-size:11px;
            font-weight:500;
            white-space:nowrap;
            box-shadow:0 4px 12px rgba(0,0,0,0.5);
          ">${safeTitle}</div>
        </div>
      `;

      const icon = L.divIcon({
        className: 'album-map-marker',
        html,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([loc.lat, loc.lng], {
        icon,
        zIndexOffset: isSelected ? 600 : 100,
      });

      marker.on('click', () => {
        setSelectedAlbumId(album.id);
        map.flyTo([loc.lat, loc.lng], Math.max(map.getZoom(), 9), { duration: 0.75 });
      });

      marker.addTo(markersGroup);
    }
  }, [
    mapDataMode,
    massiveIndex,
    viewportTick,
    taggedAlbums,
    photosByAlbum,
    selectedAlbumId,
    showRoute,
    onOpenMassivePhoto,
  ]);

  // Fly to focused album or focused massive photo coordinates
  useEffect(() => {
    if (focusedCoords && mapRef.current) {
      setMapDataMode('massive');
      setShowLeftRail(false);
      mapRef.current.flyTo([focusedCoords.lat, focusedCoords.lng], 12, { duration: 0.85 });
      onClearFocus();
      return;
    }
    if (!focusedAlbumId) return;
    const target = albums.find((a) => a.id === focusedAlbumId);
    if (target?.location && mapRef.current) {
      setMapDataMode('albums');
      setSelectedAlbumId(target.id);
      mapRef.current.flyTo([target.location.lat, target.location.lng], 10, { duration: 0.85 });
      onClearFocus();
    }
  }, [focusedAlbumId, focusedCoords, albums, onClearFocus]);

  const handleResetView = () => {
    mapRef.current?.flyTo(CHINA_CENTER, CHINA_DEFAULT_ZOOM, { duration: 0.75 });
  };

  const handleFocusAlbum = (album: Album) => {
    if (album.location) {
      setSelectedAlbumId(album.id);
      setPinningAlbumId(null);
      mapRef.current?.flyTo([album.location.lat, album.location.lng], 10, { duration: 0.75 });
    } else {
      setPinningAlbumId(album.id);
    }
  };

  const selectedAlbumPhotos = selectedAlbum ? photosByAlbum.get(selectedAlbum.id) ?? [] : [];
  const selectedWgs =
    selectedAlbum?.location
      ? gcj02ToWgs84(selectedAlbum.location.lat, selectedAlbum.location.lng)
      : null;

  return (
    <div className="relative w-full h-[calc(100vh-64px)] overflow-hidden bg-[#06070a]">
      <div
        ref={mapContainerRef}
        className={`w-full h-full ${tileStyle === 'dark' ? 'amap-dark-map' : ''} ${
          pinningAlbumId ? 'cursor-crosshair' : ''
        }`}
      />

      {/* Top Floating Map Toolbar */}
      <div className="absolute top-4 left-4 right-4 z-[450] flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          {mapDataMode === 'albums' && (
            <button
              type="button"
              onClick={() => setShowLeftRail((v) => !v)}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-white bg-[#0c0c10]/92 hover:bg-[#17171f] backdrop-blur-md border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showLeftRail ? (
                <PanelLeftClose className="w-4 h-4 text-[#F2B705]" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="w-4 h-4 text-[#F2B705]" aria-hidden="true" />
              )}
              <span>足迹目录</span>
            </button>
          )}

          {/* Switch between Curated Albums and 300,000-photo Spatial Cluster Layer */}
          <div
            role="tablist"
            aria-label="地图数据源"
            className="inline-flex items-center p-1 bg-[#0c0c10]/92 backdrop-blur-md border border-white/12 rounded-lg"
          >
            <button
              role="tab"
              type="button"
              aria-selected={mapDataMode === 'albums'}
              onClick={() => {
                setMapDataMode('albums');
                setShowLeftRail(true);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mapDataMode === 'albums'
                  ? 'bg-white/16 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              精选相册
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={mapDataMode === 'massive'}
              onClick={() => {
                setMapDataMode('massive');
                setShowLeftRail(false);
                setSelectedAlbumId(null);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mapDataMode === 'massive'
                  ? 'bg-[#F2B705] text-[#050505] font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Zap className="w-3 h-3" aria-hidden="true" />
              <span>30万张空间聚合</span>
            </button>
          </div>

          {/* Amap Tile Switcher */}
          <div
            role="tablist"
            aria-label="高德底图样式"
            className="inline-flex items-center p-1 bg-[#0c0c10]/92 backdrop-blur-md border border-white/12 rounded-lg"
          >
            <Layers className="w-3.5 h-3.5 text-zinc-400 mx-2 hidden sm:block" aria-hidden="true" />
            {(
              [
                { id: 'dark', label: '高德暗夜' },
                { id: 'standard', label: '高德标准' },
                { id: 'satellite', label: '高德影像' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                role="tab"
                type="button"
                aria-selected={tileStyle === mode.id}
                onClick={() => setTileStyle(mode.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tileStyle === mode.id
                    ? 'bg-[#F2B705] text-[#050505]'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {mapDataMode === 'albums' && (
            <button
              type="button"
              onClick={() => setShowRoute((r) => !r)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium backdrop-blur-md border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showRoute
                  ? 'bg-[#0c0c10]/92 text-[#F2B705] border-[#F2B705]/40'
                  : 'bg-[#0c0c10]/92 text-zinc-300 border-white/12 hover:text-white'
              }`}
            >
              <Route className="w-3.5 h-3.5" aria-hidden="true" />
              <span>足迹连线</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-[#0c0c10]/92 hover:bg-[#17171f] backdrop-blur-md border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
            <span>全国视角</span>
          </button>
        </div>

        {/* Summary metric bar */}
        <div className="hidden lg:flex items-center gap-3 px-4 py-2 text-xs bg-[#0c0c10]/90 backdrop-blur-md border border-white/12 rounded-lg text-zinc-300 pointer-events-auto">
          {mapDataMode === 'massive' ? (
            <>
              <span>
                视口命中{' '}
                <strong className="font-mono-data text-[#F2B705]">
                  {clusterStats.visiblePhotos.toLocaleString()}
                </strong>{' '}
                张
              </span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span>
                聚合节点{' '}
                <strong className="font-mono-data text-white">
                  {clusterStats.renderedClusters}
                </strong>
              </span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="font-mono-data text-zinc-400">
                聚合耗时 {clusterStats.queryMs} ms
              </span>
            </>
          ) : (
            <>
              <span>
                已点亮{' '}
                <strong className="font-mono-data text-[#F2B705]">{taggedAlbums.length}</strong> 处坐标
              </span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span>
                跨省总里程{' '}
                <strong className="font-mono-data text-white">
                  {totalDistanceKm.toLocaleString()} km
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Direct Pinning Banner when active */}
      {pinningAlbum && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[460] px-5 py-2.5 bg-[#0c0c10]/95 border border-[#F2B705]/60 rounded-xl shadow-2xl flex items-center gap-4">
          <Crosshair className="w-4 h-4 text-[#F2B705] shrink-0" aria-hidden="true" />
          <span className="text-xs md:text-sm text-white whitespace-nowrap">
            点击高德地图任意位置，为「{pinningAlbum.title}」落点坐标
          </span>
          <button
            type="button"
            onClick={() => setPinningAlbumId(null)}
            className="text-xs text-zinc-400 hover:text-white whitespace-nowrap cursor-pointer"
          >
            取消
          </button>
        </div>
      )}

      {/* Left Collapsible Footprint Index Rail (Albums Mode) */}
      {mapDataMode === 'albums' && showLeftRail && (
        <aside className="absolute top-20 left-4 bottom-4 z-[440] w-72 bg-[#0b0b0f]/92 backdrop-blur-md border border-white/10 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
          <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">相册地理索引</span>
            <span className="font-mono-data text-[11px] text-zinc-400">
              {taggedAlbums.length}/{albums.length} 已定位
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
            {taggedAlbums.map((album) => {
              const albumPhotos = photosByAlbum.get(album.id) ?? [];
              const cover =
                albumPhotos.find((p) => p.id === album.coverPhotoId) ?? albumPhotos[0];
              const isSelected = album.id === selectedAlbumId;

              return (
                <button
                  key={album.id}
                  type="button"
                  onClick={() => handleFocusAlbum(album)}
                  className={`w-full p-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#F2B705]/12' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-white/10">
                    <ResilientPhoto
                      src={cover?.url}
                      alt={album.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-medium truncate ${
                        isSelected ? 'text-[#F2B705]' : 'text-white'
                      }`}
                    >
                      {album.title}
                    </div>
                    <div className="text-xs text-zinc-400 truncate mt-0.5">
                      {album.location?.name}
                    </div>
                    <div className="font-mono-data text-[11px] text-zinc-500 mt-0.5">
                      {album.dateRange} · {albumPhotos.length} 张
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-600 shrink-0" aria-hidden="true" />
                </button>
              );
            })}

            {untaggedAlbums.length > 0 && (
              <div className="p-3 space-y-2">
                <div className="text-[11px] text-zinc-500 px-1">
                  待标记坐标的相册（点击后在地图拾取）
                </div>
                {untaggedAlbums.map((album) => (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => setPinningAlbumId(album.id)}
                    className={`w-full px-3 py-2.5 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      pinningAlbumId === album.id
                        ? 'border-[#F2B705] bg-[#F2B705]/10 text-[#F2B705]'
                        : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05] text-zinc-300'
                    }`}
                  >
                    <span className="text-xs truncate">{album.title}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] shrink-0">
                      <MapPin className="w-3 h-3" aria-hidden="true" />
                      拾取
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Right Album Preview & Coordinate Drawer */}
      {mapDataMode === 'albums' && selectedAlbum && (
        <aside className="absolute top-20 right-4 bottom-16 z-[440] w-80 sm:w-96 bg-[#0b0b0f]/94 backdrop-blur-md border border-white/10 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
          <div className="relative h-44 shrink-0 overflow-hidden">
            <ResilientPhoto
              src={
                (
                  selectedAlbumPhotos.find((p) => p.id === selectedAlbum.coverPhotoId) ??
                  selectedAlbumPhotos[0]
                )?.url
              }
              alt={selectedAlbum.title}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b0f] via-black/40 to-transparent" />
            <button
              type="button"
              onClick={() => setSelectedAlbumId(null)}
              aria-label="关闭相册预览"
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/70 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="absolute bottom-3 left-4 right-4">
              <div className="text-xs text-[#F2B705]">{selectedAlbum.location?.name}</div>
              <h2 className="font-display text-xl font-semibold text-white mt-0.5 truncate">
                {selectedAlbum.title}
              </h2>
            </div>
          </div>

          <div className="p-4 flex-1 overflow-y-auto space-y-4">
            <p className="text-xs text-zinc-300 leading-relaxed">{selectedAlbum.description}</p>

            {selectedAlbum.location && (
              <div className="py-3 border-y border-white/[0.08] space-y-1 font-mono-data text-[11px] text-zinc-400">
                <div className="flex justify-between">
                  <span className="text-zinc-500">高德 GCJ-02</span>
                  <span className="text-zinc-200">
                    {formatCoordinates(selectedAlbum.location.lat, selectedAlbum.location.lng)}
                  </span>
                </div>
                {selectedWgs && (
                  <div className="flex justify-between">
                    <span className="text-zinc-500">原始 WGS-84</span>
                    <span>{formatCoordinates(selectedWgs.lat, selectedWgs.lng)}</span>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">相册影像 ({selectedAlbumPhotos.length})</span>
                <button
                  type="button"
                  onClick={() => onOpenAlbumDetail(selectedAlbum.id)}
                  className="inline-flex items-center gap-1 text-[#F2B705] hover:underline cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>打开相册</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {selectedAlbumPhotos.map((photo) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => onOpenPhoto(photo.id)}
                    className="aspect-square rounded-lg overflow-hidden border border-white/10 hover:border-[#F2B705] transition-colors cursor-pointer"
                  >
                    <ResilientPhoto
                      src={photo.url}
                      alt={photo.title}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-white/[0.08] flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPinningAlbumId(selectedAlbum.id)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-white/[0.06] hover:bg-white/[0.12] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
              <span>地图点选重定位</span>
            </button>
            <button
              type="button"
              onClick={() => onEditAlbumLocation(selectedAlbum.id)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#050505] bg-[#F2B705] hover:bg-[#ffca28] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              <span>精确编辑地点</span>
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
