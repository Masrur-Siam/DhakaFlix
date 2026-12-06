import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Filter, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { CatalogItem, CategoryInfo, WatchHistoryEntry } from '../types';
import { MediaCard } from './MediaCard';

export type SortMode = 'recent' | 'famous' | 'year' | 'title';

interface BrowseGridProps {
  title: string;
  items: CatalogItem[];
  categories: CategoryInfo[];
  servers: Record<string, string>;
  selectedCategory: string;
  selectedQuality: string;
  selectedYear: string;
  sortMode: SortMode;
  myListSet: Set<string>;
  watchedMap: Record<string, number>;
  historyByItem: Map<string, WatchHistoryEntry>;
  showWatchedBadge: boolean;
  isHistoryView?: boolean;
  loadingGrid?: boolean;
  onCategoryChange: (cat: string) => void;
  onQualityChange: (q: string) => void;
  onYearChange: (y: string) => void;
  onSortChange: (s: SortMode) => void;
  onOpenDetail: (item: CatalogItem) => void;
  onQuickPlay: (item: CatalogItem) => void;
  onToggleMyList: (itemId: string, item?: CatalogItem) => void;
  onRemoveHistory?: (itemId: string) => void;
  onResetFilters?: () => void;
}

const PAGE_SIZE = 36;

export const BrowseGrid: React.FC<BrowseGridProps> = ({
  title,
  items,
  categories,
  servers,
  selectedCategory,
  selectedQuality,
  selectedYear,
  sortMode,
  myListSet,
  watchedMap,
  historyByItem,
  showWatchedBadge,
  isHistoryView,
  loadingGrid = false,
  onCategoryChange,
  onQualityChange,
  onYearChange,
  onSortChange,
  onOpenDetail,
  onQuickPlay,
  onToggleMyList,
  onRemoveHistory,
  onResetFilters,
}) => {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const categoryLabels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) map[c.id] = c.label;
    return map;
  }, [categories]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [items, selectedCategory, selectedQuality, selectedYear, sortMode]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= items.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(items.length, prev + PAGE_SIZE));
        }
      },
      { rootMargin: '400px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, items.length]);

  const years = useMemo(() => {
    const currentYear = new Date().getFullYear() + 1;
    const list: number[] = [];
    for (let y = currentYear; y >= 1980; y--) list.push(y);
    return list;
  }, []);

  const visibleItems = items.slice(0, visibleCount);
  const hasActiveFilter = selectedCategory !== 'all' || selectedQuality !== 'all' || selectedYear !== 'all';

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-20 pb-24 sm:px-6 lg:px-10 sm:pt-24">
      {/* Header & Filter Bar */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white">{title}</h1>
          <p className="mt-0.5 text-xs sm:text-sm text-zinc-400">
            {items.length.toLocaleString()} {items.length === 1 ? 'title' : 'titles'} available
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFiltersMobile((v) => !v)}
            className="sm:hidden flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filters</span>
          </button>

          {hasActiveFilter && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="flex items-center gap-1 rounded-lg bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-400 ring-1 ring-red-500/30 hover:bg-red-500/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Controls */}
      <div
        className={`${
          showFiltersMobile ? 'grid' : 'hidden sm:grid'
        } mb-6 grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10`}
      >
        <div className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-zinc-400 mr-1">
          <Filter className="h-3.5 w-3.5" />
          <span>Filter:</span>
        </div>

        <select
          aria-label="Category filter"
          value={selectedCategory}
          onChange={(e) => onCategoryChange(e.target.value)}
          className="rounded-lg bg-zinc-900 px-3 py-2 text-xs sm:text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-[#E50914]"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.label} ({cat.count.toLocaleString()})
            </option>
          ))}
        </select>

        <select
          aria-label="Quality filter"
          value={selectedQuality}
          onChange={(e) => onQualityChange(e.target.value)}
          className="rounded-lg bg-zinc-900 px-3 py-2 text-xs sm:text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-[#E50914]"
        >
          <option value="all">All Qualities</option>
          <option value="4K">4K / UHD</option>
          <option value="1080p">1080p Full HD</option>
          <option value="720p">720p HD</option>
          <option value="3D">3D</option>
          <option value="Dual Audio">Dual / Multi Audio</option>
        </select>

        <select
          aria-label="Year filter"
          value={selectedYear}
          onChange={(e) => onYearChange(e.target.value)}
          className="rounded-lg bg-zinc-900 px-3 py-2 text-xs sm:text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-[#E50914]"
        >
          <option value="all">All Years</option>
          {years.map((yr) => (
            <option key={yr} value={String(yr)}>
              {yr}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort order"
          value={sortMode}
          onChange={(e) => onSortChange(e.target.value as SortMode)}
          className="rounded-lg bg-zinc-900 px-3 py-2 text-xs sm:text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-[#E50914]"
        >
          <option value="recent">Latest FTP Uploads</option>
          <option value="famous">Famous &amp; Popular</option>
          <option value="year">Release Year (Newest)</option>
          <option value="title">Title (A → Z)</option>
        </select>
      </div>

      {/* Empty or Loading State */}
      {loadingGrid && items.length === 0 ? (
        <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3 sm:gap-4">
          {Array.from({ length: 14 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="aspect-[2/3] w-full rounded-lg skeleton-shimmer" />
              <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
              <div className="h-2.5 w-1/2 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.02] py-20 px-4 text-center">
          <p className="text-lg font-bold text-white">No matching titles found</p>
          <p className="mt-1 text-sm text-zinc-400">
            Try adjusting your search query or clearing active filters.
          </p>
          {hasActiveFilter && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 rounded-lg bg-[#E50914] px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3 sm:gap-4">
            {visibleItems.map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                servers={servers}
                variant="grid"
                isInMyList={myListSet.has(item.id)}
                isWatched={Boolean(watchedMap[item.id])}
                showWatchedBadge={showWatchedBadge}
                historyEntry={historyByItem.get(item.id)}
                categoryLabel={categoryLabels[item.c]}
                onOpenDetail={onOpenDetail}
                onQuickPlay={onQuickPlay}
                onToggleMyList={onToggleMyList}
                onRemoveHistory={isHistoryView ? onRemoveHistory : undefined}
              />
            ))}
          </div>

          {visibleCount < items.length && (
            <div ref={sentinelRef} className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => Math.min(items.length, prev + PAGE_SIZE))}
                className="rounded-lg bg-white/10 px-6 py-2.5 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
              >
                Load More ({(items.length - visibleCount).toLocaleString()} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
