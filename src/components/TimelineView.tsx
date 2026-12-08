import { useMemo } from 'react';
import { Compass, Heart, MapPin } from 'lucide-react';
import type { Album, PhotoItem } from '../types';
import { formatCoordinates } from '../utils/geo';
import { ResilientPhoto } from './ResilientPhoto';

interface TimelineViewProps {
  albums: Album[];
  photos: PhotoItem[];
  onOpenPhoto: (photoId: string) => void;
  onJumpToMap: (albumId: string) => void;
  onToggleFavorite: (photoId: string) => void;
}

export function TimelineView({
  albums,
  photos,
  onOpenPhoto,
  onJumpToMap,
  onToggleFavorite,
}: TimelineViewProps) {
  const albumById = useMemo(() => {
    const map = new Map<string, Album>();
    for (const a of albums) map.set(a.id, a);
    return map;
  }, [albums]);

  const groupedByMonth = useMemo(() => {
    const sorted = [...photos].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
    const groups = new Map<string, PhotoItem[]>();
    for (const p of sorted) {
      const ym = p.capturedAt.slice(0, 7);
      const list = groups.get(ym) ?? [];
      list.push(p);
      groups.set(ym, list);
    }
    return Array.from(groups.entries()).map(([monthKey, items]) => {
      const [year, month] = monthKey.split('-');
      return {
        key: monthKey,
        label: year && month ? `${year} 年 ${month} 月` : monthKey,
        items,
      };
    });
  }, [photos]);

  return (
    <main className="max-w-[1440px] mx-auto px-6 py-8 md:py-10 space-y-12">
      <header className="pb-8 border-b border-white/[0.08] max-w-2xl space-y-2">
        <p className="text-xs text-[#F2B705] tracking-wider">编年摄影志</p>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-white [text-wrap:balance]">
          按拍摄时间回望每一帧光影
        </h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          所有本地归档影像按拍摄日期倒序排列，点击任意地理坐标即可瞬间飞跃至高德地图对应位置。
        </p>
      </header>

      <div className="space-y-14">
        {groupedByMonth.map((group) => (
          <section key={group.key} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
            <div className="lg:col-span-3 lg:sticky lg:top-24 lg:self-start space-y-1">
              <h2 className="font-display text-xl font-semibold text-white">{group.label}</h2>
              <p className="font-mono-data text-xs text-zinc-500">
                共 {group.items.length} 张归档原片
              </p>
            </div>

            <div className="lg:col-span-9 space-y-6">
              {group.items.map((photo) => {
                const album = albumById.get(photo.albumId);
                const loc = photo.location ?? album?.location ?? null;

                return (
                  <article
                    key={photo.id}
                    className="grid grid-cols-1 md:grid-cols-12 gap-5 p-4 bg-[#0d0d11] border border-white/[0.08] rounded-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenPhoto(photo.id)}
                      className="md:col-span-5 aspect-[16/10] rounded-xl overflow-hidden cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
                    >
                      <ResilientPhoto
                        src={photo.url}
                        alt={photo.title}
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                    </button>

                    <div className="md:col-span-7 flex flex-col justify-between gap-4 py-1">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                            <span className="font-mono-data">{photo.capturedAt}</span>
                            {album && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{album.title}</span>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(photo.id)}
                            aria-label={photo.favorite ? '取消收藏' : '收藏'}
                            className={`p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer ${
                              photo.favorite ? 'text-[#F2B705]' : 'text-zinc-500 hover:text-white'
                            }`}
                          >
                            <Heart
                              className="w-4 h-4"
                              fill={photo.favorite ? 'currentColor' : 'none'}
                            />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenPhoto(photo.id)}
                          className="text-left font-display text-lg font-semibold text-white hover:text-[#F2B705] transition-colors cursor-pointer"
                        >
                          {photo.title}
                        </button>

                        {photo.notes && (
                          <p className="text-xs md:text-sm text-zinc-400 leading-relaxed line-clamp-2">
                            {photo.notes}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="font-mono-data text-zinc-400 flex flex-wrap items-center gap-2">
                          <span>{photo.exif.camera || '本地原片'}</span>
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
                        </div>

                        {loc && album ? (
                          <button
                            type="button"
                            onClick={() => onJumpToMap(album.id)}
                            className="inline-flex items-center gap-1.5 text-[#F2B705] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{loc.name}</span>
                            <span className="font-mono-data text-zinc-500 hidden sm:inline">
                              ({formatCoordinates(loc.lat, loc.lng)})
                            </span>
                            <Compass className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
                          </button>
                        ) : (
                          <span className="text-zinc-600">未关联地理坐标</span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
