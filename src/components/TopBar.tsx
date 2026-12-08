import type { AppView } from '../types';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onOpenImport: () => void;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'gallery', label: '相册库' },
  { id: 'map', label: '地图足迹' },
  { id: 'timeline', label: '时间轴' },
  { id: 'architecture', label: '桌面架构' },
];

export function TopBar({ activeView, onSelectView, onOpenImport }: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 h-16 bg-[#050505]/90 backdrop-blur-md border-b border-white/[0.08]">
      <div className="max-w-[1440px] mx-auto h-full px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('gallery')}
          className="font-display text-lg font-bold tracking-tight text-white hover:text-[#F2B705] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] rounded"
        >
          光影志
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="主导航" className="flex items-center gap-6 md:gap-8 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-5 text-sm font-medium transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#F2B705] ${
                  isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#F2B705]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onOpenImport}
            className="px-4 py-2 text-xs md:text-sm font-semibold text-[#050505] bg-[#F2B705] hover:bg-[#ffca28] active:scale-[0.98] rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            导入本地照片
          </button>
        </div>
      </div>
    </header>
  );
}
