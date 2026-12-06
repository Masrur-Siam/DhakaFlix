export type MediaKind = 'movie' | 'series';

export interface MoviePart {
  n: string;
  p: string;
  sz: number;
}

export interface CatalogItem {
  id: string;
  t: string; // clean title
  y: number | null; // year
  q: string; // quality e.g. 1080p, 720p, 4K, 3D
  a: string; // audio tag e.g. Dual Audio, Multi Audio
  c: string; // category id
  k: MediaKind;
  s: string; // server key ('7', '10', '12', '14')
  d: string; // item directory path on server
  p: string; // poster path (relative to d or absolute)
  b?: string; // optional backdrop path (relative to d or absolute)
  v?: string; // primary video path (relative to d or absolute)
  parts?: MoviePart[]; // additional parts if multi-part movie
  sz: number; // size in bytes
  mt: number; // mtime epoch ms
  sc?: number; // season count (series)
  ec?: number; // episode count (series)
  bk?: number; // episode bucket index 0..15 (series)
}

export interface CategoryInfo {
  id: string;
  label: string;
  kind: MediaKind;
  count: number;
}

export interface CatalogData {
  generatedAt: string;
  servers: Record<string, string>;
  categories: CategoryInfo[];
  totalCount: number;
  items: CatalogItem[];
}

export interface HomeCatalogData {
  generatedAt: string;
  servers: Record<string, string>;
  categories: CategoryInfo[];
  totalCount: number;
  featuredIds: string[];
  latestIds: string[];
  famousIds?: string[];
  rowIds: Record<string, string[]>;
  items: CatalogItem[];
}

export interface EpisodeFile {
  n: string; // filename
  p: string; // path relative to item.d or absolute
  sz: number; // bytes
  mt: number; // mtime
}

export interface SeasonGroup {
  s: string; // season name
  eps: EpisodeFile[];
}

export interface WatchHistoryEntry {
  itemId: string;
  kind: MediaKind;
  title: string;
  poster: string;
  dir: string;
  server: string;
  episodePath?: string;
  episodeName?: string;
  seasonName?: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface UserSettings {
  autoPlayNext: boolean;
  resumePlayback: boolean;
  showWatchedBadge: boolean;
  customProxyUrl: string;
  useLocalProxy: boolean;
  subtitleSize: 'sm' | 'md' | 'lg';
}

export interface StorageStats {
  historyCount: number;
  myListCount: number;
  watchedCount: number;
  totalBytes: number;
}

export interface ActivePlayback {
  item: CatalogItem;
  videoPath: string;
  videoTitle: string;
  seasonName?: string;
  episodeIndex?: number;
  seasonEpisodes?: EpisodeFile[];
  allSeasons?: SeasonGroup[];
}
