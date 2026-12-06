import { getSettings } from './storage';
import type { CatalogData, CatalogItem, HomeCatalogData, SeasonGroup } from '../types';

export const GITHUB_REPO_URL = 'https://github.com/Masrur-Siam/DhakaFlix';
export const GITHUB_PAGES_URL = 'https://masrur-siam.github.io/DhakaFlix/';
export const DEFAULT_ENV_PROXY_URL = (import.meta.env.VITE_DEFAULT_PROXY_URL || '').trim().replace(/\/$/, '');

export const DEFAULT_SERVERS: Record<string, string> = {
  '7': 'http://172.16.50.7',
  '10': 'http://172.16.50.10',
  '12': 'http://172.16.50.12',
  '14': 'http://172.16.50.14',
};

let homeCache: HomeCatalogData | null = null;
let catalogCache: CatalogData | null = null;
let catalogPromise: Promise<CatalogData> | null = null;
const categoryCache = new Map<string, CatalogItem[]>();
const categoryPromiseCache = new Map<string, Promise<CatalogItem[]>>();
const bucketCache = new Map<number, Record<string, SeasonGroup[]>>();
const bucketPromiseCache = new Map<number, Promise<Record<string, SeasonGroup[]>>>();

export interface ProbeAudioTrack {
  audioIndex: number;
  streamIndex: number;
  language: string;
  label: string;
  codec: string;
  channels: number;
  isDefault: boolean;
}

export interface ProbeSubTrack {
  subIndex: number;
  streamIndex: number;
  language: string;
  label: string;
  codec: string;
  frames?: number;
  isForced?: boolean;
}

export interface ProbeResult {
  ok: boolean;
  duration?: number;
  videoCodec?: string;
  videoProfile?: string;
  videoPixFmt?: string;
  audioTracks?: ProbeAudioTrack[];
  subtitleTracks?: ProbeSubTrack[];
}

const probePromiseCache = new Map<string, Promise<ProbeResult | null>>();

export function prefetchProbeMedia(apiBase: string, serverKey: string, relPath: string): Promise<ProbeResult | null> {
  const key = `${apiBase}|${serverKey}|${relPath}`;
  const existing = probePromiseCache.get(key);
  if (existing) return existing;

  const p = fetch(
    `${apiBase}/api/probe?server=${encodeURIComponent(serverKey)}&path=${encodeURIComponent(relPath)}`
  )
    .then((r) => (r.ok ? (r.json() as Promise<ProbeResult>) : null))
    .catch(() => null);

  probePromiseCache.set(key, p);
  p.then((res) => {
    if (!res?.ok) probePromiseCache.delete(key);
  });
  return p;
}

const dataAssetUrl = (file: string): string => {
  const base = import.meta.env.BASE_URL || './';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  return `${cleanBase}data/${file}`;
};

export async function loadHomeCatalog(): Promise<HomeCatalogData> {
  if (homeCache) return homeCache;
  const res = await fetch(dataAssetUrl('home.json'));
  if (!res.ok) {
    throw new Error(`Failed to load home catalog (${res.status})`);
  }
  const data = (await res.json()) as HomeCatalogData;
  homeCache = data;
  return data;
}

export async function loadCategoryItems(categoryId: string): Promise<CatalogItem[]> {
  const cached = categoryCache.get(categoryId);
  if (cached) return cached;
  if (catalogCache) {
    const filtered = catalogCache.items.filter((i) => i.c === categoryId);
    categoryCache.set(categoryId, filtered);
    return filtered;
  }
  let pending = categoryPromiseCache.get(categoryId);
  if (!pending) {
    pending = fetch(dataAssetUrl(`cat-${encodeURIComponent(categoryId)}.json`)).then(async (res) => {
      if (!res.ok) throw new Error(`Failed to load category (${res.status})`);
      const data = (await res.json()) as { id: string; items: CatalogItem[] };
      return data.items;
    });
    categoryPromiseCache.set(categoryId, pending);
  }
  const items = await pending;
  categoryCache.set(categoryId, items);
  return items;
}

export async function loadCatalog(): Promise<CatalogData> {
  if (catalogCache) return catalogCache;
  if (!catalogPromise) {
    catalogPromise = fetch(dataAssetUrl('catalog.json')).then(async (res) => {
      if (!res.ok) {
        throw new Error(`Failed to load catalog (${res.status})`);
      }
      return (await res.json()) as CatalogData;
    });
  }
  catalogCache = await catalogPromise;
  return catalogCache;
}

export function prefetchSeriesEpisodes(item: CatalogItem): void {
  if (item.k !== 'series' || item.bk === undefined) return;
  if (bucketCache.has(item.bk) || bucketPromiseCache.has(item.bk)) return;
  loadSeriesEpisodes(item).catch(() => {});
}

const liveSeriesCache = new Map<string, SeasonGroup[]>();

export async function loadSeriesEpisodes(item: CatalogItem): Promise<SeasonGroup[]> {
  if (item.k !== 'series') return [];
  if (item.bk === undefined) {
    const cached = liveSeriesCache.get(item.id);
    if (cached) return cached;
    const apiBase = getEffectiveApiBase(getSettings().customProxyUrl);
    if (apiBase === null) return [];
    const res = await fetch(
      `${apiBase}/api/live-episodes?server=${encodeURIComponent(item.s)}&dir=${encodeURIComponent(item.d)}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; seasons?: SeasonGroup[] };
    const seasons = data.seasons || [];
    if (seasons.length > 0) liveSeriesCache.set(item.id, seasons);
    return seasons;
  }
  let bucket = bucketCache.get(item.bk);
  if (!bucket) {
    let pending = bucketPromiseCache.get(item.bk);
    if (!pending) {
      pending = fetch(dataAssetUrl(`episodes-${item.bk}.json`)).then(async (res) => {
        if (!res.ok) throw new Error(`Failed to load episode data (${res.status})`);
        return (await res.json()) as Record<string, SeasonGroup[]>;
      });
      bucketPromiseCache.set(item.bk, pending);
    }
    bucket = await pending;
    bucketCache.set(item.bk, bucket);
  }
  return bucket[item.id] ?? [];
}

export function resolveItemPath(itemDir: string, relOrAbs?: string): string {
  if (!relOrAbs) return '';
  if (relOrAbs.startsWith('http://') || relOrAbs.startsWith('https://') || relOrAbs.startsWith('/')) {
    return relOrAbs;
  }
  const cleanDir = itemDir.endsWith('/') ? itemDir : `${itemDir}/`;
  return `${cleanDir}${relOrAbs}`;
}

const LOCAL_BRIDGE_CANDIDATES = [
  'http://127.0.0.1:8787',
  'http://localhost:8787',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
];

let detectedLocalBridge: string | null = null;
let sameOriginProxyActive = false;
let bridgeProbePromise: Promise<string | null> | null = null;
const bridgeListeners = new Set<() => void>();

export function subscribeLocalBridge(cb: () => void): () => void {
  bridgeListeners.add(cb);
  return () => {
    bridgeListeners.delete(cb);
  };
}

export function getDetectedLocalBridge(): string | null {
  return sameOriginProxyActive ? '' : detectedLocalBridge;
}

async function checkHealthEndpoint(url: string, mode: RequestMode): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 900);
  try {
    const res = await fetch(url, { signal: ctrl.signal, mode });
    const ctype = res.headers.get('content-type') || '';
    if (!res.ok || !ctype.includes('application/json')) return false;
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data?.ok);
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function detectLocalProxyBridge(force = false): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (!force && sameOriginProxyActive) return '';
  if (!force && detectedLocalBridge) return detectedLocalBridge;
  if (bridgeProbePromise && !force) return bridgeProbePromise;

  bridgeProbePromise = (async () => {
    // 1. On HTTP origins, check whether same-origin Node/Vite media-proxy is active (vs pure static HTTP server)
    if (!isHttpsOrigin()) {
      const hasSameOrigin = await checkHealthEndpoint('/health', 'same-origin');
      if (hasSameOrigin) {
        const changed = !sameOriginProxyActive;
        sameOriginProxyActive = true;
        if (changed) bridgeListeners.forEach((cb) => cb());
        bridgeProbePromise = null;
        return '';
      }
      sameOriginProxyActive = false;
    }

    // 2. Probe loopback bridge ports (127.0.0.1:8787 / localhost:8787 / 5173)
    const checks = LOCAL_BRIDGE_CANDIDATES.map(async (origin) => {
      const ok = await checkHealthEndpoint(`${origin}/health`, 'cors');
      if (!ok) throw new Error('not available');
      return origin;
    });

    try {
      const winner = await Promise.any(checks);
      if (winner !== detectedLocalBridge) {
        detectedLocalBridge = winner;
        bridgeListeners.forEach((cb) => cb());
      }
      return winner;
    } catch {
      return null;
    } finally {
      bridgeProbePromise = null;
    }
  })();

  return bridgeProbePromise;
}

export function getEffectiveApiBase(customProxyUrl: string): string | null {
  const custom = customProxyUrl.trim().replace(/\/$/, '');
  if (custom) return custom;
  if (DEFAULT_ENV_PROXY_URL) return DEFAULT_ENV_PROXY_URL;
  if (typeof window !== 'undefined' && !isHttpsOrigin() && sameOriginProxyActive) return '';
  return detectedLocalBridge;
}

export function buildRawHttpUrl(
  serverKey: string,
  relOrAbs?: string,
  servers: Record<string, string> = DEFAULT_SERVERS,
  itemDir = ''
): string {
  if (!relOrAbs) return '';
  if (relOrAbs.startsWith('http://') || relOrAbs.startsWith('https://')) return relOrAbs;
  const resolvedPath = itemDir ? resolveItemPath(itemDir, relOrAbs) : relOrAbs;
  const cleanPath = resolvedPath.startsWith('/') ? resolvedPath : `/${resolvedPath}`;
  const base = (servers[serverKey] || DEFAULT_SERVERS[serverKey] || 'http://172.16.50.7').replace(/\/$/, '');
  return `${base}${cleanPath}`;
}

export function buildMediaUrl(
  serverKey: string,
  relOrAbs?: string,
  servers: Record<string, string> = DEFAULT_SERVERS,
  itemDir = ''
): string {
  if (!relOrAbs) return '';
  if (relOrAbs.startsWith('http://') || relOrAbs.startsWith('https://')) return relOrAbs;
  const resolvedPath = itemDir ? resolveItemPath(itemDir, relOrAbs) : relOrAbs;
  const cleanPath = resolvedPath.startsWith('/') ? resolvedPath : `/${resolvedPath}`;

  if (typeof window !== 'undefined') {
    const settings = getSettings();
    const proxyBase = settings.customProxyUrl.trim().replace(/\/$/, '') || DEFAULT_ENV_PROXY_URL;
    if (proxyBase) {
      return `${proxyBase}/proxy/${serverKey}${cleanPath}`;
    }
    if (detectedLocalBridge) {
      return `${detectedLocalBridge}/proxy/${serverKey}${cleanPath}`;
    }
    if (settings.useLocalProxy && sameOriginProxyActive && window.location.protocol === 'http:') {
      return `/proxy/${serverKey}${cleanPath}`;
    }
  }

  const base = (servers[serverKey] || DEFAULT_SERVERS[serverKey] || 'http://172.16.50.7').replace(/\/$/, '');
  return `${base}${cleanPath}`;
}

export function extractAudioHints(rawName: string): string[] {
  const hints: string[] = [];
  const candidates = [
    'Hindi',
    'English',
    'Bengali',
    'Bangla',
    'Tamil',
    'Telugu',
    'Malayalam',
    'Kannada',
    'Korean',
    'Japanese',
    'Dual Audio',
    'Multi Audio',
  ];
  for (const c of candidates) {
    if (new RegExp(`\\b${c}\\b`, 'i').test(rawName)) {
      hints.push(c);
    }
  }
  return hints;
}

export function getRawFolderName(item: CatalogItem): string {
  try {
    const segs = item.d.split('/').filter(Boolean);
    return decodeURIComponent(segs[segs.length - 1] || item.t);
  } catch {
    return item.t;
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(2)} ${units[idx]}`;
}

export function formatDuration(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function cleanEpisodeName(filename: string): string {
  return filename
    .replace(/\.(mkv|mp4|avi|m4v|webm|mov|ts|flv|wmv|mpg|mpeg)$/i, '')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isHttpsOrigin(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'https:';
}
