import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'data');

const SERVERS = {
  '7': 'http://172.16.50.7',
  '10': 'http://172.16.50.10',
  '12': 'http://172.16.50.12',
  '14': 'http://172.16.50.14',
};

const SOURCES = [
  // Movies
  { id: 'english', label: 'English Movies', kind: 'movie', server: '7', base: '/DHAKA-FLIX-7/English%20Movies/' },
  { id: 'english-1080p', label: 'English 1080p', kind: 'movie', server: '14', base: '/DHAKA-FLIX-14/English%20Movies%20%281080p%29/' },
  { id: 'hindi', label: 'Hindi Movies', kind: 'movie', server: '14', base: '/DHAKA-FLIX-14/Hindi%20Movies/' },
  { id: 'south', label: 'South Indian', kind: 'movie', server: '14', base: '/DHAKA-FLIX-14/SOUTH%20INDIAN%20MOVIES/South%20Movies/' },
  { id: 'south-dubbed', label: 'South Hindi Dubbed', kind: 'movie', server: '14', base: '/DHAKA-FLIX-14/SOUTH%20INDIAN%20MOVIES/Hindi%20Dubbed/' },
  { id: 'bangla', label: 'Kolkata Bangla', kind: 'movie', server: '7', base: '/DHAKA-FLIX-7/Kolkata%20Bangla%20Movies/' },
  { id: 'animation', label: 'Animation Movies', kind: 'movie', server: '14', base: '/DHAKA-FLIX-14/Animation%20Movies/' },
  { id: 'animation-1080p', label: 'Animation 1080p', kind: 'movie', server: '14', base: '/DHAKA-FLIX-14/Animation%20Movies%20%281080p%29/' },
  { id: 'foreign', label: 'Foreign Movies', kind: 'movie', server: '7', base: '/DHAKA-FLIX-7/Foreign%20Language%20Movies/' },
  { id: 'imdb-250', label: 'IMDb Top 250', kind: 'movie', server: '14', base: '/DHAKA-FLIX-14/IMDb%20Top-250%20Movies/' },
  { id: '3d', label: '3D Movies', kind: 'movie', server: '7', base: '/DHAKA-FLIX-7/3D%20Movies/' },

  // Series & Shows
  { id: 'tv-series', label: 'TV & Web Series', kind: 'series', server: '12', base: '/DHAKA-FLIX-12/TV-WEB-Series/' },
  { id: 'korean-series', label: 'Korean Series', kind: 'series', server: '14', base: '/DHAKA-FLIX-14/KOREAN%20TV%20%26%20WEB%20Series/' },
  { id: 'anime', label: 'Anime & Cartoons', kind: 'series', server: '10', base: '/DHAKA-FLIX-10/Anime%20%26%20Cartoon%20TV%20Series/' },
  { id: 'documentary', label: 'Documentaries', kind: 'series', server: '10', base: '/DHAKA-FLIX-10/Documentary/' },
  { id: 'awards-shows', label: 'Awards & TV Shows', kind: 'series', server: '10', base: '/DHAKA-FLIX-10/Awards%20%26%20TV%20Shows/' },
  { id: 'wrestling', label: 'WWE & AEW', kind: 'series', server: '10', base: '/DHAKA-FLIX-10/WWE%20%26%20AEW%20Wrestling/' },
];

const VIDEO_EXT_RE = /\.(mkv|mp4|avi|m4v|webm|mov|ts|flv|wmv|mpg|mpeg)$/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;

const EPISODE_CONTAINER_RE = /^(season\s*\d+|s\d{1,2}|series\s*\d+|part\s*\d+|specials?|ova|ona|extras?|bonus|volume\s*\d+|vol\.?\s*\d+|disc\s*\d+|cd\s*\d+|episode\s*\d+)$/i;
const BUCKET_FOLDER_RE = /^(TV Series|Anime-TV Series|KOREAN|Korean|South|Hindi|\(\d{4}(?:-\d{4})?\)\s*(?:&\s*Before)?|\d{4}|#\s*.+|Satyajit Ray Films|.*Filmography.*|.*Collection.*|.*Universe.*)$/i;

function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function makeStableId(sourceId, itemHref) {
  const digest = crypto.createHash('sha1').update(`${sourceId}:${itemHref}`).digest('base64url').slice(0, 10);
  return `${sourceId}:${digest}`;
}

function toRel(itemHref, fullHref) {
  if (!fullHref) return '';
  if (fullHref.startsWith(itemHref)) {
    return fullHref.slice(itemHref.length);
  }
  return fullHref;
}

async function postH5ai(url, bodyObj, timeoutMs = 45000) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(bodyObj)) {
    params.append(k, String(v));
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: params.toString(),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    const text = await res.text();
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHtmlLinks(url, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const links = [];
    const re = /<a\s+href="([^"]+)"[^>]*>([^<]*)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const href = m[1];
      if (!href || href === '..' || href.startsWith('http') || href.startsWith('/_h5ai') || href.startsWith('?')) continue;
      links.push(href);
    }
    return links;
  } finally {
    clearTimeout(timer);
  }
}

async function searchFolder(serverOrigin, folderHref) {
  const url = `${serverOrigin}${folderHref}`;
  const data = await postH5ai(url, {
    action: 'get',
    'search[href]': folderHref,
    'search[pattern]': '.',
    'search[ignorecase]': 'true',
  }, 90000);
  return data.search || [];
}

async function listImmediateFolders(serverOrigin, folderHref) {
  const url = `${serverOrigin}${folderHref}`;
  try {
    const data = await postH5ai(url, {
      action: 'get',
      'items[href]': folderHref,
      'items[what]': '1',
    }, 30000);
    const items = data.items || [];
    return items
      .filter((it) => it.href.startsWith(folderHref) && it.href !== folderHref && it.href.endsWith('/'))
      .map((it) => it.href);
  } catch {
    const links = await fetchHtmlLinks(url);
    return links.filter((h) => h.startsWith(folderHref) && h !== folderHref && h.endsWith('/'));
  }
}

async function crawlSource(source) {
  const origin = SERVERS[source.server];
  console.log(`Crawling [${source.label}] ${origin}${source.base} ...`);
  try {
    const results = await searchFolder(origin, source.base);
    console.log(`  -> got ${results.length} entries via direct search`);
    return results;
  } catch (err) {
    console.log(`  -> direct search failed (${err.message}), splitting by subfolders...`);
    const subfolders = await listImmediateFolders(origin, source.base);
    const all = [];
    for (let i = 0; i < subfolders.length; i += 3) {
      const batch = subfolders.slice(i, i + 3);
      const resBatch = await Promise.all(
        batch.map(async (sub) => {
          try {
            return await searchFolder(origin, sub);
          } catch (e) {
            console.warn(`    ! failed subfolder ${sub}: ${e.message}`);
            return [];
          }
        })
      );
      for (const r of resBatch) all.push(...r);
    }
    console.log(`  -> got ${all.length} entries across ${subfolders.length} subfolders`);
    return all;
  }
}

function parseMeta(rawFolderName, parentSegments) {
  const decoded = safeDecode(rawFolderName).replace(/\/$/, '').trim();
  let year = null;
  const yearMatches = [...decoded.matchAll(/\(?(?:TV\s*(?:Series|Mini\s*Series|Documentary|Cartoon|Special)\s*)?((?:19|20)\d{2})(?:[–\-]\s*(?:(?:19|20)\d{2})?)?\)?/gi)];
  if (yearMatches.length > 0) {
    year = parseInt(yearMatches[0][1], 10);
  } else {
    for (let i = parentSegments.length - 1; i >= 0; i--) {
      const pm = safeDecode(parentSegments[i]).match(/\b((?:19|20)\d{2})\b/);
      if (pm) {
        year = parseInt(pm[1], 10);
        break;
      }
    }
  }

  let quality = '';
  if (/\b2160p\b|\b4K\b|\bUHD\b/i.test(decoded)) quality = '4K';
  else if (/\[3D\]|\b3D\b/i.test(decoded)) quality = '3D';
  else if (/\b1080p\b/i.test(decoded)) quality = '1080p';
  else if (/\b720p\b/i.test(decoded)) quality = '720p';
  else if (/\b576p\b|\b480p\b/i.test(decoded)) quality = 'SD';

  let audio = '';
  if (/\[Dual Audio\]|Dual[\s.]Audio/i.test(decoded)) audio = 'Dual Audio';
  else if (/\[Multi Audio\]|Multi[\s.]Audio/i.test(decoded)) audio = 'Multi Audio';
  else if (/Hindi[\s.]Dubbed/i.test(decoded)) audio = 'Hindi Dubbed';
  else if (/\((Tamil|Telugu|Malayalam|Kannada|Marathi|Bengali|Korean|Japanese|Spanish|French|Chinese|Thai|Turkish)\)/i.test(decoded)) {
    audio = decoded.match(/\((Tamil|Telugu|Malayalam|Kannada|Marathi|Bengali|Korean|Japanese|Spanish|French|Chinese|Thai|Turkish)\)/i)[1];
  }

  let title = decoded
    .replace(/\[(?:Dual|Multi)\s*Audio\]/gi, '')
    .replace(/\[3D\]/gi, '')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\((?:TV\s*(?:Series|Mini\s*Series|Documentary|Cartoon|Special|Movie)\s*)?\d{4}(?:[–\-]\s*(?:\d{4})?)?\s*\)/gi, '')
    .replace(/\((?:Tamil|Telugu|Malayalam|Kannada|Marathi|Bengali|Korean|Japanese|Spanish|French|Chinese|Thai|Turkish|SHORT)\)/gi, '')
    .replace(/\b(?:2160p|1080p|720p|576p|480p|4K|UHD|WEBRip|WEB-DL|WEB|BluRay|BRRip|DVDRip|HDTV|HDTC|HDCAM|DVDScr|PreHDRip|NF|AMZN|DSNP|HMAX|ATVP|iP|iT|HEVC|x264|x265|ESub|MSubs|V2)\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s\-_]+$/g, '')
    .trim();

  if (!title) title = decoded;

  return { title, rawTitle: decoded, year, quality, audio };
}

function pickBestPoster(imageFiles) {
  if (!imageFiles || imageFiles.length === 0) return { poster: '', backdrop: '' };
  const findByName = (patterns) => {
    for (const pat of patterns) {
      const hit = imageFiles.find((f) => pat.test(f.name));
      if (hit) return hit.href;
    }
    return '';
  };
  const poster =
    findByName([/^a_AL_\./i, /^aa_AL_\./i, /^poster\./i, /^folder\./i, /^cover\./i, /^000\./i]) ||
    imageFiles.find((f) => !/^a_VL_\./i.test(f.name) && !/backdrop|fanart/i.test(f.name))?.href ||
    imageFiles[0].href;

  const backdrop = findByName([/^a_VL_\./i, /^backdrop\./i, /^fanart\./i]);
  return { poster, backdrop: backdrop && backdrop !== poster ? backdrop : '' };
}

function buildCatalogForSource(source, entries) {
  const baseSegCount = source.base.split('/').filter(Boolean).length;
  const folderMap = new Map();

  for (const entry of entries) {
    if (!entry.href || !entry.href.startsWith(source.base)) continue;
    if (entry.href.endsWith('/')) continue;

    const lastSlash = entry.href.lastIndexOf('/');
    const parentHref = entry.href.slice(0, lastSlash + 1);
    const filename = safeDecode(entry.href.slice(lastSlash + 1));

    if (!folderMap.has(parentHref)) {
      folderMap.set(parentHref, { videos: [], images: [], mtime: 0 });
    }
    const bucket = folderMap.get(parentHref);
    const time = entry.time || 0;
    if (time > bucket.mtime) bucket.mtime = time;

    if (VIDEO_EXT_RE.test(filename)) {
      if (!/\bsample\b/i.test(filename)) {
        bucket.videos.push({ name: filename, href: entry.href, size: entry.size || 0, time });
      }
    } else if (IMAGE_EXT_RE.test(filename)) {
      bucket.images.push({ name: filename, href: entry.href, size: entry.size || 0 });
    }
  }

  const itemGroups = new Map();

  for (const [parentHref, data] of folderMap.entries()) {
    if (data.videos.length === 0) continue;

    const parts = parentHref.split('/').filter(Boolean);
    const relParts = parts.slice(baseSegCount);
    if (relParts.length === 0) continue;

    let itemFolderParts = parts;
    let seasonName = 'Main';

    const lastDirDecoded = safeDecode(relParts[relParts.length - 1]);
    if (relParts.length >= 2 && EPISODE_CONTAINER_RE.test(lastDirDecoded)) {
      itemFolderParts = parts.slice(0, -1);
      seasonName = lastDirDecoded;
    } else if (relParts.length >= 3 && source.kind === 'series') {
      const secondLast = safeDecode(relParts[relParts.length - 2]);
      if (!BUCKET_FOLDER_RE.test(secondLast)) {
        itemFolderParts = parts.slice(0, -1);
        seasonName = lastDirDecoded;
      }
    }

    const itemHref = '/' + itemFolderParts.join('/') + '/';
    if (!itemGroups.has(itemHref)) {
      itemGroups.set(itemHref, {
        itemHref,
        itemFolderName: itemFolderParts[itemFolderParts.length - 1],
        parentSegments: itemFolderParts.slice(baseSegCount, -1),
        seasons: new Map(),
        images: [],
        mtime: 0,
      });
    }
    const grp = itemGroups.get(itemHref);
    if (data.mtime > grp.mtime) grp.mtime = data.mtime;

    if (!grp.seasons.has(seasonName)) grp.seasons.set(seasonName, []);
    grp.seasons.get(seasonName).push(...data.videos);
    grp.images.push(...data.images);
  }

  for (const [itemHref, grp] of itemGroups.entries()) {
    const rootData = folderMap.get(itemHref);
    if (rootData) {
      grp.images = [...rootData.images, ...grp.images];
      if (rootData.mtime > grp.mtime) grp.mtime = rootData.mtime;
    }
  }

  const items = [];

  for (const [itemHref, grp] of itemGroups.entries()) {
    const meta = parseMeta(grp.itemFolderName, grp.parentSegments);
    const { poster, backdrop } = pickBestPoster(grp.images);

    const seasonEntries = Array.from(grp.seasons.entries())
      .map(([sName, eps]) => ({
        s: sName,
        eps: eps
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
          .map((e) => ({
            n: e.name,
            p: toRel(itemHref, e.href),
            sz: e.size,
            mt: e.time,
          })),
      }))
      .sort((a, b) => a.s.localeCompare(b.s, undefined, { numeric: true, sensitivity: 'base' }));

    const totalEpisodes = seasonEntries.reduce((acc, s) => acc + s.eps.length, 0);
    const totalSize = seasonEntries.reduce((acc, s) => acc + s.eps.reduce((a2, e) => a2 + e.sz, 0), 0);

    const isSeries =
      seasonEntries.length > 1 ||
      (source.kind === 'series' && totalEpisodes > 1) ||
      (source.kind === 'series' && seasonEntries[0]?.s !== 'Main');

    const id = makeStableId(source.id, itemHref);
    const relPoster = toRel(itemHref, poster);
    const relBackdrop = toRel(itemHref, backdrop);

    if (isSeries) {
      items.push({
        item: {
          id,
          t: meta.title,
          y: meta.year,
          q: meta.quality,
          a: meta.audio,
          c: source.id,
          k: 'series',
          s: source.server,
          d: itemHref,
          p: relPoster,
          ...(relBackdrop ? { b: relBackdrop } : {}),
          sz: totalSize,
          mt: grp.mtime,
          sc: seasonEntries.length,
          ec: totalEpisodes,
        },
        seasons: seasonEntries,
      });
    } else {
      const allVids = seasonEntries.flatMap((s) => s.eps);
      allVids.sort((a, b) => b.sz - a.sz);
      const primary = allVids[0];
      items.push({
        item: {
          id,
          t: meta.title,
          y: meta.year,
          q: meta.quality,
          a: meta.audio,
          c: source.id,
          k: 'movie',
          s: source.server,
          d: itemHref,
          p: relPoster,
          ...(relBackdrop ? { b: relBackdrop } : {}),
          v: primary.p,
          ...(allVids.length > 1 ? { parts: allVids.map((x) => ({ n: x.n, p: x.p, sz: x.sz })) } : {}),
          sz: primary.sz,
          mt: grp.mtime,
        },
        seasons: null,
      });
    }
  }

  return items;
}

function hashBucket(str, buckets = 16) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h % buckets;
}

const NON_CORE_CATS = new Set(['wrestling', 'awards-shows']);
const GENERIC_TITLE_RE = /^(ppv|episode|season|part|cd|disc|sample|bonus|extras?)$/i;
const FAMOUS_TITLE_RE =
  /\b(avengers|spider-?man|batman|dark knight|inception|interstellar|godfather|shawshank|oppenheimer|dune|john wick|stranger things|breaking bad|game of thrones|house of the dragon|squid game|wednesday|money heist|solo leveling|attack on titan|jujutsu kaisen|one piece|demon slayer|naruto|deadpool|wolverine|avatar|titanic|joker|gladiator|jurassic|mission impossible|harry potter|lord of the rings|matrix|terminator|rrr|jawan|pathaan|pushpa|kgf|dangal|3 idiots|bahubali|kalki|animal|stree|mirzapur|panchayat|the boys|last of us|fallout|arcane|peaky blinders|vikings|sherlock|dexter|prison break|chernobyl|severance|parasite)\b/i;

function computeFamousScore(it) {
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
  if (NON_CORE_CATS.has(it.c)) score -= 400;
  score += ((it.mt || 0) / 1e12);
  return score;
}

function writeFastShards(catalogPayload) {
  const { generatedAt, servers, categories, totalCount, items } = catalogPayload;

  // 1. Per-category shards (already sorted newest FTP upload mt first)
  const byCat = new Map();
  for (const cat of categories) byCat.set(cat.id, []);
  for (const it of items) {
    if (!byCat.has(it.c)) byCat.set(it.c, []);
    byCat.get(it.c).push(it);
  }
  for (const [catId, list] of byCat.entries()) {
    fs.writeFileSync(path.join(OUT_DIR, `cat-${catId}.json`), JSON.stringify({ id: catId, items: list }));
  }

  // 2. Tiny instant-boot home.json prioritizing Latest FTP Uploads & Famous Hits
  const homeItemMap = new Map();
  const addHomeItem = (it) => {
    if (!homeItemMap.has(it.id)) homeItemMap.set(it.id, it);
  };

  // Latest FTP uploads strictly by mtime descending (excluding generic folders like PPV/wrestling)
  const latestIds = [];
  const seenLatestTitles = new Set();
  for (const it of items) {
    if (!it.p || NON_CORE_CATS.has(it.c) || GENERIC_TITLE_RE.test(it.t)) continue;
    const norm = it.t.toLowerCase();
    if (seenLatestTitles.has(norm)) continue;
    seenLatestTitles.add(norm);
    addHomeItem(it);
    latestIds.push(it.id);
    if (latestIds.length >= 18) break;
  }

  // Famous & Blockbuster hits across IMDb Top 250, popular franchises & multi-season series
  const famousCandidates = items
    .filter((it) => it.p && !NON_CORE_CATS.has(it.c) && !GENERIC_TITLE_RE.test(it.t))
    .map((it) => ({ it, score: computeFamousScore(it) }))
    .sort((a, b) => b.score - a.score);

  const famousIds = [];
  const seenFamousTitles = new Set();
  const catCap = new Map();
  for (const { it } of famousCandidates) {
    const norm = it.t.toLowerCase();
    if (seenFamousTitles.has(norm)) continue;
    const cCount = catCap.get(it.c) || 0;
    if (cCount >= 4) continue;
    catCap.set(it.c, cCount + 1);
    seenFamousTitles.add(norm);
    addHomeItem(it);
    famousIds.push(it.id);
    if (famousIds.length >= 18) break;
  }

  // Hero Banner: blend Top Famous Hits & Top Newest 1080p/Series FTP uploads
  const featuredIds = [];
  const seenFeatTitles = new Set();
  const pickFeatured = (list, targetCount) => {
    let added = 0;
    for (const id of list) {
      if (added >= targetCount) break;
      const it = homeItemMap.get(id);
      if (!it || !it.p) continue;
      if (it.k === 'movie' && it.q && it.q !== '1080p' && it.q !== '4K' && it.c !== 'imdb-250') continue;
      const norm = it.t.toLowerCase();
      if (seenFeatTitles.has(norm)) continue;
      seenFeatTitles.add(norm);
      featuredIds.push(it.id);
      added++;
    }
  };
  // Interleave top famous + top latest
  for (let i = 0; i < 6 && featuredIds.length < 8; i++) {
    if (latestIds[i]) pickFeatured([latestIds[i]], 1);
    if (featuredIds.length < 8 && famousIds[i]) pickFeatured([famousIds[i]], 1);
  }
  if (featuredIds.length < 8) {
    pickFeatured(latestIds, 8 - featuredIds.length);
  }

  const rowIds = {};
  for (const cat of categories) {
    const list = (byCat.get(cat.id) || []).slice(0, 14);
    rowIds[cat.id] = list.map((it) => {
      addHomeItem(it);
      return it.id;
    });
  }

  const homePayload = {
    generatedAt,
    servers,
    categories,
    totalCount,
    featuredIds,
    latestIds,
    famousIds,
    rowIds,
    items: Array.from(homeItemMap.values()),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'home.json'), JSON.stringify(homePayload));
  console.log(`Generated home.json (${homePayload.items.length} items) + ${byCat.size} category shards.`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  if (process.argv.includes('--split-only')) {
    const catalogPath = path.join(OUT_DIR, 'catalog.json');
    const existing = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    writeFastShards(existing);
    return;
  }

  const allItems = [];
  const seenIds = new Set();
  const episodeBuckets = Array.from({ length: 16 }, () => ({}));
  const categoryStats = [];

  for (const source of SOURCES) {
    const entries = await crawlSource(source);
    const built = buildCatalogForSource(source, entries);

    let added = 0;
    for (const { item, seasons } of built) {
      let finalId = item.id;
      let suffix = 1;
      while (seenIds.has(finalId)) {
        finalId = `${item.id}_${suffix++}`;
      }
      seenIds.add(finalId);
      item.id = finalId;

      if (item.k === 'series' && seasons) {
        const bk = hashBucket(item.id, 16);
        item.bk = bk;
        episodeBuckets[bk][item.id] = seasons;
      }
      allItems.push(item);
      added++;
    }

    categoryStats.push({
      id: source.id,
      label: source.label,
      kind: source.kind,
      count: added,
    });
    console.log(`  => Indexed ${added} titles for ${source.label}`);
  }

  allItems.sort((a, b) => (b.mt || 0) - (a.mt || 0));

  const catalogPayload = {
    generatedAt: new Date().toISOString(),
    servers: SERVERS,
    categories: categoryStats,
    totalCount: allItems.length,
    items: allItems,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify(catalogPayload));
  for (let i = 0; i < episodeBuckets.length; i++) {
    fs.writeFileSync(path.join(OUT_DIR, `episodes-${i}.json`), JSON.stringify(episodeBuckets[i]));
  }
  writeFastShards(catalogPayload);

  console.log(`\nDONE! Indexed ${allItems.length} total movies & series across ${SOURCES.length} categories.`);
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
