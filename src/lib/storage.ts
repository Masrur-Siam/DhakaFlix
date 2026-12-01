import type { CatalogItem, StorageStats, UserSettings, WatchHistoryEntry } from '../types';

const KEYS = {
  HISTORY: 'dhakaflix_history_v1',
  MY_LIST: 'dhakaflix_mylist_v1',
  MY_LIST_ITEMS: 'dhakaflix_mylist_items_v1',
  WATCHED: 'dhakaflix_watched_v1',
  SETTINGS: 'dhakaflix_settings_v1',
} as const;

const DEFAULT_SETTINGS: UserSettings = {
  autoPlayNext: true,
  resumePlayback: true,
  showWatchedBadge: true,
  customProxyUrl: '',
  useLocalProxy: false,
  subtitleSize: 'md',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors cleanly
  }
}

// --- Watch History & Continue Watching ---

export function getHistory(): WatchHistoryEntry[] {
  const list = readJson<WatchHistoryEntry[]>(KEYS.HISTORY, []);
  return Array.isArray(list) ? list.sort((a, b) => b.updatedAt - a.updatedAt) : [];
}

export function getHistoryForItem(itemId: string): WatchHistoryEntry | undefined {
  return getHistory().find((h) => h.itemId === itemId);
}

export function upsertWatchProgress(entry: WatchHistoryEntry): WatchHistoryEntry[] {
  const current = getHistory().filter((h) => h.itemId !== entry.itemId);
  const next = [entry, ...current].slice(0, 200);
  writeJson(KEYS.HISTORY, next);
  return next;
}

export function removeFromHistory(itemId: string): WatchHistoryEntry[] {
  const next = getHistory().filter((h) => h.itemId !== itemId);
  writeJson(KEYS.HISTORY, next);
  return next;
}

// --- My List / Bookmarks ---

export function getMyList(): string[] {
  const list = readJson<string[]>(KEYS.MY_LIST, []);
  return Array.isArray(list) ? list : [];
}

export function getCachedItemSnapshots(): Record<string, CatalogItem> {
  const map = readJson<Record<string, CatalogItem>>(KEYS.MY_LIST_ITEMS, {});
  return map && typeof map === 'object' ? map : {};
}

export function toggleMyList(itemId: string, itemSnapshot?: CatalogItem): string[] {
  const current = getMyList();
  const exists = current.includes(itemId);
  const next = exists ? current.filter((id) => id !== itemId) : [itemId, ...current];
  writeJson(KEYS.MY_LIST, next);

  if (itemSnapshot) {
    const snapshots = { ...getCachedItemSnapshots() };
    if (exists) {
      delete snapshots[itemId];
    } else {
      snapshots[itemId] = itemSnapshot;
    }
    writeJson(KEYS.MY_LIST_ITEMS, snapshots);
  }
  return next;
}

// --- Watched Markers (Movies + Individual Episodes) ---

export function watchedKey(itemId: string, episodePath?: string): string {
  return episodePath ? `${itemId}::${episodePath}` : itemId;
}

export function getWatchedMap(): Record<string, number> {
  const map = readJson<Record<string, number>>(KEYS.WATCHED, {});
  return map && typeof map === 'object' ? map : {};
}

export function setWatched(key: string, watched: boolean): Record<string, number> {
  const map = { ...getWatchedMap() };
  if (watched) {
    map[key] = Date.now();
  } else {
    delete map[key];
  }
  writeJson(KEYS.WATCHED, map);
  return map;
}

export function toggleWatched(key: string): Record<string, number> {
  const map = getWatchedMap();
  return setWatched(key, !map[key]);
}

export function markManyWatched(keys: string[], watched: boolean): Record<string, number> {
  const map = { ...getWatchedMap() };
  const now = Date.now();
  for (const k of keys) {
    if (watched) map[k] = now;
    else delete map[k];
  }
  writeJson(KEYS.WATCHED, map);
  return map;
}

// --- Settings ---

export function getSettings(): UserSettings {
  return { ...DEFAULT_SETTINGS, ...readJson<Partial<UserSettings>>(KEYS.SETTINGS, {}) };
}

export function saveSettings(settings: UserSettings): UserSettings {
  writeJson(KEYS.SETTINGS, settings);
  return settings;
}

// --- Cache Stats & Permanent Browser Wipe ---

export function getStorageStats(): StorageStats {
  const history = getHistory();
  const myList = getMyList();
  const watched = getWatchedMap();

  let totalBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const v = localStorage.getItem(k) || '';
      totalBytes += (k.length + v.length) * 2;
    }
  } catch {
    // ignore
  }

  return {
    historyCount: history.length,
    myListCount: myList.length,
    watchedCount: Object.keys(watched).length,
    totalBytes,
  };
}

export async function clearAllBrowserCache(): Promise<void> {
  // 1. Clear all localStorage & sessionStorage for this origin
  try {
    localStorage.clear();
  } catch {
    for (const k of Object.values(KEYS)) {
      localStorage.removeItem(k);
    }
  }
  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }

  // 2. Clear Cache Storage API entries if present
  try {
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
    }
  } catch {
    // ignore
  }

  // 3. Clear IndexedDB databases if supported
  try {
    if ('indexedDB' in window && typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      await Promise.all(
        dbs
          .filter((db) => db.name)
          .map(
            (db) =>
              new Promise<void>((resolve) => {
                const req = indexedDB.deleteDatabase(db.name!);
                req.onsuccess = () => resolve();
                req.onerror = () => resolve();
                req.onblocked = () => resolve();
              })
          )
      );
    }
  } catch {
    // ignore
  }
}
