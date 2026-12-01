import React, { useEffect, useState } from 'react';
import { Bookmark, Check, Download, Info, Play, ChevronLeft, ChevronRight } from 'lucide-react';
import { buildMediaUrl, formatBytes, getRawFolderName } from '../lib/catalog';
import type { CatalogItem } from '../types';

interface HeroBannerProps {
  items: CatalogItem[];
  servers: Record<string, string>;
  myListSet: Set<string>;
  categoryLabels: Record<string, string>;
  onPlay: (item: CatalogItem) => void;
  onOpenDetail: (item: CatalogItem) => void;
  onToggleMyList: (itemId: string, item?: CatalogItem) => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  items,
  servers,
  myListSet,
  categoryLabels,
  onPlay,
  onOpenDetail,
  onToggleMyList,
}) => {
  const [index, setIndex] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  const active = items[index] || items[0];
  const backdropUrl = active ? buildMediaUrl(active.s, active.b || active.p, servers, active.d) : '';
  const posterUrl = active ? buildMediaUrl(active.s, active.p, servers, active.d) : '';

  useEffect(() => {
    setImgFailed(false);
  }, [active?.id, backdropUrl]);

  useEffect(() => {
    if (items.length <= 1) return;
    const id = setInterval(() => {
      setIndex((prev) => (prev + 1) % items.length);
    }, 9000);
    return () => clearInterval(id);
  }, [items.length]);

  if (!active) return null;

  const inList = myListSet.has(active.id);
  const downloadUrl = active.k === 'movie' && active.v ? buildMediaUrl(active.s, active.v, servers, active.d) : '';

  return (
    <div className="relative w-full min-h-[430px] sm:min-h-[520px] lg:min-h-[600px] overflow-hidden bg-zinc-950">
      {/* Background visual (no heavy full-screen CSS blur for smooth low-end mobile performance) */}
      {!imgFailed && backdropUrl ? (
        <img
          src={backdropUrl}
          alt={active.t}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center opacity-40 transition-opacity duration-500"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#2a090c] via-zinc-950 to-black" />
      )}

      {/* Cinematic gradients */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#0b0b0e] via-[#0b0b0e]/80 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b0e] via-[#0b0b0e]/30 to-black/50" />

      {/* Content */}
      <div className="relative z-10 mx-auto flex h-full max-w-[1440px] flex-col justify-end px-4 pt-24 pb-10 sm:px-6 lg:px-10 lg:pt-28 lg:pb-14">
        <div className="flex flex-col md:flex-row md:items-end gap-6 lg:gap-10">
          {/* Crisp Poster Preview on Desktop / Tablet */}
          {posterUrl && !imgFailed && (
            <div
              onClick={() => onOpenDetail(active)}
              className="hidden sm:block w-36 md:w-44 lg:w-52 shrink-0 cursor-pointer overflow-hidden rounded-xl shadow-2xl ring-1 ring-white/20 transition hover:scale-[1.02]"
            >
              <img src={posterUrl} alt={active.t} referrerPolicy="no-referrer" className="aspect-[2/3] w-full object-cover" />
            </div>
          )}

          {/* Metadata & CTA */}
          <div className="max-w-2xl">
            <div className="mb-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded bg-[#E50914] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                Featured
              </span>
              {categoryLabels[active.c] && (
                <span className="rounded bg-white/10 px-2 py-0.5 text-zinc-200 backdrop-blur-md">
                  {categoryLabels[active.c]}
                </span>
              )}
              {active.y && <span className="text-zinc-300">{active.y}</span>}
              {active.q && (
                <span className="rounded border border-white/25 px-1.5 py-0.5 text-[11px] text-zinc-200">
                  {active.q}
                </span>
              )}
              {active.a && <span className="text-emerald-400">{active.a}</span>}
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white drop-shadow-lg leading-[1.06]">
              {active.t}
            </h1>

            <p className="mt-2.5 line-clamp-2 text-xs sm:text-sm text-zinc-300/90">
              {getRawFolderName(active)}
              {active.sz > 0 ? ` • ${formatBytes(active.sz)}` : ''}
              {active.k === 'series' && active.sc
                ? ` • ${active.sc} Season${active.sc > 1 ? 's' : ''} (${active.ec} Episodes)`
                : ''}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => onPlay(active)}
                className="flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 sm:px-6 sm:py-3 text-sm sm:text-base font-bold text-black shadow-lg transition hover:bg-zinc-200 active:scale-95"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>{active.k === 'series' ? 'Watch Series' : 'Watch Now'}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenDetail(active)}
                className="flex items-center gap-2 rounded-lg bg-white/15 px-4 py-2.5 sm:px-5 sm:py-3 text-sm sm:text-base font-semibold text-white ring-1 ring-white/20 backdrop-blur-md transition hover:bg-white/25 active:scale-95"
              >
                <Info className="h-5 w-5" />
                <span>More Info</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleMyList(active.id, active)}
                className={`flex items-center gap-2 rounded-lg px-4 py-2.5 sm:py-3 text-sm font-semibold ring-1 backdrop-blur-md transition active:scale-95 ${
                  inList
                    ? 'bg-[#E50914]/90 text-white ring-[#E50914]'
                    : 'bg-black/45 text-white ring-white/25 hover:bg-black/70'
                }`}
              >
                {inList ? <Check className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                <span className="hidden sm:inline">{inList ? 'In My List' : 'My List'}</span>
              </button>

              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 rounded-lg bg-black/45 px-4 py-2.5 sm:py-3 text-sm font-semibold text-zinc-100 ring-1 ring-white/25 backdrop-blur-md transition hover:bg-black/70"
                >
                  <Download className="h-4 w-4" />
                  <span className="hidden sm:inline">Download</span>
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Carousel dots & controls */}
        {items.length > 1 && (
          <div className="mt-6 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {items.map((it, idx) => (
                <button
                  key={it.id}
                  type="button"
                  aria-label={`Show ${it.t}`}
                  onClick={() => setIndex(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === index ? 'w-7 bg-[#E50914]' : 'w-2 bg-white/30 hover:bg-white/60'
                  }`}
                />
              ))}
            </div>
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous featured"
                onClick={() => setIndex((prev) => (prev - 1 + items.length) % items.length)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white ring-1 ring-white/20 hover:bg-black/80"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next featured"
                onClick={() => setIndex((prev) => (prev + 1) % items.length)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white ring-1 ring-white/20 hover:bg-black/80"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
