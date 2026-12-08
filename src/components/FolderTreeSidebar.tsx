import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Folder, HardDrive } from 'lucide-react';
import type { VirtualFolderNode } from '../utils/massiveIndex';

interface FolderTreeSidebarProps {
  folders: VirtualFolderNode[];
  years: number[];
  totalPhotos: number;
  selectedYear: number | null;
  selectedFolderId: number | null;
  onSelectAll: () => void;
  onSelectYear: (year: number) => void;
  onSelectFolder: (folderId: number) => void;
}

export function FolderTreeSidebar({
  folders,
  years,
  totalPhotos,
  selectedYear,
  selectedFolderId,
  onSelectAll,
  onSelectYear,
  onSelectFolder,
}: FolderTreeSidebarProps) {
  const [expandedYears, setExpandedYears] = useState<Record<number, boolean>>({
    2026: true,
    2025: true,
  });

  const foldersByYear = useMemo(() => {
    const map = new Map<number, VirtualFolderNode[]>();
    for (const f of folders) {
      const list = map.get(f.year) ?? [];
      list.push(f);
      map.set(f.year, list);
    }
    return map;
  }, [folders]);

  const toggleYearExpand = (year: number) => {
    setExpandedYears((prev) => ({ ...prev, [year]: !prev[year] }));
  };

  return (
    <aside className="w-full lg:w-68 shrink-0 bg-[#0c0c10] border border-white/[0.08] rounded-2xl flex flex-col overflow-hidden lg:h-[calc(100vh-236px)] lg:min-h-[516px]">
      <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-medium text-white">
          <HardDrive className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
          <span>本地磁盘目录树</span>
        </div>
        <span className="font-mono-data text-[11px] text-zinc-500">{folders.length} 目录</span>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <button
          type="button"
          onClick={onSelectAll}
          className={`w-full px-3 py-2 rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
            selectedYear === null && selectedFolderId === null
              ? 'bg-[#F2B705]/15 text-[#F2B705] font-medium'
              : 'text-zinc-300 hover:bg-white/[0.04]'
          }`}
        >
          <span className="truncate font-mono-data">D:\Photos (全部)</span>
          <span className="font-mono-data text-[11px] opacity-80">
            {totalPhotos.toLocaleString()}
          </span>
        </button>

        {years.map((year) => {
          const yearFolders = foldersByYear.get(year) ?? [];
          const yearCount = yearFolders.reduce((sum, f) => sum + f.photoCount, 0);
          const isExpanded = Boolean(expandedYears[year]);
          const isYearActive = selectedYear === year && selectedFolderId === null;

          return (
            <div key={year} className="space-y-0.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleYearExpand(year)}
                  aria-label={isExpanded ? `折叠 ${year} 年目录` : `展开 ${year} 年目录`}
                  className="p-1.5 text-zinc-500 hover:text-zinc-200 rounded cursor-pointer"
                >
                  {isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectYear(year)}
                  className={`flex-1 px-2 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
                    isYearActive
                      ? 'bg-white/10 text-[#F2B705] font-medium'
                      : 'text-zinc-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="font-mono-data">{year} 年</span>
                  <span className="font-mono-data text-[11px] text-zinc-500">
                    {yearCount.toLocaleString()}
                  </span>
                </button>
              </div>

              {isExpanded && (
                <div className="pl-6 space-y-0.5">
                  {yearFolders.map((folder) => {
                    const active = selectedFolderId === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => onSelectFolder(folder.id)}
                        title={folder.fullPath}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F2B705]/15 text-[#F2B705] font-medium'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <Folder className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
                          <span className="truncate">{folder.name}</span>
                        </span>
                        <span className="font-mono-data text-[10px] text-zinc-500 shrink-0">
                          {folder.photoCount.toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
