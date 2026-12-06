import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Github, BookOpen } from 'lucide-react';
import { BrowseGrid, type SortMode } from './components/BrowseGrid';
import { DetailModal } from './components/DetailModal';
import { HeroBanner } from './components/HeroBanner';
import { IspConnectionBanner } from './components/IspConnectionBanner';
import { MediaRow } from './components/MediaRow';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Navbar, type NavTab } from './components/Navbar';
import { SettingsModal } from './components/SettingsModal';
import { SetupGuideModal } from './components/SetupGuideModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import {
  cleanEpisodeName,
  detectLocalProxyBridge,
  getEffectiveApiBase,
  GITHUB_REPO_URL,
  loadCatalog,
  loadCategoryItems,
  loadHomeCatalog,
  loadSeriesEpisodes,
  subscribeLocalBridge,
} from './lib/catalog';
import {
  clearAllBrowserCache,
  getCachedItemSnapshots,
  getHistory,
  getMyList,
  getSettings,
  getWatchedMap,
  markManyWatched,
  removeFromHistory,
  saveSettings,
  setWatched,
  toggleMyList,
  toggleWatched,
  upsertWatchProgress,
  watchedKey,
} from './lib/storage';
import type {
  ActivePlayback,
  CatalogData,
  CatalogItem,
  HomeCatalogData,
  UserSettings,
  WatchHistoryEntry,
} from './types';

const HOME_CATEGORY_PRIORITY = [
  'english-1080p',
  'hindi',
  'tv-series',
  'english',
  'south-dubbed',
  'korean-series',
  'anime',
  'imdb-250',
  'animation-1080p',
  'south',
  'bangla',
  'animation',
  'foreign',
  'documentary',
  '3d',
  'awards-shows',
  'wrestling',
];

const FAMOUS_TITLE_RE =
  /\b(avengers|spider-?man|batman|dark knight|inception|interstellar|godfather|shawshank|oppenheimer|dune|john wick|stranger things|breaking bad|game of thrones|house of the dragon|squid game|wednesday|money heist|solo leveling|attack on titan|jujutsu kaisen|one piece|demon slayer|naruto|deadpool|wolverine|avatar|titanic|joker|gladiator|jurassic|mission impossible|harry potter|lord of the rings|matrix|terminator|rrr|jawan|pathaan|pushpa|kgf|dangal|3 idiots|bahubali|kalki|animal|stree|mirzapur|panchayat|the boys|last of us|fallout|arcane|peaky blinders|vikings|sherlock|dexter|prison break|chernobyl|severance|parasite)\b/i;

function scoreFamousItem(it: CatalogItem): number {
  let score = 0;
  if (it.c === 'imdb-250') score += 500;
  if (FAMOUS_TITLE_RE.test(it.t)) score += 340;
  if (it.q === '4K') score += 85;
  else if (it.q === '1080p') score += 65;
  if (it.a && /dual|multi/i.test(it.a)) score += 45;
  if (it.k === 'series') {
    if ((it.sc || 0) >= 3) score += 90;
    else if ((it.ec || 0) >= 10) score += 55;
  }
  if ((it.y || 0) >= 2025) score += 95;
  else if ((it.y || 0) >= 2022) score += 55;
  else if ((it.y || 0) >= 2015) score += 25;
  if (it.c === 'wrestling' || it.c === 'awards-shows') score -= 400;
  score += (it.mt || 0) / 1e12;
  return score;
}

function historyToFallbackItem(h: WatchHistoryEntry): CatalogItem {
  return {
    id: h.itemId,
    t: h.title,
    y: null,
    q: '',
    a: '',
    c: 'english',
    k: h.kind,
    s: h.server,
    d: h.dir,
    p: h.poster,
    v: h.kind === 'movie' ? h.episodePath : undefined,
    sz: 0,
    mt: h.updatedAt,
  };
}

export const App: React.FC = () => {
  const [homeCatalog, setHomeCatalog] = useState<HomeCatalogData | null>(null);
  const [fullCatalog, setFullCatalog] = useState<CatalogData | null>(null);
  const [categoryShards, setCategoryShards] = useState<Record<string, CatalogItem[]>>({});
  const [loadingGrid, setLoadingGrid] = useState(false);

  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedQuality, setSelectedQuality] = useState('all');
  const [selectedYear, setSelectedYear] = useState('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');

  const [detailItem, setDetailItem] = useState<CatalogItem | null>(null);
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [bridgeTick, setBridgeTick] = useState(0);
  const [liveNewItems, setLiveNewItems] = useState<CatalogItem[]>([]);

  useEffect(() => {
    detectLocalProxyBridge();
    return subscribeLocalBridge(() => setBridgeTick((n) => n + 1));
  }, []);

  // Local Browser Cache States (Zero Database)
  const [history, setHistory] = useState<WatchHistoryEntry[]>(() => getHistory());
  const [myList, setMyList] = useState<string[]>(() => getMyList());
  const [myListSnapshots, setMyListSnapshots] = useState<Record<string, CatalogItem>>(() =>
    getCachedItemSnapshots()
  );
  const [watchedMap, setWatchedMap] = useState<Record<string, number>>(() => getWatchedMap());
  const [settings, setSettings] = useState<UserSettings>(() => {
    const current = getSettings();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const proxyParam = params.get('proxy')?.trim();
      if (proxyParam && /^https?:\/\//i.test(proxyParam)) {
        const cleanProxy = proxyParam.replace(/\/$/, '');
        const next = { ...current, customProxyUrl: cleanProxy };
        saveSettings(next);
        params.delete('proxy');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        return next;
      }
    }
    return current;
  });

  const fetchBoot = useCallback(() => {
    setLoading(true);
    setLoadError('');
    loadHomeCatalog()
      .then((data) => setHomeCatalog(data))
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Failed to load catalog'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchBoot();
  }, [fetchBoot]);

  // Live background check for newly uploaded FTP movies/series (runs on open + every 3 mins when visible)
  useEffect(() => {
    if (!homeCatalog) return;
    void bridgeTick;
    const apiBase = getEffectiveApiBase(settings.customProxyUrl);
    if (apiBase === null) return;
    const latestMt = homeCatalog.items.reduce((mx, it) => Math.max(mx, it.mt || 0), 0);
    const sinceMs = latestMt || Date.parse(homeCatalog.generatedAt) || 0;
    let cancelled = false;

    const pullLiveLatest = () => {
      fetch(`${apiBase}/api/live-latest?since=${sinceMs}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { ok?: boolean; items?: CatalogItem[] } | null) => {
          if (!cancelled && d?.ok && Array.isArray(d.items) && d.items.length > 0) {
            setLiveNewItems(d.items);
          }
        })
        .catch(() => {});
    };

    pullLiveLatest();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        pullLiveLatest();
      }
    }, 180000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [homeCatalog, settings.customProxyUrl, bridgeTick]);

  // Lazy-load only the specific category shard or full catalog when browsing/searching
  useEffect(() => {
    if (!homeCatalog) return;
    const trimmedSearch = searchQuery.trim();
    const needsFull =
      Boolean(trimmedSearch) ||
      activeTab === 'movies' ||
      activeTab === 'series' ||
      (activeTab === 'browse' && selectedCategory === 'all');

    if (needsFull && !fullCatalog) {
      let cancelled = false;
      setLoadingGrid(true);
      loadCatalog()
        .then((cat) => {
          if (!cancelled) setFullCatalog(cat);
        })
        .finally(() => {
          if (!cancelled) setLoadingGrid(false);
        });
      return () => {
        cancelled = true;
      };
    }

    if (
      !trimmedSearch &&
      selectedCategory !== 'all' &&
      !fullCatalog &&
      !categoryShards[selectedCategory]
    ) {
      let cancelled = false;
      setLoadingGrid(true);
      loadCategoryItems(selectedCategory)
        .then((items) => {
          if (!cancelled) {
            setCategoryShards((prev) => ({ ...prev, [selectedCategory]: items }));
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingGrid(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [homeCatalog, fullCatalog, categoryShards, activeTab, selectedCategory, searchQuery]);

  const myListSet = useMemo(() => new Set(myList), [myList]);

  const historyByItem = useMemo(() => {
    const map = new Map<string, WatchHistoryEntry>();
    for (const h of history) {
      if (!map.has(h.itemId)) map.set(h.itemId, h);
    }
    return map;
  }, [history]);

  const itemById = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    if (homeCatalog) {
      for (const it of homeCatalog.items) map.set(it.id, it);
    }
    for (const shard of Object.values(categoryShards)) {
      for (const it of shard) map.set(it.id, it);
    }
    if (fullCatalog) {
      for (const it of fullCatalog.items) map.set(it.id, it);
    }
    for (const it of liveNewItems) {
      map.set(it.id, it);
    }
    return map;
  }, [homeCatalog, categoryShards, fullCatalog, liveNewItems]);

  const categoryLabels = useMemo(() => {
    const map: Record<string, string> = {};
    if (homeCatalog) {
      for (const c of homeCatalog.categories) map[c.id] = c.label;
    }
    return map;
  }, [homeCatalog]);

  const handleSearchChange = useCallback((q: string) => {
    setSearchQuery((prev) => {
      if (!prev && q.trim()) {
        setSelectedCategory('all');
      }
      return q;
    });
  }, []);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedQuality('all');
    setSelectedYear('all');
    setSortMode('recent');
    if (tab === 'anime') setSelectedCategory('anime');
    else if (tab === 'korean') setSelectedCategory('korean-series');
    else setSelectedCategory('all');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExploreCategory = (categoryId: string) => {
    setSearchQuery('');
    setSelectedCategory(categoryId);
    setSelectedQuality('all');
    setSelectedYear('all');
    setSortMode('recent');
    setActiveTab('browse');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleMyList = useCallback(
    (itemId: string, item?: CatalogItem) => {
      const snapshot = item || itemById.get(itemId);
      setMyList(toggleMyList(itemId, snapshot));
      setMyListSnapshots(getCachedItemSnapshots());
    },
    [itemById]
  );

  const handleToggleWatchedKey = useCallback((key: string) => {
    setWatchedMap(toggleWatched(key));
  }, []);

  const handleMarkAllWatched = useCallback((keys: string[], watched: boolean) => {
    setWatchedMap(markManyWatched(keys, watched));
  }, []);

  const handleSaveProgress = useCallback((entry: WatchHistoryEntry) => {
    setHistory(upsertWatchProgress(entry));
  }, []);

  const handleRemoveHistory = useCallback((itemId: string) => {
    setHistory(removeFromHistory(itemId));
  }, []);

  const handleAutoMarkWatched = useCallback((itemId: string, episodePath?: string) => {
    const key = watchedKey(itemId, episodePath);
    setWatchedMap(setWatched(key, true));
  }, []);

  const handleUpdateSettings = useCallback((next: UserSettings) => {
    setSettings(saveSettings(next));
  }, []);

  const handleClearAllCache = useCallback(async () => {
    await clearAllBrowserCache();
    setHistory([]);
    setMyList([]);
    setMyListSnapshots({});
    setWatchedMap({});
    setSettings(getSettings());
  }, []);

  const handleQuickPlay = useCallback(
    async (item: CatalogItem) => {
      if (item.k === 'movie' && item.v) {
        setPlayback({
          item,
          videoPath: item.v,
          videoTitle: item.t,
        });
        return;
      }

      if (item.k === 'series') {
        try {
          const seasons = await loadSeriesEpisodes(item);
          if (seasons.length === 0) {
            setDetailItem(item);
            return;
          }
          const hist = historyByItem.get(item.id);
          if (hist?.episodePath) {
            for (const s of seasons) {
              const eIdx = s.eps.findIndex((e) => e.p === hist.episodePath);
              if (eIdx >= 0) {
                const ep = s.eps[eIdx];
                setPlayback({
                  item,
                  videoPath: ep.p,
                  videoTitle: cleanEpisodeName(ep.n),
                  seasonName: s.s,
                  episodeIndex: eIdx,
                  seasonEpisodes: s.eps,
                  allSeasons: seasons,
                });
                return;
              }
            }
          }
          const s0 = seasons[0];
          const ep0 = s0.eps[0];
          if (ep0) {
            setPlayback({
              item,
              videoPath: ep0.p,
              videoTitle: cleanEpisodeName(ep0.n),
              seasonName: s0.s,
              episodeIndex: 0,
              seasonEpisodes: s0.eps,
              allSeasons: seasons,
            });
            return;
          }
        } catch {
          setDetailItem(item);
        }
      }
    },
    [historyByItem]
  );

  // Featured Banner items (from lightweight home.json)
  const featuredItems = useMemo(() => {
    if (!homeCatalog) return [];
    return homeCatalog.featuredIds
      .map((id) => itemById.get(id))
      .filter((x): x is CatalogItem => Boolean(x));
  }, [homeCatalog, itemById]);

  // Home Carousel Rows (from lightweight home.json: Latest FTP Uploads & Famous Hits first)
  const homeRows = useMemo(() => {
    if (!homeCatalog) return [];
    const baseLatest = homeCatalog.latestIds
      .map((id) => itemById.get(id))
      .filter((x): x is CatalogItem => Boolean(x));

    const existingDirs = new Set(baseLatest.map((it) => `${it.s}:${it.d}`));
    const mergedLatest = [
      ...liveNewItems.filter((it) => !existingDirs.has(`${it.s}:${it.d}`)),
      ...baseLatest,
    ];

    const famousHits = (homeCatalog.famousIds || [])
      .map((id) => itemById.get(id))
      .filter((x): x is CatalogItem => Boolean(x));

    const rows: { id: string; title: string; subtitle?: string; items: CatalogItem[]; catId?: string }[] = [
      { id: 'latest-ftp', title: 'Latest FTP Uploads', subtitle: 'Newest releases just added on DhakaFlix', items: mergedLatest },
    ];

    if (famousHits.length > 0) {
      rows.push({
        id: 'famous-hits',
        title: 'Famous & Blockbuster Hits',
        subtitle: 'IMDb Top 250, popular franchises & hit series',
        items: famousHits,
        catId: 'imdb-250',
      });
    }

    const orderedCategories = [...homeCatalog.categories].sort((a, b) => {
      const ia = HOME_CATEGORY_PRIORITY.indexOf(a.id);
      const ib = HOME_CATEGORY_PRIORITY.indexOf(b.id);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });

    for (const cat of orderedCategories) {
      const ids = homeCatalog.rowIds[cat.id] || [];
      const list = ids
        .map((id) => itemById.get(id))
        .filter((x): x is CatalogItem => Boolean(x));
      if (list.length > 0) {
        rows.push({
          id: cat.id,
          title: cat.label,
          subtitle: `${cat.count.toLocaleString()} titles`,
          items: list,
          catId: cat.id,
        });
      }
    }
    return rows;
  }, [homeCatalog, itemById]);

  // Continue Watching & My List (instant from localStorage + home.json without 15MB catalog!)
  const continueWatchingItems = useMemo(() => {
    return history
      .map((h) => itemById.get(h.itemId) || historyToFallbackItem(h))
      .slice(0, 14);
  }, [history, itemById]);

  const myListItems = useMemo(() => {
    return myList
      .map((id) => itemById.get(id) || myListSnapshots[id])
      .filter((x): x is CatalogItem => Boolean(x));
  }, [myList, itemById, myListSnapshots]);

  // Filtered Grid Items (uses category shard or full catalog depending on view)
  const filteredGridItems = useMemo(() => {
    if (!homeCatalog) return [];

    let base: CatalogItem[];
    if (activeTab === 'mylist' && !searchQuery) {
      base = myListItems;
    } else if (activeTab === 'history' && !searchQuery) {
      base = history.map((h) => itemById.get(h.itemId) || historyToFallbackItem(h));
    } else if (!searchQuery.trim() && selectedCategory !== 'all') {
      base = fullCatalog
        ? fullCatalog.items.filter((i) => i.c === selectedCategory)
        : categoryShards[selectedCategory] || [];
    } else if (activeTab === 'movies' && !searchQuery) {
      base = fullCatalog ? fullCatalog.items.filter((i) => i.k === 'movie') : [];
    } else if (activeTab === 'series' && !searchQuery) {
      base = fullCatalog ? fullCatalog.items.filter((i) => i.k === 'series') : [];
    } else {
      base = fullCatalog ? fullCatalog.items : [];
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = base.filter((it) => {
      if (q) {
        const hay = `${it.t} ${it.y || ''} ${it.q} ${it.a} ${it.d}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (selectedCategory !== 'all' && it.c !== selectedCategory) return false;
      if (selectedQuality !== 'all') {
        if (selectedQuality === 'Dual Audio') {
          if (!it.a.toLowerCase().includes('audio')) return false;
        } else if (it.q !== selectedQuality) {
          return false;
        }
      }
      if (selectedYear !== 'all' && String(it.y) !== selectedYear) return false;
      return true;
    });

    if (sortMode === 'title') {
      return [...filtered].sort((a, b) => a.t.localeCompare(b.t));
    }
    if (sortMode === 'famous') {
      return [...filtered].sort((a, b) => scoreFamousItem(b) - scoreFamousItem(a));
    }
    if (sortMode === 'year') {
      return [...filtered].sort((a, b) => (b.y || 0) - (a.y || 0) || (b.mt || 0) - (a.mt || 0));
    }
    if ((activeTab === 'history' || activeTab === 'mylist') && !q && selectedCategory === 'all') {
      return filtered;
    }
    return [...filtered].sort((a, b) => (b.mt || 0) - (a.mt || 0));
  }, [
    homeCatalog,
    fullCatalog,
    categoryShards,
    activeTab,
    searchQuery,
    selectedCategory,
    selectedQuality,
    selectedYear,
    sortMode,
    myListItems,
    history,
    itemById,
  ]);

  const showGridMode = Boolean(searchQuery.trim()) || activeTab !== 'home';

  const gridTitle = useMemo(() => {
    if (searchQuery.trim()) return `Search: "${searchQuery.trim()}"`;
    if (selectedCategory !== 'all' && categoryLabels[selectedCategory]) {
      return categoryLabels[selectedCategory];
    }
    switch (activeTab) {
      case 'movies':
        return 'All Movies';
      case 'series':
        return 'TV & Web Series';
      case 'anime':
        return 'Anime & Cartoon Series';
      case 'korean':
        return 'Korean TV & Web Series';
      case 'mylist':
        return 'My List (Marked & Saved)';
      case 'history':
        return 'Watch History';
      default:
        return 'Browse Catalog';
    }
  }, [searchQuery, selectedCategory, categoryLabels, activeTab]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0b0e] text-white">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:px-10 border-b border-white/5">
          <span className="font-display text-2xl sm:text-3xl tracking-wider text-[#E50914]">
            DHAKAFLIX
          </span>
          <div className="flex items-center gap-3">
            <div className="hidden sm:block h-8 w-52 rounded-full skeleton-shimmer" />
            <div className="h-8 w-8 rounded-full skeleton-shimmer" />
          </div>
        </div>

        <div className="relative h-[430px] sm:h-[520px] bg-gradient-to-b from-zinc-900/70 to-[#0b0b0e] px-4 sm:px-6 lg:px-10 flex items-end pb-12">
          <div className="flex items-end gap-6 w-full max-w-[1440px] mx-auto">
            <div className="hidden sm:block w-44 aspect-[2/3] rounded-xl skeleton-shimmer shrink-0" />
            <div className="space-y-3 flex-1 max-w-xl">
              <div className="flex gap-2">
                <div className="h-5 w-16 rounded skeleton-shimmer" />
                <div className="h-5 w-24 rounded skeleton-shimmer" />
                <div className="h-5 w-14 rounded skeleton-shimmer" />
              </div>
              <div className="h-10 sm:h-12 w-3/4 rounded-lg skeleton-shimmer" />
              <div className="h-4 w-1/2 rounded skeleton-shimmer" />
              <div className="flex gap-3 pt-2">
                <div className="h-11 w-32 rounded-lg skeleton-shimmer" />
                <div className="h-11 w-28 rounded-lg skeleton-shimmer" />
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-7 px-4 sm:px-6 lg:px-10 pb-20 -mt-2">
          {[1, 2].map((row) => (
            <div key={row} className="space-y-3">
              <div className="h-5 w-44 rounded skeleton-shimmer" />
              <div className="flex gap-3 sm:gap-4 overflow-hidden">
                {[1, 2, 3, 4, 5, 6].map((card) => (
                  <div key={card} className="w-[142px] sm:w-[175px] md:w-[195px] shrink-0 space-y-2">
                    <div className="aspect-[2/3] w-full rounded-lg skeleton-shimmer" />
                    <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
                    <div className="h-2.5 w-1/2 rounded skeleton-shimmer" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (loadError || !homeCatalog) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0b0e] p-6 text-center text-white">
        <span className="font-display text-4xl text-[#E50914]">DHAKAFLIX</span>
        <p className="mt-3 text-base font-semibold text-red-400">
          {loadError || 'Unable to load catalog.'}
        </p>
        <p className="mt-1 text-xs text-zinc-400">
          Make sure <code className="text-zinc-200">public/data/home.json</code> is generated via{' '}
          <code className="text-zinc-200">npm run sync</code>.
        </p>
        <button
          type="button"
          onClick={fetchBoot}
          className="mt-4 flex items-center gap-2 rounded-lg bg-[#E50914] px-4 py-2 text-sm font-bold text-white"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0b0e] text-white">
      <Navbar
        activeTab={activeTab}
        searchQuery={searchQuery}
        myListCount={myList.length}
        historyCount={history.length}
        onSelectTab={handleSelectTab}
        onSearchChange={handleSearchChange}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSetup={() => setSetupOpen(true)}
      />

      <IspConnectionBanner
        probeItem={featuredItems[0]}
        servers={homeCatalog.servers}
        customProxyUrl={settings.customProxyUrl}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSetup={() => setSetupOpen(true)}
      />

      {!showGridMode ? (
        <main className="pb-24">
          <HeroBanner
            items={featuredItems}
            servers={homeCatalog.servers}
            myListSet={myListSet}
            categoryLabels={categoryLabels}
            onPlay={handleQuickPlay}
            onOpenDetail={setDetailItem}
            onToggleMyList={handleToggleMyList}
          />

          <div className="-mt-6 relative z-20 space-y-2 sm:space-y-4">
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 sm:px-6 lg:px-10 pb-2">
              {homeCatalog.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleExploreCategory(cat.id)}
                  className="shrink-0 rounded-full bg-white/10 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-zinc-200 ring-1 ring-white/10 transition hover:bg-[#E50914] hover:text-white hover:ring-[#E50914]"
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {continueWatchingItems.length > 0 && (
              <MediaRow
                title="Continue Watching"
                subtitle="Saved locally in your browser"
                items={continueWatchingItems}
                servers={homeCatalog.servers}
                myListSet={myListSet}
                watchedMap={watchedMap}
                historyByItem={historyByItem}
                showWatchedBadge={settings.showWatchedBadge}
                categoryLabels={categoryLabels}
                eager
                onSeeAll={() => handleSelectTab('history')}
                onOpenDetail={setDetailItem}
                onQuickPlay={handleQuickPlay}
                onToggleMyList={handleToggleMyList}
                onRemoveHistory={handleRemoveHistory}
              />
            )}

            {myListItems.length > 0 && (
              <MediaRow
                title="My List"
                subtitle="Marked & bookmarked"
                items={myListItems.slice(0, 14)}
                servers={homeCatalog.servers}
                myListSet={myListSet}
                watchedMap={watchedMap}
                historyByItem={historyByItem}
                showWatchedBadge={settings.showWatchedBadge}
                categoryLabels={categoryLabels}
                eager
                onSeeAll={() => handleSelectTab('mylist')}
                onOpenDetail={setDetailItem}
                onQuickPlay={handleQuickPlay}
                onToggleMyList={handleToggleMyList}
              />
            )}

            {homeRows.map((row, idx) => (
              <MediaRow
                key={row.id}
                title={row.title}
                subtitle={row.subtitle}
                items={row.items}
                servers={homeCatalog.servers}
                myListSet={myListSet}
                watchedMap={watchedMap}
                historyByItem={historyByItem}
                showWatchedBadge={settings.showWatchedBadge}
                categoryLabels={categoryLabels}
                eager={idx < 2}
                onSeeAll={
                  row.catId
                    ? () => handleExploreCategory(row.catId!)
                    : () => {
                        setSelectedYear('2026');
                        setActiveTab('browse');
                      }
                }
                onOpenDetail={setDetailItem}
                onQuickPlay={handleQuickPlay}
                onToggleMyList={handleToggleMyList}
              />
            ))}
          </div>
        </main>
      ) : (
        <BrowseGrid
          title={gridTitle}
          items={filteredGridItems}
          categories={homeCatalog.categories}
          servers={homeCatalog.servers}
          selectedCategory={selectedCategory}
          selectedQuality={selectedQuality}
          selectedYear={selectedYear}
          sortMode={sortMode}
          myListSet={myListSet}
          watchedMap={watchedMap}
          historyByItem={historyByItem}
          showWatchedBadge={settings.showWatchedBadge}
          isHistoryView={activeTab === 'history'}
          loadingGrid={loadingGrid}
          onCategoryChange={setSelectedCategory}
          onQualityChange={setSelectedQuality}
          onYearChange={setSelectedYear}
          onSortChange={setSortMode}
          onOpenDetail={setDetailItem}
          onQuickPlay={handleQuickPlay}
          onToggleMyList={handleToggleMyList}
          onRemoveHistory={handleRemoveHistory}
          onResetFilters={() => {
            setSearchQuery('');
            setSelectedCategory('all');
            setSelectedQuality('all');
            setSelectedYear('all');
            setSortMode('recent');
          }}
        />
      )}

      <MobileBottomNav
        activeTab={activeTab}
        myListCount={myList.length}
        onSelectTab={handleSelectTab}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <DetailModal
        item={detailItem}
        servers={homeCatalog.servers}
        categoryLabel={detailItem ? categoryLabels[detailItem.c] || '' : ''}
        isInMyList={detailItem ? myListSet.has(detailItem.id) : false}
        watchedMap={watchedMap}
        historyEntry={detailItem ? historyByItem.get(detailItem.id) : undefined}
        onClose={() => setDetailItem(null)}
        onPlay={(pb) => setPlayback(pb)}
        onToggleMyList={handleToggleMyList}
        onToggleWatchedKey={handleToggleWatchedKey}
        onMarkAllWatched={handleMarkAllWatched}
      />

      <VideoPlayerModal
        playback={playback}
        servers={homeCatalog.servers}
        settings={settings}
        onClose={() => setPlayback(null)}
        onSwitchPlayback={(next) => setPlayback(next)}
        onSaveProgress={handleSaveProgress}
        onAutoMarkWatched={handleAutoMarkWatched}
        onUpdateSettings={handleUpdateSettings}
        onOpenSetup={() => setSetupOpen(true)}
      />

      <footer className="border-t border-white/10 bg-[#0b0b0e] px-4 py-6 pb-20 md:pb-8 text-xs text-zinc-400">
        <div className="mx-auto flex max-w-[1440px] flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-center sm:text-left">
            <span className="font-semibold text-white">DhakaFlix Stream</span> • {homeCatalog.totalCount.toLocaleString()} indexed titles • Zero-database local storage
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 font-semibold text-zinc-200 hover:bg-white/20 hover:text-white"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Setup Guide (PC / Mobile / Server Off)</span>
            </button>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 font-semibold text-zinc-200 hover:bg-white/20 hover:text-white"
            >
              <Github className="h-3.5 w-3.5" />
              <span>GitHub: Masrur-Siam/DhakaFlix</span>
            </a>
          </div>
        </div>
      </footer>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        catalogGeneratedAt={homeCatalog.generatedAt}
        totalCatalogCount={homeCatalog.totalCount}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onClearAllCache={handleClearAllCache}
      />

      <SetupGuideModal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
      />
    </div>
  );
};

export default App;
