import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Heart,
  Info,
  MapPin,
  Maximize2,
  Minus,
  RotateCw,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Album, PhotoItem } from '../types';
import { formatCoordinates, gcj02ToWgs84 } from '../utils/geo';
import { ResilientPhoto } from './ResilientPhoto';

export interface AdjacentPhotoThumb {
  id: string;
  title: string;
  url: string;
  caption?: string;
}

interface LightboxModalProps {
  photo: PhotoItem;
  album?: Album;
  adjacentPhotos: AdjacentPhotoThumb[];
  positionLabel: string;
  hasPrev: boolean;
  hasNext: boolean;
  onSelectAdjacent: (id: string) => void;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: (photoId: string) => void;
  onUpdatePhotoNotes: (photoId: string, title: string, notes: string) => void;
  onEditPhotoLocation: (photoId: string) => void;
  onJumpToMap: (albumId: string) => void;
}

const ZOOM_STEPS = [1, 1.5, 2, 2.5];

export function LightboxModal({
  photo,
  album,
  adjacentPhotos,
  positionLabel,
  hasPrev,
  hasNext,
  onSelectAdjacent,
  onClose,
  onPrev,
  onNext,
  onToggleFavorite,
  onUpdatePhotoNotes,
  onEditPhotoLocation,
  onJumpToMap,
}: LightboxModalProps) {
  const [zoomIndex, setZoomIndex] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [showInspector, setShowInspector] = useState(false);
  const [isMaximized, setIsMaximized] = useState(true);
  const [isMinimized, setIsMinimized] = useState(false);

  const [titleDraft, setTitleDraft] = useState(photo.title);
  const [notesDraft, setNotesDraft] = useState(photo.notes ?? '');

  const activeThumbRef = useRef<HTMLButtonElement | null>(null);

  const zoomScale = ZOOM_STEPS[zoomIndex];

  useEffect(() => {
    setTitleDraft(photo.title);
    setNotesDraft(photo.notes ?? '');
    setZoomIndex(0);
    setRotation(0);
  }, [photo.id, photo.title, photo.notes]);

  useEffect(() => {
    if (!isMinimized && activeThumbRef.current) {
      activeThumbRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [photo.id, isMinimized]);

  useEffect(() => {
    if (isMinimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') onClose();
        return;
      }
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && hasPrev) onPrev();
      if (e.key === 'ArrowRight' && hasNext) onNext();
      if (e.key === '+' || e.key === '=') {
        setZoomIndex((z) => Math.min(ZOOM_STEPS.length - 1, z + 1));
      }
      if (e.key === '-') {
        setZoomIndex((z) => Math.max(0, z - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onPrev, onNext, hasPrev, hasNext, isMinimized]);

  const effectiveLoc = photo.location ?? album?.location ?? null;
  const wgs = effectiveLoc ? gcj02ToWgs84(effectiveLoc.lat, effectiveLoc.lng) : null;

  const handleSaveMeta = () => {
    onUpdatePhotoNotes(photo.id, titleDraft.trim() || photo.title, notesDraft.trim());
  };

  // Minimized Windows taskbar restore dock
  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 bg-[#0d0d12]/96 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl p-2 flex items-center gap-3 max-w-sm">
        <div className="w-11 h-9 rounded-md overflow-hidden border border-white/10 shrink-0">
          <ResilientPhoto
            src={photo.url}
            alt={photo.title}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-white truncate">{photo.title}</div>
          <div className="font-mono-data text-[11px] text-zinc-400">{positionLabel} · 已最小化</div>
        </div>
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          title="还原查看器窗口"
          className="p-2 text-zinc-200 hover:text-[#F2B705] hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="关闭"
          className="p-2 text-zinc-300 hover:text-white hover:bg-[#E81123] rounded-lg transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={photo.title}
      className={`fixed inset-0 z-50 flex items-center justify-center transition-colors duration-150 ${
        isMaximized ? 'bg-[#050505]' : 'bg-black/75 backdrop-blur-sm p-4 md:p-8'
      }`}
    >
      <div
        className={`flex flex-col bg-[#060608] overflow-hidden transition-all duration-200 ${
          isMaximized
            ? 'w-full h-full'
            : 'w-full max-w-[1280px] h-[88vh] rounded-xl border border-white/15 shadow-2xl'
        }`}
      >
        {/* Windows Native Title Bar: Left photo info, Top-Right Minimize / Maximize / Close */}
        <header className="h-11 pl-4 pr-0 bg-[#0b0b0f] border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0 select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xs font-medium text-white truncate">{photo.title}</span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span className="font-mono-data text-[11px] text-zinc-400 shrink-0">
              {photo.capturedAt}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-zinc-600">
              ·
            </span>
            <span className="hidden sm:inline font-mono-data text-[11px] text-[#F2B705] shrink-0">
              {positionLabel}
            </span>
            {effectiveLoc && (
              <>
                <span aria-hidden="true" className="hidden md:inline text-zinc-600">
                  ·
                </span>
                <span className="hidden md:inline text-[11px] text-zinc-400 truncate">
                  {effectiveLoc.name}
                </span>
              </>
            )}
          </div>

          {/* Authentic Windows 11 Window Controls: Minimize, Maximize/Restore, Close */}
          <div className="flex items-center h-full shrink-0">
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              aria-label="最小化"
              title="最小化"
              className="w-11 h-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => setIsMaximized((m) => !m)}
              aria-label={isMaximized ? '向下还原窗口' : '最大化窗口'}
              title={isMaximized ? '向下还原' : '最大化'}
              className="w-11 h-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              {isMaximized ? (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <Square className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭窗口"
              title="关闭 (ESC)"
              className="w-12 h-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-[#E81123] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.85} />
            </button>
          </div>
        </header>

        {/* Main Workspace: Photo Canvas + Optional Right EXIF Drawer */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {/* Image Stage */}
            <div className="relative flex-1 min-h-0 flex items-center justify-center p-4 md:p-6 overflow-hidden bg-[#050505]">
              {hasPrev && (
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="上一张"
                  className="absolute left-4 top-1/2 -translate-y-1/2 z-10 p-2.5 rounded-full bg-black/65 hover:bg-black/95 text-white border border-white/15 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <div
                onClick={() =>
                  setZoomIndex((z) => (z >= ZOOM_STEPS.length - 1 ? 0 : z + 1))
                }
                style={{
                  transform: `scale(${zoomScale}) rotate(${rotation}deg)`,
                }}
                className={`transition-transform duration-200 ease-out flex items-center justify-center max-h-full max-w-full ${
                  zoomScale > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in'
                }`}
              >
                <ResilientPhoto
                  src={photo.url}
                  alt={photo.title}
                  className="max-h-[calc(100vh-248px)] max-w-full object-contain rounded-md shadow-2xl select-none"
                />
              </div>

              {hasNext && (
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="下一张"
                  className="absolute right-4 top-1/2 -translate-y-1/2 z-10 p-2.5 rounded-full bg-black/65 hover:bg-black/95 text-white border border-white/15 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Bottom Action Bar directly below the photo */}
            <div className="px-4 py-2.5 bg-[#09090d] border-t border-white/[0.08] flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={onPrev}
                title="上一张 (←)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">上一张</span>
              </button>

              <div className="h-4 w-px bg-white/10 mx-1" aria-hidden="true" />

              <button
                type="button"
                disabled={zoomIndex === 0}
                onClick={() => setZoomIndex((z) => Math.max(0, z - 1))}
                title="缩小 (-)"
                aria-label="缩小"
                className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoomIndex(0)}
                title="重置缩放"
                className="font-mono-data text-xs text-zinc-300 hover:text-white px-2 py-1 rounded hover:bg-white/[0.06] min-w-[48px] text-center cursor-pointer"
              >
                {Math.round(zoomScale * 100)}%
              </button>
              <button
                type="button"
                disabled={zoomIndex === ZOOM_STEPS.length - 1}
                onClick={() => setZoomIndex((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))}
                title="放大 (+)"
                aria-label="放大"
                className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                title="顺时针旋转 90°"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span className="hidden md:inline">旋转</span>
              </button>

              <div className="h-4 w-px bg-white/10 mx-1" aria-hidden="true" />

              <button
                type="button"
                onClick={() => onToggleFavorite(photo.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  photo.favorite
                    ? 'bg-[#F2B705]/15 text-[#F2B705]'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Heart className="w-3.5 h-3.5" fill={photo.favorite ? 'currentColor' : 'none'} />
                <span>{photo.favorite ? '已收藏' : '收藏'}</span>
              </button>

              {!photo.id.startsWith('massive-') && (
                <button
                  type="button"
                  onClick={() => onEditPhotoLocation(photo.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#F2B705]" />
                  <span>{effectiveLoc ? '修改位置' : '标记位置'}</span>
                </button>
              )}

              {effectiveLoc && album && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToMap(album.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-[#F2B705] hover:bg-white/[0.08] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-[#F2B705]" />
                  <span>地图定位</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowInspector((s) => !s)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showInspector
                    ? 'bg-white/14 text-[#F2B705]'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Info className="w-3.5 h-3.5" />
                <span>EXIF 信息</span>
              </button>

              <div className="h-4 w-px bg-white/10 mx-1" aria-hidden="true" />

              <button
                type="button"
                disabled={!hasNext}
                onClick={onNext}
                title="下一张 (→)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="hidden sm:inline">下一张</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Bottom Adjacent Photos Filmstrip */}
            {adjacentPhotos.length > 0 && (
              <div
                aria-label="相邻照片缩略图"
                className="h-[88px] px-4 py-2.5 bg-[#07070a] border-t border-white/[0.06] flex items-center gap-2 overflow-x-auto shrink-0"
              >
                <div className="flex items-center gap-2 mx-auto">
                  {adjacentPhotos.map((item) => {
                    const isActive = item.id === photo.id;
                    return (
                      <button
                        key={item.id}
                        ref={isActive ? activeThumbRef : null}
                        type="button"
                        onClick={() => onSelectAdjacent(item.id)}
                        title={item.caption ? `${item.title} · ${item.caption}` : item.title}
                        className={`relative shrink-0 rounded-lg overflow-hidden transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] ${
                          isActive
                            ? 'w-[92px] h-[64px] ring-2 ring-[#F2B705] opacity-100 scale-[1.03]'
                            : 'w-[76px] h-[54px] border border-white/10 opacity-55 hover:opacity-95'
                        }`}
                      >
                        <ResilientPhoto
                          src={item.url}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-1 bg-[#F2B705]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Collapsible Right EXIF & Geo Inspector */}
          {showInspector && (
            <aside className="w-80 lg:w-96 border-l border-white/[0.08] bg-[#0b0b0f] p-6 overflow-y-auto space-y-6 shrink-0">
              <div className="space-y-3">
                <h3 className="text-xs font-medium text-zinc-400">影像标题与笔记</h3>
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={handleSaveMeta}
                  readOnly={photo.id.startsWith('massive-')}
                  className="w-full px-3 py-2 text-sm bg-[#141419] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
                />
                <textarea
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  onBlur={handleSaveMeta}
                  readOnly={photo.id.startsWith('massive-')}
                  placeholder="记录拍摄时的光线、构图或心情..."
                  className="w-full px-3 py-2 text-xs bg-[#141419] border border-white/10 rounded-lg text-zinc-300 placeholder:text-zinc-600 focus:outline-none focus:border-[#F2B705] resize-none leading-relaxed"
                />
              </div>

              <div className="pt-5 border-t border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium text-zinc-400">地理坐标与位置</h3>
                  {!photo.id.startsWith('massive-') && (
                    <button
                      type="button"
                      onClick={() => onEditPhotoLocation(photo.id)}
                      className="inline-flex items-center gap-1 text-xs text-[#F2B705] hover:underline cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{effectiveLoc ? '修改坐标' : '标记位置'}</span>
                    </button>
                  )}
                </div>

                {effectiveLoc ? (
                  <div className="space-y-2 text-xs">
                    <div className="text-sm font-medium text-white">{effectiveLoc.name}</div>
                    <div className="text-zinc-400">
                      {effectiveLoc.province} · {effectiveLoc.city}
                    </div>
                    <div className="pt-1 space-y-1 font-mono-data text-[11px] text-zinc-400">
                      <div>GCJ-02 (高德): {formatCoordinates(effectiveLoc.lat, effectiveLoc.lng)}</div>
                      {wgs && <div>WGS-84 (GPS): {formatCoordinates(wgs.lat, wgs.lng)}</div>}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">该照片尚未关联地理坐标，可点击下方「标记位置」进行设置。</p>
                )}
              </div>

              <div className="pt-5 border-t border-white/[0.08] space-y-3">
                <h3 className="text-xs font-medium text-zinc-400">光学与 EXIF 参数</h3>
                <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
                  <div>
                    <dt className="text-zinc-500">机身</dt>
                    <dd className="text-zinc-200 mt-0.5 truncate">
                      {photo.exif.camera || '未记录'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">镜头</dt>
                    <dd className="text-zinc-200 mt-0.5 truncate">
                      {photo.exif.lens || '未记录'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">焦段 / 光圈</dt>
                    <dd className="font-mono-data text-zinc-200 mt-0.5">
                      {photo.exif.focalLength || '--'} · {photo.exif.aperture || '--'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">快门 / ISO</dt>
                    <dd className="font-mono-data text-zinc-200 mt-0.5">
                      {photo.exif.shutter || '--'} · {photo.exif.iso ? `ISO ${photo.exif.iso}` : '--'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">分辨率</dt>
                    <dd className="font-mono-data text-zinc-200 mt-0.5">
                      {photo.exif.resolution || '自动识别'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">文件体积</dt>
                    <dd className="font-mono-data text-zinc-200 mt-0.5">
                      {photo.fileSize || '--'}
                    </dd>
                  </div>
                </dl>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
