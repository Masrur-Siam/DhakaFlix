import { execFile, spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const FTP_SERVERS = {
  '7': 'http://172.16.50.7',
  '10': 'http://172.16.50.10',
  '12': 'http://172.16.50.12',
  '14': 'http://172.16.50.14',
};

const LANG_NAMES = {
  hin: 'Hindi',
  hi: 'Hindi',
  eng: 'English',
  en: 'English',
  ben: 'Bengali',
  bn: 'Bengali',
  tam: 'Tamil',
  ta: 'Tamil',
  tel: 'Telugu',
  te: 'Telugu',
  mal: 'Malayalam',
  ml: 'Malayalam',
  kan: 'Kannada',
  kn: 'Kannada',
  mar: 'Marathi',
  kor: 'Korean',
  ko: 'Korean',
  jpn: 'Japanese',
  ja: 'Japanese',
  spa: 'Spanish',
  es: 'Spanish',
  fre: 'French',
  fra: 'French',
  fr: 'French',
  ger: 'German',
  deu: 'German',
  de: 'German',
  ara: 'Arabic',
  ar: 'Arabic',
  tur: 'Turkish',
  tr: 'Turkish',
  chi: 'Chinese',
  zho: 'Chinese',
  zh: 'Chinese',
  rus: 'Russian',
  ru: 'Russian',
  ind: 'Indonesian',
  id: 'Indonesian',
  tha: 'Thai',
  th: 'Thai',
  vie: 'Vietnamese',
  vi: 'Vietnamese',
  ukr: 'Ukrainian',
  uk: 'Ukrainian',
  por: 'Portuguese',
  pt: 'Portuguese',
  ita: 'Italian',
  it: 'Italian',
  und: 'Unknown',
};

const TEXT_SUB_CODECS = new Set(['subrip', 'srt', 'ass', 'ssa', 'webvtt', 'mov_text', 'text']);
const probeCache = new Map();

function setProbeCache(key, val) {
  if (probeCache.size >= 200) {
    const oldestKey = probeCache.keys().next().value;
    if (oldestKey !== undefined) probeCache.delete(oldestKey);
  }
  probeCache.set(key, val);
}

function formatLang(code) {
  if (!code) return '';
  const lower = String(code).toLowerCase();
  return LANG_NAMES[lower] || code.toUpperCase();
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Accept, Access-Control-Request-Private-Network');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function buildTargetUrl(serverKey, rawPath) {
  const origin = FTP_SERVERS[serverKey];
  if (!origin || !rawPath || !rawPath.startsWith('/')) return null;
  return `${origin}${rawPath}`;
}

export async function handleProxyRequest(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }

  const reqUrl = req.url || '/';

  if (reqUrl === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, servers: Object.keys(FTP_SERVERS) }));
    return true;
  }

  if (reqUrl === '/api/network-info') {
    const ifaces = os.networkInterfaces();
    const lanIps = [];
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family === 'IPv4' && !info.internal) {
          lanIps.push(info.address);
        }
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, lanIps }));
    return true;
  }

  // Live scan of latest FTP upload folders (Movies + Korean/TV/Anime Series)
  if (reqUrl.startsWith('/api/live-latest')) {
    try {
      const parsed = new URL(reqUrl, 'http://localhost');
      const sinceMs = parseInt(parsed.searchParams.get('since') || '0', 10) || 0;
      const yearDir = String(new Date().getFullYear());
      const targets = [
        { s: '14', c: 'english-1080p', k: 'movie', path: `/DHAKA-FLIX-14/English%20Movies%20%281080p%29/%28${yearDir}%29%201080p/` },
        { s: '14', c: 'hindi', k: 'movie', path: `/DHAKA-FLIX-14/Hindi%20Movies/%28${yearDir}%29/` },
        { s: '14', c: 'south-dubbed', k: 'movie', path: `/DHAKA-FLIX-14/SOUTH%20INDIAN%20MOVIES/Hindi%20Dubbed/%28${yearDir}%29/` },
        { s: '14', c: 'south', k: 'movie', path: `/DHAKA-FLIX-14/SOUTH%20INDIAN%20MOVIES/South%20Movies/${yearDir}/` },
        { s: '14', c: 'animation-1080p', k: 'movie', path: `/DHAKA-FLIX-14/Animation%20Movies%20%281080p%29/` },
        { s: '7', c: 'english', k: 'movie', path: `/DHAKA-FLIX-7/English%20Movies/%28${yearDir}%29/` },
        { s: '7', c: 'bangla', k: 'movie', path: `/DHAKA-FLIX-7/Kolkata%20Bangla%20Movies/%28${yearDir}%29/` },
        { s: '14', c: 'korean-series', k: 'series', path: `/DHAKA-FLIX-14/KOREAN%20TV%20%26%20WEB%20Series/` },
        { s: '12', c: 'tv-series', k: 'series', path: `/DHAKA-FLIX-12/TV-WEB-Series/`, bucketed: true },
        { s: '10', c: 'anime', k: 'series', path: `/DHAKA-FLIX-10/Anime%20%26%20Cartoon%20TV%20Series/`, bucketed: true },
      ];

      const fetchH5aiItems = async (origin, href) => {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3800);
        try {
          const r = await fetch(`${origin}${href}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            body: `action=get&items[href]=${encodeURIComponent(href)}&items[what]=1`,
            signal: ctrl.signal,
          });
          if (!r.ok) return [];
          const d = await r.json();
          return Array.isArray(d.items) ? d.items : [];
        } catch {
          return [];
        } finally {
          clearTimeout(t);
        }
      };

      const foldersPerTarget = await Promise.all(
        targets.map(async (tg) => {
          const origin = FTP_SERVERS[tg.s];
          let entries = await fetchH5aiItems(origin, tg.path);
          if (tg.bucketed) {
            const buckets = entries
              .filter((e) => e.href && e.href.startsWith(tg.path) && e.href.endsWith('/') && e.href !== tg.path)
              .sort((a, b) => (b.time || 0) - (a.time || 0))
              .slice(0, 2);
            const nested = await Promise.all(
              buckets.map(async (bk) => {
                const subEntries = await fetchH5aiItems(origin, bk.href);
                return subEntries
                  .filter(
                    (e) =>
                      e.href &&
                      e.href.startsWith(bk.href) &&
                      e.href.endsWith('/') &&
                      e.href !== bk.href &&
                      (e.time || 0) > sinceMs
                  )
                  .sort((a, b) => (b.time || 0) - (a.time || 0))
                  .slice(0, 4);
              })
            );
            entries = nested.flat();
            return entries.map((e) => ({ ...tg, folderHref: e.href, mtime: e.time || 0 }));
          }
          return entries
            .filter(
              (e) =>
                e.href &&
                e.href.startsWith(tg.path) &&
                e.href.endsWith('/') &&
                e.href !== tg.path &&
                (e.time || 0) > sinceMs
            )
            .sort((a, b) => (b.time || 0) - (a.time || 0))
            .slice(0, 6)
            .map((e) => ({ ...tg, folderHref: e.href, mtime: e.time || 0 }));
        })
      );

      const candidateFolders = foldersPerTarget.flat().sort((a, b) => b.mtime - a.mtime).slice(0, 18);
      const liveItems = (
        await Promise.all(
          candidateFolders.map(async (cf) => {
            const files = await fetchH5aiItems(FTP_SERVERS[cf.s], cf.folderHref);
            const vids = files.filter(
              (f) =>
                f.href &&
                f.href.startsWith(cf.folderHref) &&
                /\.(mkv|mp4|avi|m4v|webm)$/i.test(f.href) &&
                !/sample/i.test(f.href)
            );
            const subfolders = files.filter(
              (f) => f.href && f.href.startsWith(cf.folderHref) && f.href.endsWith('/') && f.href !== cf.folderHref
            );
            if (vids.length === 0 && (cf.k !== 'series' || subfolders.length === 0)) return null;
            vids.sort((a, b) => (b.size || 0) - (a.size || 0));
            const poster = files.find(
              (f) =>
                f.href &&
                f.href.startsWith(cf.folderHref) &&
                /\.(jpe?g|png|webp)$/i.test(f.href) &&
                !/back|banner/i.test(f.href)
            );
            const rawFolder = decodeURIComponent(cf.folderHref.split('/').filter(Boolean).pop() || 'Title');
            const yMatch = rawFolder.match(/\b(20\d{2})\b/);
            const cleanTitle =
              rawFolder
                .replace(/\(\s*(?:TV\s*Series|TV\s*Cartoon|19|20)[^)]*\).*/i, '')
                .replace(/\[.*?\]/g, '')
                .trim() || rawFolder;
            const relPoster = poster
              ? poster.href.startsWith(cf.folderHref)
                ? poster.href.slice(cf.folderHref.length)
                : poster.href
              : '';
            if (cf.k === 'series') {
              return {
                id: `live:${cf.s}:${cf.folderHref}`,
                t: cleanTitle,
                y: yMatch ? parseInt(yMatch[1], 10) : Number(yearDir),
                q: /1080p/i.test(rawFolder) ? '1080p' : /720p/i.test(rawFolder) ? '720p' : '',
                a: /dual/i.test(rawFolder) ? 'Dual Audio' : /multi/i.test(rawFolder) ? 'Multi Audio' : '',
                c: cf.c,
                k: 'series',
                s: cf.s,
                d: cf.folderHref,
                p: relPoster,
                sz: 0,
                mt: cf.mtime,
                sc: subfolders.length || 1,
                ec: vids.length || undefined,
              };
            }
            const relVid = vids[0].href.startsWith(cf.folderHref) ? vids[0].href.slice(cf.folderHref.length) : vids[0].href;
            return {
              id: `live:${cf.s}:${cf.folderHref}`,
              t: cleanTitle,
              y: yMatch ? parseInt(yMatch[1], 10) : Number(yearDir),
              q: /1080p/i.test(rawFolder) ? '1080p' : /720p/i.test(rawFolder) ? '720p' : '',
              a: /dual/i.test(rawFolder) ? 'Dual Audio' : /multi/i.test(rawFolder) ? 'Multi Audio' : '',
              c: cf.c,
              k: 'movie',
              s: cf.s,
              d: cf.folderHref,
              p: relPoster,
              v: relVid,
              sz: vids[0].size || 0,
              mt: cf.mtime,
            };
          })
        )
      ).filter(Boolean);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, items: liveItems }));
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, items: [] }));
    }
    return true;
  }

  // On-demand episode discovery for live-detected series folders not yet in static episode buckets
  if (reqUrl.startsWith('/api/live-episodes?')) {
    try {
      const parsed = new URL(reqUrl, 'http://localhost');
      const serverKey = parsed.searchParams.get('server') || '12';
      const dir = parsed.searchParams.get('dir') || '';
      const targetUrl = buildTargetUrl(serverKey, dir);
      if (!targetUrl) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, seasons: [] }));
        return true;
      }
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: `action=get&search[href]=${encodeURIComponent(dir)}&search[pattern]=.&search[ignorecase]=true`,
        signal: ctrl.signal,
      }).finally(() => clearTimeout(t));

      const data = r.ok ? await r.json() : { search: [] };
      const rows = Array.isArray(data.search) ? data.search : [];
      const seasonsMap = new Map();
      for (const f of rows) {
        if (!f.href || !f.href.startsWith(dir) || f.href.endsWith('/')) continue;
        if (!/\.(mkv|mp4|avi|m4v|webm)$/i.test(f.href) || /sample/i.test(f.href)) continue;
        const rel = f.href.slice(dir.length);
        const parts = rel.split('/').filter(Boolean);
        const seasonName = parts.length > 1 ? decodeURIComponent(parts[0]) : 'Main';
        const fileName = decodeURIComponent(parts[parts.length - 1] || rel);
        if (!seasonsMap.has(seasonName)) seasonsMap.set(seasonName, []);
        seasonsMap.get(seasonName).push({
          n: fileName,
          p: rel,
          sz: f.size || 0,
          mt: f.time || 0,
        });
      }
      const seasons = Array.from(seasonsMap.entries())
        .map(([s, eps]) => ({
          s,
          eps: eps.sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true })),
        }))
        .sort((a, b) => a.s.localeCompare(b.s, undefined, { numeric: true }));

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, seasons }));
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, seasons: [] }));
    }
    return true;
  }

  // Probe audio & subtitle streams inside MKV/MP4 via ffprobe
  if (reqUrl.startsWith('/api/probe?')) {
    try {
      const parsed = new URL(reqUrl, 'http://localhost');
      const serverKey = parsed.searchParams.get('server') || '7';
      const relPath = parsed.searchParams.get('path') || '';
      const targetUrl = buildTargetUrl(serverKey, relPath);
      if (!targetUrl) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid server or path' }));
        return true;
      }

      if (probeCache.has(targetUrl)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(probeCache.get(targetUrl));
        return true;
      }

      const { stdout } = await execFileAsync(
        'ffprobe',
        [
          '-v',
          'quiet',
          '-probesize',
          '512K',
          '-analyzeduration',
          '500000',
          '-print_format',
          'json',
          '-show_streams',
          '-show_format',
          targetUrl,
        ],
        { timeout: 15000, maxBuffer: 4 * 1024 * 1024 }
      );
      const data = JSON.parse(stdout || '{}');
      const streams = Array.isArray(data.streams) ? data.streams : [];
      const duration = parseFloat(data.format?.duration || '0') || 0;

      const videoStream = streams.find((s) => s.codec_type === 'video');
      const audioStreams = streams.filter((s) => s.codec_type === 'audio');
      const subStreams = streams.filter((s) => s.codec_type === 'subtitle');

      const audioTracks = audioStreams.map((s, idx) => {
        const lang = formatLang(s.tags?.language);
        const title = s.tags?.title && !/moviesmod|hdhub|mkv/i.test(s.tags.title) ? s.tags.title : '';
        const ch = s.channels ? (s.channels >= 6 ? '5.1' : `${s.channels}ch`) : '';
        const codec = (s.codec_name || '').toUpperCase();
        const labelParts = [lang || `Track ${idx + 1}`, title, [codec, ch].filter(Boolean).join(' ')].filter(Boolean);
        return {
          audioIndex: idx,
          streamIndex: s.index,
          language: s.tags?.language || '',
          label: labelParts.join(' • '),
          codec: s.codec_name || '',
          channels: s.channels || 2,
          isDefault: Boolean(s.disposition?.default),
        };
      });

      const subtitleTracks = subStreams
        .map((s, idx) => {
          const lang = formatLang(s.tags?.language);
          const title = s.tags?.title && !/moviesmod|hdhub|mkv/i.test(s.tags.title) ? s.tags.title : '';
          const codec = s.codec_name || '';
          const supported = TEXT_SUB_CODECS.has(codec.toLowerCase());
          const frames = parseInt(s.tags?.NUMBER_OF_FRAMES || '0', 10) || 0;
          const bytes = parseInt(s.tags?.NUMBER_OF_BYTES || '0', 10) || 0;
          const isForced = Boolean(s.disposition?.forced) || (frames > 0 && frames < 50) || (bytes > 0 && bytes < 2000);
          const kindTag = isForced ? 'Forced' : frames > 0 ? `Full • ${frames} lines` : codec.toUpperCase();
          return {
            subIndex: idx,
            streamIndex: s.index,
            language: s.tags?.language || '',
            label: [lang || `Subtitle ${idx + 1}`, title, kindTag].filter(Boolean).join(' • '),
            codec,
            frames,
            isForced,
            supported,
          };
        })
        .filter((s) => s.supported)
        .sort((a, b) => {
          // Full tracks before Forced tracks; Bengali & English prioritized at top
          if (a.isForced !== b.isForced) return a.isForced ? 1 : -1;
          const rank = (lang) => {
            const l = (lang || '').toLowerCase();
            if (l === 'ben' || l === 'bn') return 0;
            if (l === 'eng' || l === 'en') return 1;
            return 2;
          };
          const ra = rank(a.language);
          const rb = rank(b.language);
          if (ra !== rb) return ra - rb;
          return b.frames - a.frames;
        });

      const payload = JSON.stringify({
        ok: true,
        duration,
        videoCodec: videoStream?.codec_name || '',
        videoProfile: videoStream?.profile || '',
        videoPixFmt: videoStream?.pix_fmt || '',
        audioTracks,
        subtitleTracks,
      });
      setProbeCache(targetUrl, payload);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(payload);
    } catch (err) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : 'Probe failed',
          audioTracks: [],
          subtitleTracks: [],
        })
      );
    }
    return true;
  }

  // Live fMP4 remux for Dual Audio track selection & AC3/EAC3/DTS browser compatibility
  if (reqUrl.startsWith('/api/remux?')) {
    const parsed = new URL(reqUrl, 'http://localhost');
    const serverKey = parsed.searchParams.get('server') || '7';
    const relPath = parsed.searchParams.get('path') || '';
    const audioIdx = Math.max(0, parseInt(parsed.searchParams.get('audio') || '0', 10) || 0);
    const startSec = Math.max(0, parseFloat(parsed.searchParams.get('start') || '0') || 0);
    const vcodec = (parsed.searchParams.get('vcodec') || 'h264').toLowerCase();
    const acodec = (parsed.searchParams.get('acodec') || '').toLowerCase();
    const channels = parseInt(parsed.searchParams.get('channels') || '2', 10) || 2;
    const quality = (parsed.searchParams.get('quality') || 'orig').toLowerCase();
    const forceVideoTranscode = parsed.searchParams.get('vtranscode') === '1';

    const targetUrl = buildTargetUrl(serverKey, relPath);
    if (!targetUrl) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid parameters' }));
      return true;
    }

    const isScaled = quality === '720' || quality === '480' || quality === '360';
    const canCopyVideo =
      !isScaled && !forceVideoTranscode && (vcodec === 'h264' || vcodec === 'hevc' || vcodec === 'vp9');
    const canCopyAudio = !isScaled && acodec === 'aac' && channels <= 2;

    const args = [
      '-v',
      'error',
      '-err_detect',
      'ignore_err',
      '-probesize',
      '2M',
      '-analyzeduration',
      '1500000',
      '-fflags',
      '+genpts+discardcorrupt',
    ];
    if (startSec > 0) {
      args.push('-ss', String(startSec));
    }
    args.push('-i', targetUrl, '-map', '0:V:0', '-map', `0:a:${audioIdx}?`);
    if (canCopyVideo) {
      args.push('-c:v', 'copy');
      if (vcodec === 'hevc') {
        args.push('-tag:v', 'hvc1');
      }
    } else {
      const qualityPreset = {
        '720': { height: 720, crf: '24', maxrate: '1600k', bufsize: '3200k' },
        '480': { height: 480, crf: '26', maxrate: '850k', bufsize: '1700k' },
        '360': { height: 360, crf: '28', maxrate: '450k', bufsize: '900k' },
      }[quality];
      if (qualityPreset) {
        args.push(
          '-vf',
          `scale=-2:${qualityPreset.height}`,
          '-c:v',
          'libx264',
          '-profile:v',
          'main',
          '-level',
          '4.1',
          '-preset',
          'ultrafast',
          '-tune',
          'zerolatency',
          '-crf',
          qualityPreset.crf,
          '-maxrate',
          qualityPreset.maxrate,
          '-bufsize',
          qualityPreset.bufsize,
          '-pix_fmt',
          'yuv420p'
        );
      } else {
        args.push(
          '-c:v',
          'libx264',
          '-profile:v',
          'main',
          '-level',
          '4.1',
          '-preset',
          'ultrafast',
          '-tune',
          'zerolatency',
          '-crf',
          '23',
          '-pix_fmt',
          'yuv420p'
        );
      }
    }
    if (canCopyAudio) {
      args.push('-c:a', 'copy');
    } else {
      const audioBitrate = quality === '360' ? '96k' : '128k';
      args.push('-af', 'aresample=async=1:first_pts=0', '-c:a', 'aac', '-ac', '2', '-b:a', audioBitrate);
    }
    args.push(
      '-frag_duration',
      '1000000',
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      '-f',
      'mp4',
      'pipe:1'
    );

    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Cache-Control': 'no-store',
    });

    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    ff.stdout.pipe(res);

    let errLog = '';
    ff.stderr.on('data', (chunk) => {
      if (errLog.length < 2000) errLog += chunk.toString();
    });

    const cleanup = () => {
      if (!ff.killed) {
        ff.kill('SIGTERM');
      }
    };
    req.on('close', cleanup);
    res.on('close', cleanup);

    ff.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    ff.on('exit', () => {
      if (!res.writableEnded) res.end();
    });
    return true;
  }

  // Stream embedded MKV subtitle track progressively as WebVTT
  if (reqUrl.startsWith('/api/subtitle-stream?')) {
    const parsed = new URL(reqUrl, 'http://localhost');
    const serverKey = parsed.searchParams.get('server') || '7';
    const relPath = parsed.searchParams.get('path') || '';
    const subIdx = Math.max(0, parseInt(parsed.searchParams.get('sub') || '0', 10) || 0);
    const startSec = Math.max(0, parseFloat(parsed.searchParams.get('start') || '0') || 0);

    const targetUrl = buildTargetUrl(serverKey, relPath);
    if (!targetUrl) {
      res.writeHead(400);
      res.end();
      return true;
    }

    const args = ['-v', 'error', '-probesize', '512K', '-analyzeduration', '500000'];
    if (startSec > 0) {
      args.push('-ss', String(startSec));
    }
    args.push('-i', targetUrl, '-map', `0:s:${subIdx}`, '-avioflags', 'direct', '-flush_packets', '1', '-f', 'webvtt', 'pipe:1');

    res.writeHead(200, {
      'Content-Type': 'text/vtt; charset=utf-8',
      'Cache-Control': 'no-store',
    });

    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'ignore'] });
    ff.stdout.pipe(res);

    const cleanup = () => {
      if (!ff.killed) ff.kill('SIGTERM');
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
    ff.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    ff.on('exit', () => {
      if (!res.writableEnded) res.end();
    });
    return true;
  }

  // Discover external .srt / .vtt subtitles inside an FTP directory
  if (reqUrl.startsWith('/api/subtitles?')) {
    try {
      const parsed = new URL(reqUrl, 'http://localhost');
      const serverKey = parsed.searchParams.get('server') || '7';
      const dir = parsed.searchParams.get('dir') || '';
      const targetUrl = buildTargetUrl(serverKey, dir);
      if (!targetUrl) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ subtitles: [] }));
        return true;
      }
      const upstream = await fetch(targetUrl);
      if (!upstream.ok) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ subtitles: [] }));
        return true;
      }
      const html = await upstream.text();
      const subs = [];
      const linkRe = /<a\s+href="([^"]+\.(?:srt|vtt))"[^>]*>([^<]*)<\/a>/gi;
      let m;
      while ((m = linkRe.exec(html)) !== null) {
        subs.push({ href: m[1], name: m[2] || m[1].split('/').pop() });
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ subtitles: subs }));
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ subtitles: [] }));
    }
    return true;
  }

  // Stream /proxy/:serverKey/...
  const match = reqUrl.match(/^\/proxy\/(7|10|12|14)(\/.*)$/);
  if (!match) return false;

  const [, serverKey, restPath] = match;
  const targetUrl = `${FTP_SERVERS[serverKey]}${restPath}`;

  const upstreamHeaders = {};
  if (req.headers.range) upstreamHeaders['Range'] = req.headers.range;
  if (req.headers['if-range']) upstreamHeaders['If-Range'] = req.headers['if-range'];

  try {
    const upstreamReq = http.request(
      targetUrl,
      {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: upstreamHeaders,
      },
      (upstreamRes) => {
        const headers = {};
        const forward = [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
          'etag',
          'last-modified',
          'cache-control',
        ];
        for (const h of forward) {
          if (upstreamRes.headers[h]) headers[h] = upstreamRes.headers[h];
        }
        headers['Access-Control-Allow-Origin'] = '*';
        headers['Access-Control-Expose-Headers'] = 'Content-Length, Content-Range, Accept-Ranges';
        headers['Access-Control-Allow-Private-Network'] = 'true';

        res.writeHead(upstreamRes.statusCode || 200, headers);
        if (req.method === 'HEAD') {
          res.end();
          upstreamRes.resume();
          return;
        }
        upstreamRes.pipe(res);
      }
    );

    upstreamReq.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Upstream FTP error: ${err.message}` }));
      } else {
        res.destroy();
      }
    });

    req.on('close', () => {
      upstreamReq.destroy();
    });

    upstreamReq.end();
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Proxy failure' }));
    }
  }
  return true;
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('media-proxy.mjs');

if (isDirectRun) {
  const PORT = Number(process.env.PORT || 8787);
  const server = http.createServer(async (req, res) => {
    const handled = await handleProxyRequest(req, res);
    if (!handled) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Use /proxy/{7|10|12|14}/... or /health' }));
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`DhakaFlix Media Proxy listening on http://0.0.0.0:${PORT}`);
    console.log(`FFmpeg Dual Audio & Embedded MKV Subtitle Engine enabled.`);
  });
}
