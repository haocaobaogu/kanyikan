import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  FolderOpen,
  Heart,
  MapPin,
  Plus,
  Search,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import type { Album, PhotoItem } from '../types';
import { calculateJourneyDistanceKm, formatCoordinates } from '../utils/geo';
import {
  filterMassiveIndex,
  type MassivePhotoIndex,
} from '../utils/massiveIndex';
import { FolderTreeSidebar } from './FolderTreeSidebar';
import { ResilientPhoto } from './ResilientPhoto';
import { VirtualPhotoGrid } from './VirtualPhotoGrid';

type GalleryFilter = 'all' | 'geotagged' | 'untagged' | 'favorites';
export type LibraryMode = 'albums' | 'massive';

interface AlbumGalleryViewProps {
  albums: Album[];
  photos: PhotoItem[];
  libraryMode: LibraryMode;
  onChangeLibraryMode: (mode: LibraryMode) => void;
  massiveIndex: MassivePhotoIndex;
  massiveFavRevision: number;
  onSelectMassivePhoto: (massiveIdx: number) => void;
  onToggleMassiveFavorite: (massiveIdx: number) => void;
  selectedAlbumId: string | null;
  onSelectAlbum: (albumId: string | null) => void;
  onOpenPhoto: (photoId: string) => void;
  onEditAlbumLocation: (albumId: string) => void;
  onJumpToMap: (albumId: string) => void;
  onCreateAlbum: (title: string, subtitle: string) => void;
  onDeleteAlbum: (albumId: string) => void;
  onToggleFavorite: (photoId: string) => void;
  onOpenImportForAlbum: (albumId: string) => void;
  onDirectDropFiles: (albumId: string, files: FileList) => void;
}

export function AlbumGalleryView({
  albums,
  photos,
  libraryMode,
  onChangeLibraryMode,
  massiveIndex,
  massiveFavRevision,
  onSelectMassivePhoto,
  onToggleMassiveFavorite,
  selectedAlbumId,
  onSelectAlbum,
  onOpenPhoto,
  onEditAlbumLocation,
  onJumpToMap,
  onCreateAlbum,
  onDeleteAlbum,
  onToggleFavorite,
  onOpenImportForAlbum,
  onDirectDropFiles,
}: AlbumGalleryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Massive 300k folder tree state
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);

  const photosByAlbum = useMemo(() => {
    const map = new Map<string, PhotoItem[]>();
    for (const p of photos) {
      const list = map.get(p.albumId) ?? [];
      list.push(p);
      map.set(p.albumId, list);
    }
    return map;
  }, [photos]);

  const metrics = useMemo(() => {
    const taggedAlbums = albums
      .filter((a) => a.location !== null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const provinces = new Set(taggedAlbums.map((a) => a.location!.province));
    const distanceKm = calculateJourneyDistanceKm(
      taggedAlbums.map((a) => ({ lat: a.location!.lat, lng: a.location!.lng }))
    );
    return {
      albumCount: albums.length,
      photoCount: photos.length,
      taggedCount: taggedAlbums.length,
      provinceCount: provinces.size,
      distanceKm,
    };
  }, [albums, photos]);

  const filteredAlbums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return albums.filter((album) => {
      const albumPhotos = photosByAlbum.get(album.id) ?? [];
      if (filter === 'geotagged' && !album.location) return false;
      if (filter === 'untagged' && album.location) return false;
      if (filter === 'favorites' && !albumPhotos.some((p) => p.favorite)) return false;

      if (!q) return true;
      const haystack = [
        album.title,
        album.subtitle,
        album.location?.name,
        album.location?.city,
        album.location?.province,
        ...album.tags,
        ...albumPhotos.map((p) => `${p.title} ${p.exif.camera ?? ''}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [albums, photosByAlbum, filter, searchQuery]);

  // Sub-15ms columnar filter over 300,000 photos
  const massiveFilterResult = useMemo(() => {
    if (libraryMode !== 'massive') {
      return { indices: new Int32Array(0), elapsedMs: 0 };
    }
    return filterMassiveIndex(massiveIndex, {
      folderId: selectedFolderId,
      year: selectedYear,
      favoritesOnly: filter === 'favorites',
      geotaggedOnly: filter === 'geotagged',
      query: searchQuery,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    libraryMode,
    massiveIndex,
    selectedFolderId,
    selectedYear,
    filter,
    searchQuery,
    massiveFavRevision,
  ]);

  const activeAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) ?? null,
    [albums, selectedAlbumId]
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onCreateAlbum(newTitle.trim(), newSubtitle.trim() || '本地摄影精选集');
    setNewTitle('');
    setNewSubtitle('');
    setCreating(false);
  };

  if (activeAlbum && libraryMode === 'albums') {
    const albumPhotos = photosByAlbum.get(activeAlbum.id) ?? [];

    return (
      <main className="max-w-[1440px] mx-auto px-6 py-8 md:py-10">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-8 border-b border-white/[0.08]">
          <div className="space-y-2 max-w-2xl">
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteId(null);
                onSelectAlbum(null);
              }}
              className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-white transition-colors duration-150 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>返回全部相册</span>
            </button>
            <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-white [text-wrap:balance]">
              {activeAlbum.title}
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">{activeAlbum.description}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 pt-1">
              <span>{activeAlbum.dateRange}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-data">{albumPhotos.length} 张影像</span>
              {activeAlbum.location ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F2B705]">{activeAlbum.location.name}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-data text-zinc-400">
                    {formatCoordinates(activeAlbum.location.lat, activeAlbum.location.lng)}
                  </span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-zinc-500">尚未标记地理坐标</span>
                </>
              )}
              {activeAlbum.folderPath && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-data text-zinc-500 truncate max-w-[280px]">
                    {activeAlbum.folderPath}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onEditAlbumLocation(activeAlbum.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#15151a] hover:bg-[#1f1f27] border border-white/10 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
              <span>{activeAlbum.location ? '修改地理坐标' : '标记地理位置'}</span>
            </button>

            {activeAlbum.location && (
              <button
                type="button"
                onClick={() => onJumpToMap(activeAlbum.id)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#15151a] hover:bg-[#1f1f27] border border-white/10 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
                <span>在高德地图中定位</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenImportForAlbum(activeAlbum.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#050505] bg-[#F2B705] hover:bg-[#ffca28] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>添加照片</span>
            </button>

            {confirmDeleteId === activeAlbum.id ? (
              <button
                type="button"
                onClick={() => {
                  onDeleteAlbum(activeAlbum.id);
                  setConfirmDeleteId(null);
                  onSelectAlbum(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                确认删除相册
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(activeAlbum.id)}
                aria-label="删除相册"
                className="p-2 text-zinc-400 hover:text-rose-400 bg-[#15151a] hover:bg-[#1f1f27] border border-white/10 rounded-lg transition-colors duration-150 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              onDirectDropFiles(activeAlbum.id, e.dataTransfer.files);
            }
          }}
          className={`mt-8 rounded-2xl transition-colors duration-150 ${
            isDragging ? 'ring-2 ring-[#F2B705] bg-[#F2B705]/5 p-4' : ''
          }`}
        >
          {albumPhotos.length === 0 ? (
            <div className="py-20 px-6 border border-dashed border-white/15 rounded-2xl text-center">
              <FolderOpen className="w-8 h-8 text-zinc-500 mx-auto mb-3" aria-hidden="true" />
              <p className="text-sm text-zinc-300 font-medium">此相册还没有照片</p>
              <p className="text-xs text-zinc-500 mt-1">
                可将本地图片直接拖拽到此处，系统会自动解析 EXIF 与 GPS 坐标
              </p>
              <button
                type="button"
                onClick={() => onOpenImportForAlbum(activeAlbum.id)}
                className="mt-5 px-4 py-2 text-xs font-semibold text-[#050505] bg-[#F2B705] hover:bg-[#ffca28] rounded-lg transition-colors cursor-pointer"
              >
                选择本地图片文件
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {albumPhotos.map((photo) => (
                <article
                  key={photo.id}
                  className="group relative rounded-2xl overflow-hidden bg-[#101014] border border-white/[0.08]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenPhoto(photo.id)}
                    className="block w-full aspect-[4/3] overflow-hidden cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
                  >
                    <ResilientPhoto
                      src={photo.url}
                      alt={photo.title}
                      className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleFavorite(photo.id)}
                    aria-label={photo.favorite ? '取消收藏' : '收藏照片'}
                    className={`absolute top-3 right-3 p-2 rounded-full bg-black/60 backdrop-blur-sm transition-colors cursor-pointer ${
                      photo.favorite ? 'text-[#F2B705]' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Heart
                      className="w-4 h-4"
                      fill={photo.favorite ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                  </button>

                  <div className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-sm font-medium text-white truncate">{photo.title}</h2>
                      <span className="font-mono-data text-xs text-zinc-400 shrink-0">
                        {photo.capturedAt}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono-data">
                      <span>{photo.exif.camera || '本地原图'}</span>
                      {photo.exif.focalLength && (
                        <>
                          <span aria-hidden="true">/</span>
                          <span>{photo.exif.focalLength}</span>
                        </>
                      )}
                      {photo.exif.aperture && (
                        <>
                          <span aria-hidden="true">/</span>
                          <span>{photo.exif.aperture}</span>
                        </>
                      )}
                      {photo.exif.shutter && (
                        <>
                          <span aria-hidden="true">/</span>
                          <span>{photo.exif.shutter}</span>
                        </>
                      )}
                      {photo.exif.iso && (
                        <>
                          <span aria-hidden="true">/</span>
                          <span>ISO {photo.exif.iso}</span>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-[1440px] mx-auto px-6 py-8 md:py-10 space-y-8">
      {/* Editorial Header + Compact Stats Row */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-white/[0.08]">
        <div className="space-y-2.5 max-w-2xl">
          <p className="text-xs text-[#F2B705] tracking-wider">
            Windows 本地摄影档案 · 几十万张级列式极速索引
          </p>
          <h1 className="font-display text-3xl md:text-5xl font-semibold tracking-tight text-white [text-wrap:balance]">
            {libraryMode === 'massive'
              ? '300,000 张多目录原片，毫秒级秒开'
              : '把每一段山海光影，落点于真实坐标'}
          </h1>
          <p className="text-sm md:text-base text-zinc-400 leading-relaxed">
            {libraryMode === 'massive'
              ? '采用列式紧凑内存索引 + 二维虚拟滚动渲染，恒定只挂载可见视口 DOM 节点；配合 Rust SQLite R-Tree 与内存映射缩略图包，实现本地几十万张图片瞬时加载。'
              : '本地读取相片 EXIF 与 GPS 信息，自动完成火星坐标纠偏，在极简暗房画廊与高德地图之间自由穿梭。'}
          </p>
        </div>

        {/* Clean unboxed tabular summary strip */}
        {libraryMode === 'massive' ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 lg:gap-8 shrink-0">
            <div>
              <div className="font-mono-data text-2xl font-semibold text-[#F2B705]">
                {massiveIndex.count.toLocaleString()}
              </div>
              <div className="text-xs text-zinc-400 mt-1">索引照片总数</div>
            </div>
            <div>
              <div className="font-mono-data text-2xl font-semibold text-white">
                {massiveIndex.folders.length}
              </div>
              <div className="text-xs text-zinc-400 mt-1">嵌套磁盘目录</div>
            </div>
            <div>
              <div className="font-mono-data text-2xl font-semibold text-white">
                {massiveFilterResult.elapsedMs} ms
              </div>
              <div className="text-xs text-zinc-400 mt-1">实测检索耗时</div>
            </div>
            <div>
              <div className="font-mono-data text-2xl font-semibold text-white">
                {(massiveIndex.memoryKb / 1024).toFixed(1)} MB
              </div>
              <div className="text-xs text-zinc-400 mt-1">列式索引内存</div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 lg:gap-8 shrink-0">
            <div>
              <div className="font-mono-data text-2xl font-semibold text-white">
                {metrics.albumCount}
              </div>
              <div className="text-xs text-zinc-400 mt-1">本地相册集</div>
            </div>
            <div>
              <div className="font-mono-data text-2xl font-semibold text-white">
                {metrics.photoCount}
              </div>
              <div className="text-xs text-zinc-400 mt-1">归档原片</div>
            </div>
            <div>
              <div className="font-mono-data text-2xl font-semibold text-[#F2B705]">
                {metrics.provinceCount}
              </div>
              <div className="text-xs text-zinc-400 mt-1">点亮省市</div>
            </div>
            <div>
              <div className="font-mono-data text-2xl font-semibold text-white">
                {metrics.distanceKm.toLocaleString()} km
              </div>
              <div className="text-xs text-zinc-400 mt-1">足迹跨度</div>
            </div>
          </div>
        )}
      </section>

      {/* Workspace Mode Switch, Search & Filters */}
      <section className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Library Mode Switcher: Curated Bento vs 300k Instant Engine */}
          <div
            role="tablist"
            aria-label="图库引擎模式"
            className="inline-flex items-center p-1 bg-[#101014] border border-white/12 rounded-lg"
          >
            <button
              role="tab"
              type="button"
              aria-selected={libraryMode === 'albums'}
              onClick={() => onChangeLibraryMode('albums')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                libraryMode === 'albums'
                  ? 'bg-white/14 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              精选相册
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={libraryMode === 'massive'}
              onClick={() => onChangeLibraryMode('massive')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                libraryMode === 'massive'
                  ? 'bg-[#F2B705] text-[#050505] font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              <span>30万张极速秒开模式</span>
            </button>
          </div>

          <div className="relative flex-1 sm:flex-initial sm:w-72">
            <Search
              className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                libraryMode === 'massive'
                  ? '毫秒检索 30 万张：城市、相机、目录名...'
                  : '搜索相册、城市、相机型号...'
              }
              className="w-full pl-10 pr-4 py-2 text-sm bg-[#101014] border border-white/10 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#F2B705]"
            />
          </div>

          <div
            role="tablist"
            aria-label="相册筛选"
            className="inline-flex items-center p-1 bg-[#101014] border border-white/[0.08] rounded-lg"
          >
            {(libraryMode === 'massive'
              ? ([
                  { id: 'all', label: '全部原片' },
                  { id: 'geotagged', label: '含 GPS' },
                  { id: 'favorites', label: '星标精选' },
                ] as const)
              : ([
                  { id: 'all', label: '全部相册' },
                  { id: 'geotagged', label: '已标坐标' },
                  { id: 'untagged', label: '待标记' },
                  { id: 'favorites', label: '精选收藏' },
                ] as const)
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white/12 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {libraryMode === 'albums' && (
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#141419] hover:bg-[#1e1e26] border border-white/10 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#F2B705]" aria-hidden="true" />
            <span>新建相册</span>
          </button>
        )}
      </section>

      {/* Massive 300k Instant Virtualized Multi-Folder Workspace */}
      {libraryMode === 'massive' ? (
        <section className="flex flex-col lg:flex-row gap-6 items-stretch">
          <FolderTreeSidebar
            folders={massiveIndex.folders}
            years={massiveIndex.years}
            totalPhotos={massiveIndex.count}
            selectedYear={selectedYear}
            selectedFolderId={selectedFolderId}
            onSelectAll={() => {
              setSelectedYear(null);
              setSelectedFolderId(null);
            }}
            onSelectYear={(year) => {
              setSelectedYear(year);
              setSelectedFolderId(null);
            }}
            onSelectFolder={(folderId) => {
              const target = massiveIndex.folders[folderId];
              setSelectedYear(target?.year ?? null);
              setSelectedFolderId(folderId);
            }}
          />

          <div className="flex-1 min-w-0">
            <VirtualPhotoGrid
              index={massiveIndex}
              filteredIndices={massiveFilterResult.indices}
              onSelectPhoto={onSelectMassivePhoto}
              onToggleFavorite={onToggleMassiveFavorite}
              favoriteRevision={massiveFavRevision}
            />
          </div>
        </section>
      ) : (
        <>
          {/* Inline Create Album Drawer */}
          {creating && (
            <form
              onSubmit={handleCreateSubmit}
              className="p-5 bg-[#101014] border border-white/10 rounded-2xl flex flex-col md:flex-row items-stretch md:items-end gap-4"
            >
              <div className="flex-1 space-y-1.5">
                <label htmlFor="new-album-title" className="text-xs text-zinc-400">
                  相册名称
                </label>
                <input
                  id="new-album-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="例如：川西秋色环线"
                  className="w-full px-3.5 py-2 text-sm bg-[#08080a] border border-white/10 rounded-lg text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#F2B705]"
                />
              </div>
              <div className="flex-1 space-y-1.5">
                <label htmlFor="new-album-subtitle" className="text-xs text-zinc-400">
                  一句话简介
                </label>
                <input
                  id="new-album-subtitle"
                  type="text"
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder="例如：新都桥与鱼子西日落纪实"
                  className="w-full px-3.5 py-2 text-sm bg-[#08080a] border border-white/10 rounded-lg text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#F2B705]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-[#050505] bg-[#F2B705] hover:bg-[#ffca28] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  创建相册
                </button>
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white bg-white/5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  取消
                </button>
              </div>
            </form>
          )}

          {/* Media-First Bento Album Grid */}
          {filteredAlbums.length === 0 ? (
            <div className="py-20 text-center border border-white/[0.08] rounded-2xl bg-[#0b0b0e]">
              <p className="text-sm text-zinc-300">没有找到符合条件的相册</p>
              <p className="text-xs text-zinc-500 mt-1">
                试试调整关键词，或点击右上角导入本地照片
              </p>
            </div>
          ) : (
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 auto-rows-[280px] lg:auto-rows-[300px]">
              {filteredAlbums.map((album, idx) => {
                const albumPhotos = photosByAlbum.get(album.id) ?? [];
                const cover =
                  albumPhotos.find((p) => p.id === album.coverPhotoId) ?? albumPhotos[0];
                const isHeroTile =
                  idx === 0 && filteredAlbums.length >= 3 && filter === 'all' && !searchQuery;

                return (
                  <article
                    key={album.id}
                    className={`group relative rounded-2xl overflow-hidden bg-[#101014] border border-white/[0.08] ${
                      isHeroTile ? 'md:col-span-2 lg:col-span-2 lg:row-span-2' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectAlbum(album.id)}
                      className="block w-full h-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
                    >
                      <ResilientPhoto
                        src={cover?.url}
                        alt={album.title}
                        fallbackTitle={album.title}
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />

                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />

                      <div className="absolute inset-x-0 bottom-0 p-6 flex flex-col justify-end gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                          <span className={album.location ? 'text-[#F2B705]' : 'text-zinc-400'}>
                            {album.location ? album.location.name : '未标记地理位置'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{album.dateRange}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-data">{albumPhotos.length} 张</span>
                        </div>

                        <h2
                          className={`font-display font-semibold tracking-tight text-white [text-wrap:balance] ${
                            isHeroTile ? 'text-2xl md:text-3xl' : 'text-xl'
                          }`}
                        >
                          {album.title}
                        </h2>

                        <p className="text-xs md:text-sm text-zinc-300/90 line-clamp-1">
                          {album.subtitle}
                        </p>

                        {album.location && (
                          <p className="font-mono-data text-[11px] text-zinc-400 pt-0.5">
                            {formatCoordinates(album.location.lat, album.location.lng)}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="absolute top-4 right-4 flex items-center gap-2 opacity-90 md:opacity-0 md:group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditAlbumLocation(album.id);
                        }}
                        title="标记或修改地理位置"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-black/75 hover:bg-[#F2B705] hover:text-[#050505] backdrop-blur-md border border-white/15 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{album.location ? '改坐标' : '标位置'}</span>
                      </button>
                      {album.location && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToMap(album.id);
                          }}
                          title="在高德地图中查看"
                          className="p-2 text-white bg-black/75 hover:bg-white hover:text-[#050505] backdrop-blur-md border border-white/15 rounded-lg transition-colors duration-150 cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}
    </main>
  );
}
