import React, { useEffect, useState } from 'react';
import { Bookmark, Check, Film, Play, Tv, X } from 'lucide-react';
import { buildMediaUrl, getRawFolderName, prefetchSeriesEpisodes } from '../lib/catalog';
import type { CatalogItem, WatchHistoryEntry } from '../types';

interface MediaCardProps {
  item: CatalogItem;
  servers: Record<string, string>;
  isInMyList: boolean;
  isWatched: boolean;
  showWatchedBadge: boolean;
  historyEntry?: WatchHistoryEntry;
  categoryLabel?: string;
  onOpenDetail: (item: CatalogItem) => void;
  onQuickPlay: (item: CatalogItem) => void;
  onToggleMyList: (itemId: string, item?: CatalogItem) => void;
  onRemoveHistory?: (itemId: string) => void;
  variant?: 'carousel' | 'grid';
}

export const MediaCard: React.FC<MediaCardProps> = React.memo(
  ({
    item,
    servers,
    isInMyList,
    isWatched,
    showWatchedBadge,
    historyEntry,
    categoryLabel,
    onOpenDetail,
    onQuickPlay,
    onToggleMyList,
    onRemoveHistory,
    variant = 'grid',
  }) => {
    const [imgError, setImgError] = useState(false);
    const posterUrl = item.p ? buildMediaUrl(item.s, item.p, servers, item.d) : '';
    const hasPoster = Boolean(posterUrl) && !imgError;

    useEffect(() => {
      setImgError(false);
    }, [posterUrl]);

    const progressPct =
      historyEntry && historyEntry.duration > 0
        ? Math.min(100, Math.max(3, Math.round((historyEntry.currentTime / historyEntry.duration) * 100)))
        : 0;

    return (
      <div
        onMouseEnter={() => {
          if (item.k === 'series') prefetchSeriesEpisodes(item);
        }}
        className={`group relative flex flex-col select-none ${
          variant === 'carousel' ? 'w-[142px] sm:w-[175px] md:w-[195px] shrink-0 snap-start' : 'w-full'
        }`}
      >
        {/* Poster Box */}
        <div
          onClick={() => onOpenDetail(item)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenDetail(item);
            }
          }}
          className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-zinc-900 ring-1 ring-white/10 transition-colors duration-200 cursor-pointer group-hover:ring-white/35"
        >
          {hasPoster ? (
            <img
              src={posterUrl}
              alt={item.t}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-zinc-800 via-zinc-900 to-black p-3">
              <div className="flex items-center justify-between text-zinc-500">
                {item.k === 'series' ? <Tv className="h-5 w-5" /> : <Film className="h-5 w-5" />}
                {item.y && <span className="text-[11px] font-semibold text-zinc-400">{item.y}</span>}
              </div>
              <div>
                <p className="line-clamp-3 text-sm font-bold leading-snug text-zinc-100">{item.t}</p>
                {categoryLabel && (
                  <p className="mt-1 truncate text-[10px] uppercase tracking-wider text-zinc-400">
                    {categoryLabel}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Bottom gradient for readability */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 to-transparent" />

          {/* Top-left badges (no backdrop-blur for fast mobile GPU) */}
          <div className="absolute left-2 top-2 flex flex-wrap gap-1">
            {item.q && (
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                  item.q === '4K'
                    ? 'bg-amber-500 text-black'
                    : item.q === '3D'
                      ? 'bg-cyan-500 text-black'
                      : item.q === '1080p'
                        ? 'bg-[#E50914] text-white'
                        : 'bg-black/80 text-zinc-200 ring-1 ring-white/15'
                }`}
              >
                {item.q}
              </span>
            )}
            {item.k === 'series' && item.sc ? (
              <span className="rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200 ring-1 ring-white/15">
                {item.sc}S
              </span>
            ) : null}
          </div>

          {/* Top-right status / quick actions */}
          <div className="absolute right-2 top-2 flex items-center gap-1">
            {showWatchedBadge && isWatched && (
              <span
                title="Watched"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-black shadow"
              >
                <Check className="h-3.5 w-3.5 stroke-[3]" />
              </span>
            )}
            {onRemoveHistory && (
              <button
                type="button"
                title="Remove from Continue Watching"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveHistory(item.id);
                }}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-black/80 text-zinc-300 ring-1 ring-white/20 transition hover:bg-red-600 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Desktop Hover Overlay */}
          <div className="pointer-events-none hidden sm:flex absolute inset-0 items-center justify-center bg-black/45 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                title="Play"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickPlay(item);
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:scale-105 active:scale-95"
              >
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </button>
              <button
                type="button"
                title={isInMyList ? 'Remove from My List' : 'Add to My List'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMyList(item.id, item);
                }}
                className={`flex h-9 w-9 items-center justify-center rounded-full ring-1 transition hover:scale-105 active:scale-95 ${
                  isInMyList
                    ? 'bg-[#E50914] text-white ring-[#E50914]'
                    : 'bg-black/80 text-white ring-white/40 hover:bg-black'
                }`}
              >
                <Bookmark className={`h-4 w-4 ${isInMyList ? 'fill-current' : ''}`} />
              </button>
            </div>
          </div>

          {/* Bottom Watch Progress Bar */}
          {progressPct > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
              <div className="h-full bg-[#E50914]" style={{ width: `${progressPct}%` }} />
            </div>
          )}
        </div>

        {/* Title & Metadata below card */}
        <div className="mt-2 px-0.5">
          <h3
            onClick={() => onOpenDetail(item)}
            className="cursor-pointer truncate text-xs sm:text-sm font-semibold text-zinc-100 transition group-hover:text-white"
            title={getRawFolderName(item)}
          >
            {item.t}
          </h3>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
            {item.y && <span>{item.y}</span>}
            {item.y && (item.a || historyEntry?.episodeName) && <span>•</span>}
            {historyEntry?.episodeName ? (
              <span className="truncate text-zinc-300">{historyEntry.episodeName}</span>
            ) : item.a ? (
              <span className="truncate">{item.a}</span>
            ) : categoryLabel ? (
              <span className="truncate">{categoryLabel}</span>
            ) : null}
          </div>
        </div>
      </div>
    );
  }
);
