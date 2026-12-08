import { useRef, useState } from 'react';
import { FolderUp, ImagePlus, MapPin, X } from 'lucide-react';
import type { Album, GeoLocation, PhotoItem } from '../types';
import { parseLocalImageFile } from '../utils/exif';
import { CHINA_PRESET_LOCATIONS } from '../utils/geo';

interface ImportModalProps {
  albums: Album[];
  defaultAlbumId?: string | null;
  onImportComplete: (payload: {
    targetAlbumId: string | 'new';
    newAlbumTitle?: string;
    newAlbumLocation?: GeoLocation | null;
    photos: Omit<PhotoItem, 'albumId'>[];
  }) => void;
  onClose: () => void;
}

interface PendingUpload {
  id: string;
  fileName: string;
  url: string;
  capturedAt: string;
  fileSize: string;
  exif: PhotoItem['exif'];
  location?: GeoLocation;
}

const MAX_BATCH_FILES = 160;
const CONCURRENCY = 6;

export function ImportModal({
  albums,
  defaultAlbumId,
  onImportComplete,
  onClose,
}: ImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [targetAlbumId, setTargetAlbumId] = useState<string>(defaultAlbumId || 'new');
  const [newAlbumTitle, setNewAlbumTitle] = useState('');
  const [selectedPresetName, setSelectedPresetName] = useState('');
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const imageFiles = Array.from(fileList)
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, MAX_BATCH_FILES);
    if (imageFiles.length === 0) return;

    const firstPath = (imageFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath;
    if (firstPath && !newAlbumTitle) {
      const folderName = firstPath.split('/')[0];
      if (folderName) setNewAlbumTitle(folderName);
    }

    setProgress({ done: 0, total: imageFiles.length });
    let completed = 0;

    try {
      for (let i = 0; i < imageFiles.length; i += CONCURRENCY) {
        const chunk = imageFiles.slice(i, i + CONCURRENCY);
        const batchResults = await Promise.all(
          chunk.map(async (file): Promise<PendingUpload | null> => {
            try {
              const { dataUrl, meta } = await parseLocalImageFile(file);
              return {
                id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                fileName: file.name.replace(/\.[^.]+$/, ''),
                url: dataUrl,
                capturedAt: meta.capturedAt,
                fileSize: meta.fileSize,
                exif: meta.exif,
                location: meta.location,
              };
            } catch {
              return null;
            }
          })
        );

        const valid = batchResults.filter((r): r is PendingUpload => r !== null);
        completed += chunk.length;
        setPending((prev) => [...prev, ...valid]);
        setProgress({ done: completed, total: imageFiles.length });
      }
    } finally {
      setProgress(null);
    }
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (pending.length === 0) return;

    const preset = CHINA_PRESET_LOCATIONS.find((l) => l.name === selectedPresetName);
    const detectedLocation = pending.find((p) => p.location)?.location ?? null;
    const resolvedLocation: GeoLocation | null = preset
      ? {
          name: preset.name,
          province: preset.province,
          city: preset.city,
          lat: preset.lat,
          lng: preset.lng,
          coordSystem: 'GCJ02',
        }
      : detectedLocation;

    onImportComplete({
      targetAlbumId: targetAlbumId === 'new' ? 'new' : targetAlbumId,
      newAlbumTitle:
        newAlbumTitle.trim() || `本地导入相册 (${new Date().toISOString().slice(5, 10)})`,
      newAlbumLocation: resolvedLocation,
      photos: pending.map((item) => ({
        id: item.id,
        title: item.fileName,
        url: item.url,
        capturedAt: item.capturedAt,
        fileSize: item.fileSize,
        exif: item.exif,
        location: item.location ?? resolvedLocation ?? undefined,
        isLocal: true,
      })),
    });
  };

  const gpsDetectedCount = pending.filter((p) => Boolean(p.location)).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="导入本地照片"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-[#0e0e12] border border-white/12 rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">导入本地照片或目录</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              并发生成轻量化 WebP 缩略图并自动纠偏 EXIF GPS，几十万张级别请配合「桌面架构」Rust 原生索引
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导入窗口"
            className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`p-7 rounded-2xl border border-dashed text-center transition-colors ${
              isDragging ? 'border-[#F2B705] bg-[#F2B705]/10' : 'border-white/15 bg-[#14141a]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />
            <input
              ref={folderInputRef}
              type="file"
              accept="image/*"
              multiple
              webkitdirectory=""
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />

            <p className="text-sm text-white font-medium">
              {progress
                ? `正在并发压缩缩略图与解析 EXIF (${progress.done} / ${progress.total})...`
                : '将本地照片拖拽到此处，或选择多张文件 / 嵌套文件夹'}
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Web 预览版单次支持并发导入最高 {MAX_BATCH_FILES} 张并生成 WebP 缓存，原生 Rust 版无上限秒级扫描
            </p>

            {progress && (
              <div className="mt-4 max-w-sm mx-auto h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#F2B705] transition-all duration-150"
                  style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                />
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#050505] bg-[#F2B705] hover:bg-[#ffca28] rounded-lg transition-colors cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" aria-hidden="true" />
                <span>选择多张照片</span>
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <FolderUp className="w-4 h-4 text-[#F2B705]" aria-hidden="true" />
                <span>选择整个本地文件夹</span>
              </button>
            </div>
          </div>

          {pending.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>
                  已就绪 <strong className="font-mono-data text-white">{pending.length}</strong> 张图片
                  {gpsDetectedCount > 0 && (
                    <span className="text-[#F2B705] ml-2">
                      · 自动识别出 {gpsDetectedCount} 张含 GPS 坐标
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setPending([])}
                  className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
                >
                  清空列表
                </button>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-36 overflow-y-auto pr-1">
                {pending.slice(0, 36).map((item) => (
                  <div
                    key={item.id}
                    className="relative aspect-square rounded-lg overflow-hidden border border-white/10 bg-[#15151a]"
                  >
                    <img
                      src={item.url}
                      alt={item.fileName}
                      className="w-full h-full object-cover"
                    />
                    {item.location && (
                      <span
                        title={item.location.name}
                        className="absolute bottom-1 right-1 p-1 rounded bg-black/75 text-[#F2B705]"
                      >
                        <MapPin className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="import-album-select" className="text-xs text-zinc-400">
                归档到目标相册
              </label>
              <select
                id="import-album-select"
                value={targetAlbumId}
                onChange={(e) => setTargetAlbumId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
              >
                <option value="new">+ 新建独立相册</option>
                {albums.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </div>

            {targetAlbumId === 'new' && (
              <div className="space-y-1.5">
                <label htmlFor="import-new-title" className="text-xs text-zinc-400">
                  新相册名称
                </label>
                <input
                  id="import-new-title"
                  type="text"
                  value={newAlbumTitle}
                  onChange={(e) => setNewAlbumTitle(e.target.value)}
                  placeholder="例如：2026 秋日川西之行"
                  className="w-full px-3.5 py-2 text-sm bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
                />
              </div>
            )}

            {targetAlbumId === 'new' && (
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="import-location" className="text-xs text-zinc-400">
                  可选：预先标记地理位置（若照片不含 EXIF GPS）
                </label>
                <select
                  id="import-location"
                  value={selectedPresetName}
                  onChange={(e) => setSelectedPresetName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
                >
                  <option value="">自动使用照片 EXIF GPS（或稍后在地图点选）</option>
                  {CHINA_PRESET_LOCATIONS.map((loc) => (
                    <option key={loc.name} value={loc.name}>
                      {loc.name}（{loc.province}）
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white bg-white/5 rounded-lg transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={pending.length === 0 || progress !== null}
              className="px-5 py-2 text-xs font-semibold text-[#050505] bg-[#F2B705] hover:bg-[#ffca28] disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
            >
              导入并归档 ({pending.length})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
