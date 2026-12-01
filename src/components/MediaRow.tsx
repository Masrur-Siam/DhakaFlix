import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CatalogItem, WatchHistoryEntry } from '../types';
import { MediaCard } from './MediaCard';

interface MediaRowProps {
  title: string;
  subtitle?: string;
  items: CatalogItem[];
  servers: Record<string, string>;
  myListSet: Set<string>;
  watchedMap: Record<string, number>;
  historyByItem: Map<string, WatchHistoryEntry>;
  showWatchedBadge: boolean;
  categoryLabels: Record<string, string>;
  eager?: boolean;
  onSeeAll?: () => void;
  onOpenDetail: (item: CatalogItem) => void;
  onQuickPlay: (item: CatalogItem) => void;
  onToggleMyList: (itemId: string, item?: CatalogItem) => void;
  onRemoveHistory?: (itemId: string) => void;
}

export const MediaRow: React.FC<MediaRowProps> = React.memo(
  ({
    title,
    subtitle,
    items,
    servers,
    myListSet,
    watchedMap,
    historyByItem,
    showWatchedBadge,
    categoryLabels,
    eager = false,
    onSeeAll,
    onOpenDetail,
    onQuickPlay,
    onToggleMyList,
    onRemoveHistory,
  }) => {
    const sectionRef = useRef<HTMLElement>(null);
    const scrollerRef = useRef<HTMLDivElement>(null);
    const [mounted, setMounted] = useState(eager);

    useEffect(() => {
      if (mounted) return;
      const el = sectionRef.current;
      if (!el) return;
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            setMounted(true);
            obs.disconnect();
          }
        },
        { rootMargin: '360px 0px' }
      );
      obs.observe(el);
      return () => obs.disconnect();
    }, [mounted]);

    if (items.length === 0) return null;

    const scrollBy = (direction: -1 | 1) => {
      const el = scrollerRef.current;
      if (!el) return;
      const distance = Math.max(320, el.clientWidth * 0.8);
      el.scrollBy({ left: direction * distance, behavior: 'smooth' });
    };

    return (
      <section ref={sectionRef} className="relative py-3 sm:py-4">
        <div className="mb-2.5 flex items-baseline justify-between px-4 sm:px-6 lg:px-10">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="truncate text-base sm:text-xl font-bold tracking-tight text-white">{title}</h2>
            {subtitle && (
              <span className="hidden sm:inline text-xs font-medium text-zinc-400">{subtitle}</span>
            )}
          </div>
          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="shrink-0 flex items-center gap-0.5 text-xs sm:text-sm font-semibold text-zinc-400 transition hover:text-[#E50914]"
            >
              <span>Explore All</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>

        {!mounted ? (
          <div className="flex gap-3 sm:gap-4 overflow-hidden px-4 sm:px-6 lg:px-10 pb-2">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="w-[142px] sm:w-[175px] md:w-[195px] shrink-0 aspect-[2/3] rounded-lg skeleton-shimmer"
              />
            ))}
          </div>
        ) : (
          <div className="group/row relative">
            <button
              type="button"
              aria-label="Scroll left"
              onClick={() => scrollBy(-1)}
              className="hidden md:flex absolute left-1 top-[38%] z-20 h-12 w-10 -translate-y-1/2 items-center justify-center rounded-lg bg-black/80 text-white opacity-0 ring-1 ring-white/15 transition hover:bg-black group-hover/row:opacity-100"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>

            <div
              ref={scrollerRef}
              className="no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto scroll-smooth px-4 sm:px-6 lg:px-10 pb-2 snap-x snap-mandatory"
            >
              {items.map((item) => (
                <MediaCard
                  key={item.id}
                  item={item}
                  servers={servers}
                  variant="carousel"
                  isInMyList={myListSet.has(item.id)}
                  isWatched={Boolean(watchedMap[item.id])}
                  showWatchedBadge={showWatchedBadge}
                  historyEntry={historyByItem.get(item.id)}
                  categoryLabel={categoryLabels[item.c]}
                  onOpenDetail={onOpenDetail}
                  onQuickPlay={onQuickPlay}
                  onToggleMyList={onToggleMyList}
                  onRemoveHistory={onRemoveHistory}
                />
              ))}
            </div>

            <button
              type="button"
              aria-label="Scroll right"
              onClick={() => scrollBy(1)}
              className="hidden md:flex absolute right-1 top-[38%] z-20 h-12 w-10 -translate-y-1/2 items-center justify-center rounded-lg bg-black/80 text-white opacity-0 ring-1 ring-white/15 transition hover:bg-black group-hover/row:opacity-100"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </div>
        )}
      </section>
    );
  }
);
