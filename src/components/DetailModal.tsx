import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Play,
  Search,
  Tv,
  X,
} from 'lucide-react';
import {
  buildMediaUrl,
  buildRawHttpUrl,
  cleanEpisodeName,
  formatBytes,
  formatDuration,
  getEffectiveApiBase,
  getMxPlayerIntentUrl,
  getRawFolderName,
  getVlcUrl,
  loadSeriesEpisodes,
  prefetchProbeMedia,
  resolveItemPath,
} from '../lib/catalog';
import { getSettings, watchedKey } from '../lib/storage';
import type { ActivePlayback, CatalogItem, SeasonGroup, WatchHistoryEntry } from '../types';

interface DetailModalProps {
  item: CatalogItem | null;
  servers: Record<string, string>;
  categoryLabel: string;
  isInMyList: boolean;
  watchedMap: Record<string, number>;
  historyEntry?: WatchHistoryEntry;
  onClose: () => void;
  onPlay: (playback: ActivePlayback) => void;
  onToggleMyList: (itemId: string, item?: CatalogItem) => void;
  onToggleWatchedKey: (key: string) => void;
  onMarkAllWatched: (keys: string[], watched: boolean) => void;
}

export const DetailModal: React.FC<DetailModalProps> = ({
  item,
  servers,
  categoryLabel,
  isInMyList,
  watchedMap,
  historyEntry,
  onClose,
  onPlay,
  onToggleMyList,
  onToggleWatchedKey,
  onMarkAllWatched,
}) => {
  const [seasons, setSeasons] = useState<SeasonGroup[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [epError, setEpError] = useState('');
  const [activeSeasonIdx, setActiveSeasonIdx] = useState(0);
  const [epSearch, setEpSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setEpSearch('');
    setActiveSeasonIdx(0);
    setSeasons([]);
    setEpError('');

    if (!item) return;

    // Background pre-probe for movies so audio & subtitle tracks appear instantaneously on Play
    if (item.k === 'movie' && item.v) {
      const apiBase = getEffectiveApiBase(getSettings().customProxyUrl);
      if (apiBase !== null) {
        prefetchProbeMedia(apiBase, item.s, resolveItemPath(item.d, item.v));
      }
    }

    if (item.k !== 'series') return;

    let cancelled = false;
    setLoadingEpisodes(true);
    loadSeriesEpisodes(item)
      .then((loaded) => {
        if (cancelled) return;
        setSeasons(loaded);
        if (historyEntry?.seasonName) {
          const idx = loaded.findIndex((s) => s.s === historyEntry.seasonName);
          if (idx >= 0) setActiveSeasonIdx(idx);
        }
      })
      .catch((err) => {
        if (!cancelled) setEpError(err instanceof Error ? err.message : 'Failed to load episodes');
      })
      .finally(() => {
        if (!cancelled) setLoadingEpisodes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  const activeSeason = seasons[activeSeasonIdx];

  const filteredEpisodes = useMemo(() => {
    if (!activeSeason) return [];
    const q = epSearch.trim().toLowerCase();
    if (!q) return activeSeason.eps;
    return activeSeason.eps.filter((ep) => ep.n.toLowerCase().includes(q));
  }, [activeSeason, epSearch]);

  if (!item) return null;

  const posterUrl = buildMediaUrl(item.s, item.p, servers, item.d);
  const backdropUrl = buildMediaUrl(item.s, item.b || item.p, servers, item.d);
  const movieStreamUrl = item.k === 'movie' && item.v ? buildMediaUrl(item.s, item.v, servers, item.d) : '';
  const rawMovieUrl = item.k === 'movie' && item.v ? buildRawHttpUrl(item.s, item.v, servers, item.d) : '';
  const isMovieWatched = Boolean(watchedMap[item.id]);

  const allSeriesEpisodeKeys =
    item.k === 'series'
      ? [
          item.id,
          ...seasons.flatMap((s) => s.eps.map((ep) => watchedKey(item.id, ep.p))),
        ]
      : [item.id];

  const allSeriesWatched =
    item.k === 'series' && seasons.length > 0
      ? seasons.every((s) => s.eps.every((ep) => Boolean(watchedMap[watchedKey(item.id, ep.p)])))
      : isMovieWatched;

  const handleCopy = (url: string, key: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handlePrimaryPlay = () => {
    if (item.k === 'movie' && item.v) {
      onPlay({
        item,
        videoPath: item.v,
        videoTitle: item.t,
      });
      return;
    }

    if (item.k === 'series' && seasons.length > 0) {
      // Resume saved episode if available, otherwise S1E1
      if (historyEntry?.episodePath) {
        for (let sIdx = 0; sIdx < seasons.length; sIdx++) {
          const eIdx = seasons[sIdx].eps.findIndex((e) => e.p === historyEntry.episodePath);
          if (eIdx >= 0) {
            const ep = seasons[sIdx].eps[eIdx];
            onPlay({
              item,
              videoPath: ep.p,
              videoTitle: cleanEpisodeName(ep.n),
              seasonName: seasons[sIdx].s,
              episodeIndex: eIdx,
              seasonEpisodes: seasons[sIdx].eps,
              allSeasons: seasons,
            });
            return;
          }
        }
      }
      const firstSeason = seasons[0];
      const firstEp = firstSeason?.eps[0];
      if (firstEp) {
        onPlay({
          item,
          videoPath: firstEp.p,
          videoTitle: cleanEpisodeName(firstEp.n),
          seasonName: firstSeason.s,
          episodeIndex: 0,
          seasonEpisodes: firstSeason.eps,
          allSeasons: seasons,
        });
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="custom-scroll relative flex max-h-[94vh] sm:max-h-[90vh] w-full max-w-4xl flex-col overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#141419] text-white ring-1 ring-white/15 shadow-2xl"
      >
        {/* Close Button */}
        <button
          type="button"
          aria-label="Close details"
          onClick={onClose}
          className="fixed sm:absolute right-4 top-4 z-30 flex h-9 w-9 items-center justify-center rounded-full bg-black/75 text-white ring-1 ring-white/25 backdrop-blur-md transition hover:bg-white hover:text-black"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Backdrop Header */}
        <div className="relative h-56 sm:h-72 w-full shrink-0 overflow-hidden bg-zinc-900">
          {!imgFailed && backdropUrl ? (
            <img
              src={backdropUrl}
              alt={item.t}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover opacity-55"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#2a0a0e] via-zinc-900 to-black" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#141419] via-[#141419]/50 to-transparent" />

          <div className="absolute inset-x-0 bottom-0 flex items-end gap-4 sm:gap-6 p-4 sm:p-6">
            {posterUrl && !imgFailed ? (
              <img
                src={posterUrl}
                alt={item.t}
                referrerPolicy="no-referrer"
                className="w-24 sm:w-32 shrink-0 rounded-lg aspect-[2/3] object-cover shadow-2xl ring-1 ring-white/25"
              />
            ) : (
              <div className="flex w-24 sm:w-32 shrink-0 aspect-[2/3] items-center justify-center rounded-lg bg-zinc-800 ring-1 ring-white/20">
                {item.k === 'series' ? <Tv className="h-8 w-8 text-zinc-400" /> : <Film className="h-8 w-8 text-zinc-400" />}
              </div>
            )}

            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span className="rounded bg-[#E50914] px-2 py-0.5 text-white uppercase">
                  {item.k === 'series' ? 'Series' : 'Movie'}
                </span>
                {categoryLabel && (
                  <span className="rounded bg-white/10 px-2 py-0.5 text-zinc-200">{categoryLabel}</span>
                )}
                {item.y && <span className="rounded bg-white/10 px-2 py-0.5 text-zinc-200">{item.y}</span>}
                {item.q && <span className="rounded border border-white/25 px-1.5 py-0.5">{item.q}</span>}
                {item.a && <span className="text-emerald-400">{item.a}</span>}
              </div>
              <h2 className="mt-1.5 text-xl sm:text-3xl font-extrabold leading-tight text-white">
                {item.t}
              </h2>
              <p className="mt-1 truncate text-xs text-zinc-400" title={getRawFolderName(item)}>
                {getRawFolderName(item)}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-6">
          {/* Primary Action Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={item.k === 'series' && loadingEpisodes}
              onClick={handlePrimaryPlay}
              className="flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-black shadow transition hover:bg-zinc-200 active:scale-95 disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {historyEntry && historyEntry.currentTime > 15
                  ? `Resume (${formatDuration(historyEntry.currentTime)})`
                  : item.k === 'series'
                    ? 'Play Episode 1'
                    : 'Watch Online'}
              </span>
            </button>

            {movieStreamUrl && (
              <a
                href={movieStreamUrl}
                download
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-lg bg-[#E50914] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 active:scale-95"
              >
                <Download className="h-4 w-4" />
                <span>Download ({formatBytes(item.sz)})</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => onToggleMyList(item.id, item)}
              className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold ring-1 transition active:scale-95 ${
                isInMyList
                  ? 'bg-white/20 text-white ring-white/40'
                  : 'bg-white/5 text-zinc-200 ring-white/15 hover:bg-white/15'
              }`}
            >
              {isInMyList ? <Check className="h-4 w-4 text-emerald-400" /> : <Bookmark className="h-4 w-4" />}
              <span>{isInMyList ? 'Saved in My List' : 'Add to My List'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (item.k === 'series' && seasons.length > 0) {
                  onMarkAllWatched(allSeriesEpisodeKeys, !allSeriesWatched);
                } else {
                  onToggleWatchedKey(item.id);
                }
              }}
              className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold ring-1 transition active:scale-95 ${
                allSeriesWatched
                  ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/40'
                  : 'bg-white/5 text-zinc-200 ring-white/15 hover:bg-white/15'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{allSeriesWatched ? 'Watched' : 'Mark Watched'}</span>
            </button>

            {rawMovieUrl && (
              <>
                <a
                  href={rawMovieUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2.5 text-xs font-semibold text-zinc-100 ring-1 ring-white/15 hover:bg-white/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Direct Tab</span>
                </a>
                <a
                  href={getVlcUrl(rawMovieUrl)}
                  className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-2.5 text-xs font-semibold text-zinc-300 ring-1 ring-white/15 hover:bg-white/15 hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>VLC</span>
                </a>
                <a
                  href={getMxPlayerIntentUrl(rawMovieUrl, item.t)}
                  className="sm:hidden flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-2.5 text-xs font-semibold text-zinc-300 ring-1 ring-white/15 hover:bg-white/15 hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>MX Player</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy(rawMovieUrl, 'movie')}
                  className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-2.5 text-xs font-semibold text-zinc-300 ring-1 ring-white/15 hover:bg-white/15 hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedKey === 'movie' ? 'Copied!' : 'Copy Link'}</span>
                </button>
              </>
            )}
          </div>

          {/* Multi-part Movie Files (if any) */}
          {item.k === 'movie' && item.parts && item.parts.length > 1 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-400">
                Available Video Files ({item.parts.length})
              </h3>
              <div className="space-y-2">
                {item.parts.map((part) => {
                  const url = buildRawHttpUrl(item.s, part.p, servers, item.d);
                  return (
                    <div
                      key={part.p}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{part.n}</p>
                        <p className="text-xs text-zinc-400">{formatBytes(part.sz)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onPlay({
                              item,
                              videoPath: part.p,
                              videoTitle: cleanEpisodeName(part.n),
                            })
                          }
                          className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-200"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>Play</span>
                        </button>
                        <a
                          href={url}
                          download
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Series Seasons & Episodes */}
          {item.k === 'series' && (
            <div className="space-y-4">
              {loadingEpisodes ? (
                <div className="space-y-3 py-2">
                  <div className="flex gap-2">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="h-9 w-28 rounded-lg skeleton-shimmer" />
                    ))}
                  </div>
                  <div className="space-y-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <div
                        key={n}
                        className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/5"
                      >
                        <div className="flex items-center gap-3 flex-1">
                          <div className="h-7 w-7 rounded-md skeleton-shimmer shrink-0" />
                          <div className="space-y-1.5 flex-1 max-w-sm">
                            <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
                            <div className="h-2.5 w-1/3 rounded skeleton-shimmer" />
                          </div>
                        </div>
                        <div className="h-7 w-24 rounded-lg skeleton-shimmer" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : epError ? (
                <div className="rounded-xl bg-red-500/10 p-4 text-sm text-red-300 ring-1 ring-red-500/30">
                  {epError}
                </div>
              ) : (
                <>
                  {/* Season Tabs + Episode Search */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
                      {seasons.map((season, idx) => (
                        <button
                          key={season.s}
                          type="button"
                          onClick={() => setActiveSeasonIdx(idx)}
                          className={`shrink-0 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                            idx === activeSeasonIdx
                              ? 'bg-[#E50914] text-white shadow'
                              : 'bg-white/10 text-zinc-300 hover:bg-white/15 hover:text-white'
                          }`}
                        >
                          {season.s} ({season.eps.length})
                        </button>
                      ))}
                    </div>

                    {activeSeason && activeSeason.eps.length > 8 && (
                      <div className="relative w-full sm:w-56 shrink-0">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="text"
                          value={epSearch}
                          onChange={(e) => setEpSearch(e.target.value)}
                          placeholder="Filter episodes..."
                          className="w-full rounded-lg bg-zinc-900 py-1.5 pl-8 pr-3 text-xs text-white placeholder-zinc-500 ring-1 ring-white/15 focus:outline-none focus:ring-[#E50914]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Episode List */}
                  <div className="space-y-2">
                    {filteredEpisodes.map((ep, idx) => {
                      const epKey = watchedKey(item.id, ep.p);
                      const epWatched = Boolean(watchedMap[epKey]);
                      const epUrl = buildRawHttpUrl(item.s, ep.p, servers, item.d);
                      const isCurrentInHistory = historyEntry?.episodePath === ep.p;
                      const originalIndex = activeSeason ? activeSeason.eps.indexOf(ep) : idx;

                      return (
                        <div
                          key={ep.p}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl p-3 ring-1 transition ${
                            isCurrentInHistory
                              ? 'bg-[#E50914]/10 ring-[#E50914]/40'
                              : 'bg-white/[0.04] ring-white/10 hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/10 text-xs font-bold text-zinc-200">
                              {originalIndex + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white break-words">
                                {cleanEpisodeName(ep.n)}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                                <span>{formatBytes(ep.sz)}</span>
                                {isCurrentInHistory && historyEntry && (
                                  <span className="text-[#E50914] font-semibold">
                                    • Resume at {formatDuration(historyEntry.currentTime)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-10 sm:pl-0">
                            <button
                              type="button"
                              onClick={() =>
                                onPlay({
                                  item,
                                  videoPath: ep.p,
                                  videoTitle: cleanEpisodeName(ep.n),
                                  seasonName: activeSeason?.s,
                                  episodeIndex: originalIndex,
                                  seasonEpisodes: activeSeason?.eps,
                                  allSeasons: seasons,
                                })
                              }
                              className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200 active:scale-95"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" />
                              <span>Play</span>
                            </button>

                            <a
                              href={epUrl}
                              download
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Download</span>
                            </a>

                            <a
                              href={getVlcUrl(epUrl)}
                              className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 ring-1 ring-white/15 hover:bg-white/15 hover:text-white"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>VLC</span>
                            </a>

                            <a
                              href={getMxPlayerIntentUrl(epUrl, cleanEpisodeName(ep.n))}
                              className="sm:hidden flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 ring-1 ring-white/15 hover:bg-white/15 hover:text-white"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>MX</span>
                            </a>

                            <button
                              type="button"
                              title={epWatched ? 'Mark as unwatched' : 'Mark as watched'}
                              onClick={() => onToggleWatchedKey(epKey)}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg ring-1 transition ${
                                epWatched
                                  ? 'bg-emerald-500/20 text-emerald-400 ring-emerald-500/40'
                                  : 'bg-white/5 text-zinc-400 ring-white/15 hover:text-white'
                              }`}
                            >
                              <Check className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              title="Copy stream URL"
                              onClick={() => handleCopy(epUrl, ep.p)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-zinc-400 ring-1 ring-white/15 hover:text-white"
                            >
                              {copiedKey === ep.p ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
