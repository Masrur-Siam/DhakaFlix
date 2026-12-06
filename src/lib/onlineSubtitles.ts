import { parseSubtitles, type SubtitleCue } from './subtitles';

export interface OnlineSubtitleCandidate {
  id: string;
  lang: string;
  label: string;
  url: string;
  cues?: SubtitleCue[];
}

interface CinemetaItem {
  id?: string;
  name?: string;
  releaseInfo?: string;
  year?: number | string;
}

interface OpenSubEntry {
  id?: string;
  url?: string;
  lang?: string;
  subtitleFileName?: string;
  movieReleaseName?: string;
}

const LANG_LABEL: Record<string, string> = {
  ben: 'Bengali',
  bng: 'Bengali',
  bn: 'Bengali',
  eng: 'English',
  en: 'English',
  hin: 'Hindi',
  hi: 'Hindi',
  urd: 'Urdu',
  ur: 'Urdu',
  tam: 'Tamil',
  tel: 'Telugu',
  kor: 'Korean',
  jpn: 'Japanese',
  spa: 'Spanish',
  fre: 'French',
  fra: 'French',
  ara: 'Arabic',
};

const LANG_PRIORITY: Record<string, number> = {
  ben: 0,
  bng: 0,
  bn: 0,
  eng: 1,
  en: 1,
  hin: 2,
  hi: 2,
  urd: 3,
  ur: 3,
};

const searchResultCache = new Map<string, OnlineSubtitleCandidate[]>();
const cueCache = new Map<string, SubtitleCue[]>();

function fetchWithTimeout(url: string, timeoutMs = 5000, signal?: AbortSignal): Promise<Response> {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  return fetch(url, { signal: ctrl.signal }).finally(() => {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  });
}

function cleanSearchTitle(raw: string): string {
  return raw
    .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(?:1080p|720p|480p|2160p|4k|web-dl|webrip|bluray|brrip|hdrip|x264|x265|hevc|dual audio)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractSeasonEpisode(
  seasonName?: string,
  episodeTitle?: string,
  episodeIndex?: number
): { season: number; episode: number } {
  const combined = `${seasonName || ''} ${episodeTitle || ''}`;
  const sxe = combined.match(/S(\d{1,2})\s*E(\d{1,3})/i) || combined.match(/\b(\d{1,2})x(\d{1,3})\b/i);
  if (sxe) {
    return {
      season: Math.max(1, parseInt(sxe[1], 10) || 1),
      episode: Math.max(1, parseInt(sxe[2], 10) || 1),
    };
  }
  const sMatch = (seasonName || '').match(/(\d{1,2})/);
  const eMatch = (episodeTitle || '').match(/(?:E|Ep|Episode)\s*0*(\d{1,3})/i) || (episodeTitle || '').match(/^0*(\d{1,3})\b/);
  return {
    season: sMatch ? Math.max(1, parseInt(sMatch[1], 10) || 1) : 1,
    episode: eMatch ? Math.max(1, parseInt(eMatch[1], 10) || 1) : Math.max(1, (episodeIndex ?? 0) + 1),
  };
}

function scoreTitleMatch(candidate: CinemetaItem, cleanTitle: string, year?: number | null): number {
  const cName = (candidate.name || '').toLowerCase().trim();
  const target = cleanTitle.toLowerCase().trim();
  let score = 0;
  if (cName === target) score += 100;
  else if (cName.startsWith(target) || target.startsWith(cName)) score += 60;
  else if (cName.includes(target)) score += 30;

  if (year) {
    const rel = String(candidate.year || candidate.releaseInfo || '');
    const m = rel.match(/\b(19|20)\d{2}\b/);
    if (m) {
      const cYear = parseInt(m[0], 10);
      if (cYear === year) score += 50;
      else if (Math.abs(cYear - year) <= 1) score += 20;
      else score -= 15;
    }
  }
  return score;
}

export async function searchOnlineSubtitles(params: {
  title: string;
  year?: number | null;
  kind: 'movie' | 'series';
  seasonName?: string;
  episodeTitle?: string;
  episodeIndex?: number;
  signal?: AbortSignal;
}): Promise<OnlineSubtitleCandidate[]> {
  const cleanTitle = cleanSearchTitle(params.title);
  if (!cleanTitle) return [];

  const se =
    params.kind === 'series'
      ? extractSeasonEpisode(params.seasonName, params.episodeTitle, params.episodeIndex)
      : null;

  const cacheKey = `${params.kind}|${cleanTitle.toLowerCase()}|${params.year || ''}|${se ? `${se.season}:${se.episode}` : ''}`;
  const cached = searchResultCache.get(cacheKey);
  if (cached) return cached;

  try {
    const metaType = params.kind === 'series' ? 'series' : 'movie';
    const metaUrl = `https://v3-cinemeta.strem.io/catalog/${metaType}/top/search=${encodeURIComponent(cleanTitle)}.json`;
    const metaRes = await fetchWithTimeout(metaUrl, 4500, params.signal);
    if (!metaRes.ok) return [];
    const metaJson = (await metaRes.json()) as { metas?: CinemetaItem[] };
    const metas = (metaJson.metas || []).filter((m) => m.id && /^tt\d+/.test(m.id));
    if (metas.length === 0) return [];

    metas.sort((a, b) => scoreTitleMatch(b, cleanTitle, params.year) - scoreTitleMatch(a, cleanTitle, params.year));
    const best = metas[0];
    if (!best?.id) return [];

    const subTarget = se ? `${best.id}:${se.season}:${se.episode}` : best.id;
    const subUrl = `https://opensubtitles-v3.strem.io/subtitles/${metaType}/${encodeURIComponent(subTarget)}.json`;
    const subRes = await fetchWithTimeout(subUrl, 5000, params.signal);
    if (!subRes.ok) return [];
    const subJson = (await subRes.json()) as { subtitles?: OpenSubEntry[] };
    const rawSubs = (subJson.subtitles || []).filter((s) => s.url && /^https?:\/\//i.test(s.url));
    if (rawSubs.length === 0) return [];

    const prioritized = [...rawSubs].sort((a, b) => {
      const pa = LANG_PRIORITY[(a.lang || '').toLowerCase()] ?? 99;
      const pb = LANG_PRIORITY[(b.lang || '').toLowerCase()] ?? 99;
      return pa - pb;
    });

    const langCount = new Map<string, number>();
    const results: OnlineSubtitleCandidate[] = [];
    for (const s of prioritized) {
      const code = (s.lang || 'und').toLowerCase();
      const count = langCount.get(code) || 0;
      const limit = code === 'ben' || code === 'bng' || code === 'bn' ? 3 : code === 'eng' || code === 'en' ? 4 : code === 'hin' ? 2 : 1;
      if (count >= limit) continue;
      langCount.set(code, count + 1);

      const langName = LANG_LABEL[code] || code.toUpperCase();
      const sdhHint = s.subtitleFileName && /sdh/i.test(s.subtitleFileName) ? ' (SDH)' : '';
      const numSuffix = count > 0 ? ` #${count + 1}` : '';
      results.push({
        id: `online:${s.id || results.length}`,
        lang: code,
        label: `${langName}${sdhHint}${numSuffix} • Online`,
        url: s.url!,
      });
      if (results.length >= 9) break;
    }

    searchResultCache.set(cacheKey, results);
    return results;
  } catch {
    return [];
  }
}

export async function downloadOnlineSubtitle(url: string, signal?: AbortSignal): Promise<SubtitleCue[]> {
  const cached = cueCache.get(url);
  if (cached) return cached;
  try {
    const res = await fetchWithTimeout(url, 6000, signal);
    if (!res.ok) return [];
    const text = await res.text();
    const cues = parseSubtitles(text);
    if (cues.length > 0) {
      cueCache.set(url, cues);
    }
    return cues;
  } catch {
    return [];
  }
}
