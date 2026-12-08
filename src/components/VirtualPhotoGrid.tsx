import { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, MapPin } from 'lucide-react';
import type { MassivePhotoIndex } from '../utils/massiveIndex';
import { getMassivePhotoMeta } from '../utils/massiveIndex';
import { ResilientPhoto } from './ResilientPhoto';

interface VirtualPhotoGridProps {
  index: MassivePhotoIndex;
  filteredIndices: Int32Array;
  onSelectPhoto: (massiveIdx: number) => void;
  onToggleFavorite: (massiveIdx: number) => void;
  favoriteRevision: number;
}

const GAP = 16;
const OVERSCAN_ROWS = 2;

export function VirtualPhotoGrid({
  index,
  filteredIndices,
  onSelectPhoto,
  onToggleFavorite,
  favoriteRevision,
}: VirtualPhotoGridProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState({ width: 1000, height: 640 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      setViewport({
        width: el.clientWidth || 1000,
        height: el.clientHeight || 640,
      });
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Reset scroll to top when filter result changes drastically
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [filteredIndices]);

  const columns = useMemo(() => {
    if (viewport.width >= 1200) return 5;
    if (viewport.width >= 900) return 4;
    if (viewport.width >= 600) return 3;
    return 2;
  }, [viewport.width]);

  const cardWidth = Math.max(140, (viewport.width - GAP * (columns - 1)) / columns);
  const cardHeight = Math.round(cardWidth * 0.78) + 46;
  const rowStride = cardHeight + GAP;

  const totalCount = filteredIndices.length;
  const totalRows = Math.ceil(totalCount / columns);
  const totalHeight = Math.max(rowStride, totalRows * rowStride);

  const startRow = Math.max(0, Math.floor(scrollTop / rowStride) - OVERSCAN_ROWS);
  const endRow = Math.min(
    totalRows - 1,
    Math.ceil((scrollTop + viewport.height) / rowStride) + OVERSCAN_ROWS
  );

  // Extract visible slice only (~20 to 40 DOM nodes even for 300,000 photos!)
  const visibleItems = useMemo(() => {
    if (totalCount === 0) return [];
    const items: { row: number; col: number; massiveIdx: number }[] = [];
    for (let r = startRow; r <= endRow; r++) {
      const base = r * columns;
      for (let c = 0; c < columns; c++) {
        const pos = base + c;
        if (pos >= totalCount) break;
        items.push({ row: r, col: c, massiveIdx: filteredIndices[pos] });
      }
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredIndices, startRow, endRow, columns, totalCount, favoriteRevision]);

  const currentTopPhoto = useMemo(() => {
    if (totalCount === 0) return null;
    const approxPos = Math.min(
      totalCount - 1,
      Math.max(0, Math.floor(scrollTop / rowStride) * columns)
    );
    return getMassivePhotoMeta(index, filteredIndices[approxPos]);
  }, [index, filteredIndices, scrollTop, rowStride, columns, totalCount]);

  const scrollProgress =
    totalHeight > viewport.height
      ? Math.min(100, Math.round((scrollTop / (totalHeight - viewport.height)) * 100))
      : 0;

  const handleScrub = (pct: number) => {
    const el = containerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, totalHeight - viewport.height);
    const nextTop = (pct / 100) * maxScroll;
    el.scrollTop = nextTop;
    setScrollTop(nextTop);
  };

  if (totalCount === 0) {
    return (
      <div className="h-[60vh] flex flex-col items-center justify-center border border-white/[0.08] rounded-2xl bg-[#0b0b0f] text-center p-8">
        <p className="text-sm text-zinc-300">当前筛选条件下暂无影像</p>
        <p className="text-xs text-zinc-500 mt-1">尝试切换左侧目录或清除搜索关键词</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Fast Scrubber Bar for 300,000-photo instant jumping */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2.5 bg-[#0e0e12] border border-white/[0.08] rounded-xl text-xs">
        <div className="flex flex-wrap items-center gap-2 text-zinc-400">
          <span>
            命中{' '}
            <strong className="font-mono-data text-white">{totalCount.toLocaleString()}</strong> 张
          </span>
          <span aria-hidden="true">·</span>
          <span>
            当前仅挂载{' '}
            <strong className="font-mono-data text-[#F2B705]">{visibleItems.length}</strong> 个 DOM
            节点
          </span>
          {currentTopPhoto && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-data text-zinc-300">
                {currentTopPhoto.capturedAt} · {currentTopPhoto.city}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 min-w-[200px] sm:min-w-[260px]">
          <span className="text-[11px] text-zinc-500 whitespace-nowrap">极速时间跳转</span>
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={scrollProgress}
            onChange={(e) => handleScrub(Number(e.target.value))}
            aria-label="极速拖动浏览海量照片"
            className="flex-1 accent-[#F2B705] cursor-pointer"
          />
          <span className="font-mono-data text-[11px] text-zinc-400 w-9 text-right">
            {scrollProgress}%
          </span>
        </div>
      </div>

      {/* Virtualized Viewport Container */}
      <div
        ref={containerRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="relative h-[calc(100vh-290px)] min-h-[460px] overflow-y-auto pr-2"
      >
        <div style={{ height: `${totalHeight}px`, position: 'relative' }}>
          {visibleItems.map(({ row, col, massiveIdx }) => {
            const meta = getMassivePhotoMeta(index, massiveIdx);
            const top = row * rowStride;
            const left = col * (cardWidth + GAP);

            return (
              <article
                key={massiveIdx}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: `${cardWidth}px`,
                  height: `${cardHeight}px`,
                  transform: `translate3d(${left}px, ${top}px, 0)`,
                }}
                className="group rounded-xl overflow-hidden bg-[#0f0f13] border border-white/[0.08] flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onSelectPhoto(massiveIdx)}
                  className="relative flex-1 overflow-hidden cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
                >
                  <ResilientPhoto
                    src={meta.url}
                    alt={meta.title}
                    className="w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.04]"
                  />
                  {meta.hasGeo && (
                    <span
                      title={meta.locationName}
                      className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] text-white bg-black/72 backdrop-blur-sm rounded"
                    >
                      <MapPin className="w-2.5 h-2.5 text-[#F2B705]" aria-hidden="true" />
                      <span>{meta.city}</span>
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(massiveIdx)}
                  aria-label={meta.favorite ? '取消收藏' : '收藏'}
                  className={`absolute top-2 right-2 p-1.5 rounded-full bg-black/60 transition-colors cursor-pointer ${
                    meta.favorite
                      ? 'text-[#F2B705]'
                      : 'text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-white'
                  }`}
                >
                  <Heart
                    className="w-3.5 h-3.5"
                    fill={meta.favorite ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                </button>

                <div className="h-[46px] px-2.5 py-1.5 flex flex-col justify-center bg-[#0f0f13] shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-zinc-200 truncate">
                      {meta.title}
                    </span>
                    <span className="font-mono-data text-[10px] text-zinc-500 shrink-0">
                      {meta.capturedAt.slice(2)}
                    </span>
                  </div>
                  <div className="font-mono-data text-[10px] text-zinc-500 truncate mt-0.5">
                    {meta.camera} · {meta.focalLength} · {meta.aperture}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
