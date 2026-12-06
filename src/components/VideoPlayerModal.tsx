import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FastForward,
  Gauge,
  Languages,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  MoreVertical,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scaling,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Subtitles,
  Sun,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
  Wrench,
} from 'lucide-react';
import {
  buildMediaUrl,
  buildRawHttpUrl,
  cleanEpisodeName,
  detectLocalProxyBridge,
  extractAudioHints,
  formatDuration,
  getEffectiveApiBase,
  getMxPlayerIntentUrl,
  getRawFolderName,
  getVlcUrl,
  isHttpsOrigin,
  prefetchProbeMedia,
  subscribeLocalBridge,
  type ProbeAudioTrack,
  type ProbeSubTrack,
} from '../lib/catalog';
import { getHistoryForItem } from '../lib/storage';
import {
  downloadOnlineSubtitle,
  searchOnlineSubtitles,
  type OnlineSubtitleCandidate,
} from '../lib/onlineSubtitles';
import { findActiveCue, parseSubtitles, type SubtitleCue } from '../lib/subtitles';
import type { ActivePlayback, UserSettings, WatchHistoryEntry } from '../types';

interface VideoPlayerModalProps {
  playback: ActivePlayback | null;
  servers: Record<string, string>;
  settings: UserSettings;
  onClose: () => void;
  onSwitchPlayback: (next: ActivePlayback) => void;
  onSaveProgress: (entry: WatchHistoryEntry) => void;
  onAutoMarkWatched: (itemId: string, episodePath?: string) => void;
  onUpdateSettings: (next: UserSettings) => void;
  onOpenSetup?: () => void;
}

interface BrowserAudioTrack {
  id: string;
  label: string;
  language: string;
  enabled: boolean;
}

interface LoadedSubTrack {
  id: string;
  label: string;
  cues: SubtitleCue[];
}

type StreamQuality = 'orig' | '720' | '480' | '360';
type FitMode = 'contain' | 'cover' | '16:9' | 'fill';

const FIT_MODE_ORDER: FitMode[] = ['contain', 'cover', '16:9', 'fill'];
const FIT_MODE_LABELS: Record<FitMode, string> = {
  contain: 'Fit',
  cover: 'Fill / Crop',
  '16:9': '16:9',
  fill: 'Stretch',
};

const UNSUPPORTED_BROWSER_AUDIO = new Set(['ac3', 'eac3', 'dts', 'truehd', 'mlp', 'dca']);
const UNSUPPORTED_BROWSER_VIDEO = new Set(['hevc', 'h265', 'av1', 'mpeg4', 'msmpeg4v3', 'wmv3', 'vc1']);

const QUALITY_LABELS: Record<StreamQuality, string> = {
  orig: 'Auto',
  '720': '720p',
  '480': '480p',
  '360': '360p',
};

function mergeCueLists(existing: SubtitleCue[], incoming: SubtitleCue[]): SubtitleCue[] {
  if (existing.length === 0) return incoming;
  if (incoming.length === 0) return existing;
  const map = new Map<number, SubtitleCue>();
  for (const c of existing) map.set(Math.round(c.start * 100), c);
  for (const c of incoming) map.set(Math.round(c.start * 100), c);
  return Array.from(map.values()).sort((a, b) => a.start - b.start);
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  playback,
  servers,
  settings,
  onClose,
  onSwitchPlayback,
  onSaveProgress,
  onAutoMarkWatched,
  onUpdateSettings,
  onOpenSetup,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const markedRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);
  const lockHintTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const seekBadgeTimerRef = useRef<number | null>(null);
  const zoomBadgeTimerRef = useRef<number | null>(null);
  const pinchDistRef = useRef<number | null>(null);
  const subAbortRef = useRef<AbortController | null>(null);
  const embeddedSubCacheRef = useRef<Map<number, SubtitleCue[]>>(new Map());
  const userToggledSubRef = useRef(false);
  const activeSubIdRef = useRef('off');
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' }>({ time: 0, side: 'left' });
  const ignoreNextClickUntilRef = useRef<number>(0);

  const touchStateRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    startVol: number;
    startBright: number;
    mode: 'none' | 'seek' | 'volume' | 'brightness';
    targetTime: number;
  } | null>(null);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [hasFirstFrame, setHasFirstFrame] = useState(false);
  const [slowStall, setSlowStall] = useState(false);
  const [blackVideoWarning, setBlackVideoWarning] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [brightness, setBrightness] = useState(1);
  const [contrast, setContrast] = useState(1);
  const [nightComfort, setNightComfort] = useState(false);
  const [rawCurrentTime, setRawCurrentTime] = useState(0);
  const [rawDuration, setRawDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [videoError, setVideoError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [fitMode, setFitMode] = useState<FitMode>('contain');
  const [zoomBadge, setZoomBadge] = useState<string | null>(null);
  const [hoverSeek, setHoverSeek] = useState<{ pct: number; time: number } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssLandscape, setCssLandscape] = useState(false);

  // Remux, Quality & Probe State
  const [streamMode, setStreamMode] = useState<'direct' | 'remux'>('direct');
  const [streamQuality, setStreamQuality] = useState<StreamQuality>('orig');
  const [streamOffset, setStreamOffset] = useState(0);
  const [remuxNonce, setRemuxNonce] = useState(0);
  const [forceVideoTranscode, setForceVideoTranscode] = useState(false);
  const [selectedAudioIdx, setSelectedAudioIdx] = useState(0);
  const [probing, setProbing] = useState(false);
  const [probedDuration, setProbedDuration] = useState(0);
  const [probedVideoCodec, setProbedVideoCodec] = useState('h264');
  const [probedAudioTracks, setProbedAudioTracks] = useState<ProbeAudioTrack[]>([]);
  const [probedSubTracks, setProbedSubTracks] = useState<ProbeSubTrack[]>([]);
  const [browserAudioTracks, setBrowserAudioTracks] = useState<BrowserAudioTrack[]>([]);

  // Screen Lock
  const [locked, setLocked] = useState(false);
  const [showLockButton, setShowLockButton] = useState(false);

  // Double-tap seek feedback
  const [seekBadge, setSeekBadge] = useState<{ side: 'left' | 'right'; delta: number } | null>(null);

  // Slide gesture live overlay
  const [gestureHud, setGestureHud] = useState<
    | { type: 'seek'; delta: number; target: number }
    | { type: 'volume'; value: number }
    | { type: 'brightness'; value: number }
    | null
  >(null);

  // Menus & Subtitles
  const [activeMenu, setActiveMenu] = useState<'none' | 'audio' | 'subtitles' | 'quality' | 'display' | 'more'>('none');
  const [externalSubTracks, setExternalSubTracks] = useState<LoadedSubTrack[]>([]);
  const [onlineSubs, setOnlineSubs] = useState<OnlineSubtitleCandidate[]>([]);
  const [loadingOnlineSubs, setLoadingOnlineSubs] = useState(false);
  const [embeddedSubCues, setEmbeddedSubCues] = useState<SubtitleCue[]>([]);
  const [activeSubId, setActiveSubId] = useState<string>('off');
  activeSubIdRef.current = activeSubId;
  const [loadingSubStream, setLoadingSubStream] = useState(false);
  const [subOffset, setSubOffset] = useState(0);
  const [posterFailed, setPosterFailed] = useState(false);
  const [bridgeTick, setBridgeTick] = useState(0);
  const [checkingBridge, setCheckingBridge] = useState(false);

  useEffect(() => {
    const unsub = subscribeLocalBridge(() => setBridgeTick((n) => n + 1));
    if (isHttpsOrigin() && !settings.customProxyUrl.trim()) {
      detectLocalProxyBridge();
    }
    return unsub;
  }, [settings.customProxyUrl]);

  const resolvedRelPath = useMemo(() => {
    if (!playback) return '';
    if (playback.videoPath.startsWith('/')) return playback.videoPath;
    const cleanDir = playback.item.d.endsWith('/') ? playback.item.d : `${playback.item.d}/`;
    return `${cleanDir}${playback.videoPath}`;
  }, [playback]);

  const rawHttpUrl = playback
    ? buildRawHttpUrl(playback.item.s, playback.videoPath, servers, playback.item.d)
    : '';

  const directStreamUrl = playback
    ? buildMediaUrl(playback.item.s, playback.videoPath, servers, playback.item.d)
    : '';

  const posterUrl = playback
    ? buildMediaUrl(playback.item.s, playback.item.p, servers, playback.item.d)
    : '';

  const apiBase = useMemo(() => {
    void bridgeTick;
    return getEffectiveApiBase(settings.customProxyUrl);
  }, [settings.customProxyUrl, bridgeTick]);

  const activeVideoSrc = useMemo(() => {
    if (!playback) return '';
    if (streamMode === 'remux' && apiBase !== null) {
      const track = probedAudioTracks[selectedAudioIdx];
      const vTranscode =
        forceVideoTranscode || UNSUPPORTED_BROWSER_VIDEO.has(probedVideoCodec.toLowerCase())
          ? '&vtranscode=1'
          : '';
      return (
        `${apiBase}/api/remux?server=${encodeURIComponent(playback.item.s)}` +
        `&path=${encodeURIComponent(resolvedRelPath)}` +
        `&audio=${selectedAudioIdx}` +
        `&quality=${streamQuality}` +
        `&start=${Math.max(0, Math.floor(streamOffset))}` +
        `&vcodec=${encodeURIComponent(probedVideoCodec || 'h264')}` +
        `&acodec=${encodeURIComponent(track?.codec || '')}` +
        `&channels=${track?.channels || 2}` +
        `${vTranscode}&_r=${remuxNonce}`
      );
    }
    return directStreamUrl;
  }, [
    playback,
    streamMode,
    streamQuality,
    apiBase,
    probedAudioTracks,
    selectedAudioIdx,
    probedVideoCodec,
    resolvedRelPath,
    streamOffset,
    remuxNonce,
    forceVideoTranscode,
    directStreamUrl,
  ]);

  const effectiveCurrentTime = streamMode === 'remux' ? streamOffset + rawCurrentTime : rawCurrentTime;
  const effectiveDuration = probedDuration > 0 ? probedDuration : rawDuration;
  const effectiveBufferedEnd = streamMode === 'remux' ? streamOffset + bufferedEnd : bufferedEnd;

  const audioHints = useMemo(() => {
    if (!playback) return [];
    const fromFolder = extractAudioHints(getRawFolderName(playback.item));
    const fromFile = extractAudioHints(playback.videoTitle);
    return Array.from(new Set([...fromFolder, ...fromFile]));
  }, [playback]);

  const nextEpisodeInfo = useMemo(() => {
    if (
      !playback ||
      playback.episodeIndex === undefined ||
      !playback.seasonEpisodes ||
      !playback.allSeasons
    ) {
      return null;
    }
    const nextIdx = playback.episodeIndex + 1;
    if (nextIdx < playback.seasonEpisodes.length) {
      return {
        seasonName: playback.seasonName || '',
        episodeIndex: nextIdx,
        seasonEpisodes: playback.seasonEpisodes,
        episode: playback.seasonEpisodes[nextIdx],
      };
    }
    const curSeasonIdx = playback.allSeasons.findIndex((s) => s.s === playback.seasonName);
    if (curSeasonIdx >= 0 && curSeasonIdx + 1 < playback.allSeasons.length) {
      const nextSeason = playback.allSeasons[curSeasonIdx + 1];
      if (nextSeason.eps.length > 0) {
        return {
          seasonName: nextSeason.s,
          episodeIndex: 0,
          seasonEpisodes: nextSeason.eps,
          episode: nextSeason.eps[0],
        };
      }
    }
    return null;
  }, [playback]);

  const activeCues = useMemo(() => {
    if (activeSubId === 'off') return [];
    if (activeSubId.startsWith('emb:')) return embeddedSubCues;
    if (activeSubId.startsWith('online:')) return onlineSubs.find((s) => s.id === activeSubId)?.cues || [];
    return externalSubTracks.find((s) => s.id === activeSubId)?.cues || [];
  }, [activeSubId, embeddedSubCues, externalSubTracks, onlineSubs]);

  // Lock background page scrolling while player is open so it truly fills the browser viewport
  useEffect(() => {
    if (!playback) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [playback]);

  // Track Fullscreen status
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const startEmbeddedSubtitleStream = useCallback(
    async (subIndex: number, startSec: number) => {
      if (!playback || apiBase === null) return;
      subAbortRef.current?.abort();
      const ctrl = new AbortController();
      subAbortRef.current = ctrl;

      const existingCached = embeddedSubCacheRef.current.get(subIndex) || [];
      setEmbeddedSubCues(existingCached);
      setLoadingSubStream(true);

      try {
        const startFloor = Math.max(0, Math.floor(startSec));
        const url =
          `${apiBase}/api/subtitle-stream?server=${encodeURIComponent(playback.item.s)}` +
          `&path=${encodeURIComponent(resolvedRelPath)}` +
          `&sub=${subIndex}` +
          `&start=${startFloor}`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok || !res.body) {
          setLoadingSubStream(false);
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        let lastParseLen = 0;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          fullText += decoder.decode(value, { stream: true });
          if (fullText.length - lastParseLen > 60 || fullText.includes('\n\n')) {
            lastParseLen = fullText.length;
            const parsed = parseSubtitles(fullText, startFloor);
            if (parsed.length > 0) {
              const merged = mergeCueLists(embeddedSubCacheRef.current.get(subIndex) || [], parsed);
              embeddedSubCacheRef.current.set(subIndex, merged);
              setEmbeddedSubCues(merged);
              setLoadingSubStream(false);
            }
          }
        }
        fullText += decoder.decode();
        const finalCues = parseSubtitles(fullText, startFloor);
        if (finalCues.length > 0) {
          const merged = mergeCueLists(embeddedSubCacheRef.current.get(subIndex) || [], finalCues);
          embeddedSubCacheRef.current.set(subIndex, merged);
          setEmbeddedSubCues(merged);
        }
      } catch {
        // Aborted or unavailable
      } finally {
        if (!ctrl.signal.aborted) {
          setLoadingSubStream(false);
        }
      }
    },
    [playback, apiBase, resolvedRelPath]
  );

  // Reset per-video state & run cached ffprobe + external subtitle discovery
  useEffect(() => {
    subAbortRef.current?.abort();
    embeddedSubCacheRef.current = new Map();
    userToggledSubRef.current = false;
    markedRef.current = false;
    setVideoError('');
    setSlowStall(false);
    setBlackVideoWarning(false);
    setHasFirstFrame(false);
    setPosterFailed(false);
    setRawCurrentTime(0);
    setRawDuration(0);
    setBufferedEnd(0);
    setPlaying(false);
    setBuffering(true);
    setShowControls(true);
    setActiveMenu('none');
    setStreamMode('direct');
    setStreamQuality('orig');
    setStreamOffset(0);
    setRemuxNonce(0);
    setForceVideoTranscode(false);
    setSelectedAudioIdx(0);
    setProbedDuration(0);
    setProbedVideoCodec('h264');
    setProbedAudioTracks([]);
    setProbedSubTracks([]);
    setBrowserAudioTracks([]);
    setExternalSubTracks([]);
    setOnlineSubs([]);
    setLoadingOnlineSubs(false);
    setEmbeddedSubCues([]);
    setActiveSubId('off');
    setLoadingSubStream(false);
    setSubOffset(0);
    setLocked(false);
    setCssLandscape(false);
    setFitMode('contain');
    setZoomBadge(null);
    setContrast(1);
    setNightComfort(false);

    if (!playback) return;

    let cancelled = false;
    const onlineCtrl = new AbortController();

    // Always search free CORS-friendly online subtitles (works with ZERO server PC on any Wi-Fi!)
    setLoadingOnlineSubs(true);
    searchOnlineSubtitles({
      title: playback.item.t,
      year: playback.item.y,
      kind: playback.item.k,
      seasonName: playback.seasonName,
      episodeTitle: playback.videoTitle,
      episodeIndex: playback.episodeIndex,
      signal: onlineCtrl.signal,
    })
      .then(async (found) => {
        if (cancelled) return;
        setOnlineSubs(found);
        setLoadingOnlineSubs(false);
        if (found.length > 0 && !userToggledSubRef.current && activeSubIdRef.current === 'off') {
          const best =
            found.find((s) => s.lang === 'ben' || s.lang === 'bng' || s.lang === 'bn') ||
            found.find((s) => s.lang === 'eng' || s.lang === 'en') ||
            found[0];
          const cues = await downloadOnlineSubtitle(best.url, onlineCtrl.signal);
          if (!cancelled && cues.length > 0) {
            setOnlineSubs((prev) => prev.map((s) => (s.id === best.id ? { ...s, cues } : s)));
            if (!userToggledSubRef.current && activeSubIdRef.current === 'off') {
              activeSubIdRef.current = best.id;
              setActiveSubId(best.id);
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingOnlineSubs(false);
      });

    if (apiBase === null) {
      return () => {
        cancelled = true;
        onlineCtrl.abort();
      };
    }

    setProbing(true);
    prefetchProbeMedia(apiBase, playback.item.s, resolvedRelPath)
      .then((data) => {
        if (cancelled || !data?.ok) return;
        if (data.duration) setProbedDuration(data.duration);
        if (data.videoCodec) setProbedVideoCodec(data.videoCodec);

        const aTracks: ProbeAudioTrack[] = data.audioTracks || [];
        const sTracks: ProbeSubTrack[] = data.subtitleTracks || [];
        setProbedAudioTracks(aTracks);
        setProbedSubTracks(sTracks);

        const defIdx = aTracks.findIndex((t) => t.isDefault);
        const initialAudioIdx = defIdx >= 0 ? defIdx : 0;
        setSelectedAudioIdx(initialAudioIdx);

        const firstTrack = aTracks[initialAudioIdx];
        const vCodecLower = (data.videoCodec || '').toLowerCase();
        const pixLower = (data.videoPixFmt || '').toLowerCase();
        const profLower = (data.videoProfile || '').toLowerCase();
        const is10Bit = pixLower.includes('10') || profLower.includes('10');

        // Auto-transcode HEVC/H.265/10-bit/legacy codecs to universal 8-bit H.264 (yuv420p) for zero black-screen issues on PC & Mobile
        const needsVideoTranscode =
          UNSUPPORTED_BROWSER_VIDEO.has(vCodecLower) || is10Bit;
        const needsAudioRemux =
          firstTrack && UNSUPPORTED_BROWSER_AUDIO.has(firstTrack.codec.toLowerCase());

        if (needsVideoTranscode || needsAudioRemux) {
          let resumeSec = 0;
          if (settings.resumePlayback) {
            const saved = getHistoryForItem(playback.item.id);
            const matches =
              saved &&
              (playback.item.k === 'movie' || saved.episodePath === playback.videoPath) &&
              saved.currentTime > 10 &&
              saved.currentTime < (data.duration || Infinity) * 0.94;
            if (matches && saved) resumeSec = Math.floor(saved.currentTime);
          }
          if (needsVideoTranscode) setForceVideoTranscode(true);
          setStreamOffset(resumeSec);
          setStreamMode('remux');
          setRemuxNonce((n) => n + 1);
        }

        // Auto-select best Full Bengali/English embedded subtitle
        if (!userToggledSubRef.current && activeSubIdRef.current === 'off' && sTracks.length > 0) {
          const bestSub =
            sTracks.find((t) => !t.isForced && /^(ben|bn|eng|en)$/i.test(t.language)) ||
            sTracks.find((t) => !t.isForced);
          if (bestSub) {
            const id = `emb:${bestSub.subIndex}`;
            activeSubIdRef.current = id;
            setActiveSubId(id);
            const startAt = videoRef.current ? videoRef.current.currentTime : 0;
            startEmbeddedSubtitleStream(bestSub.subIndex, startAt);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setProbing(false);
      });

    const lastSlash = resolvedRelPath.lastIndexOf('/');
    const videoDir = lastSlash >= 0 ? resolvedRelPath.slice(0, lastSlash + 1) : playback.item.d;

    fetch(`${apiBase}/api/subtitles?server=${encodeURIComponent(playback.item.s)}&dir=${encodeURIComponent(videoDir)}`)
      .then((r) => (r.ok ? r.json() : { subtitles: [] }))
      .then(async (data: { subtitles?: { href: string; name: string }[] }) => {
        if (cancelled || !data.subtitles || data.subtitles.length === 0) return;
        const loaded: LoadedSubTrack[] = [];
        for (const sub of data.subtitles) {
          try {
            const subUrl = `${apiBase}/proxy/${playback.item.s}${sub.href}`;
            const subRes = await fetch(subUrl);
            if (!subRes.ok) continue;
            const text = await subRes.text();
            const cues = parseSubtitles(text);
            if (cues.length > 0) {
              loaded.push({ id: `ext:${sub.href}`, label: sub.name, cues });
            }
          } catch {
            // ignore
          }
        }
        if (!cancelled && loaded.length > 0) {
          setExternalSubTracks((prev) => [...prev, ...loaded]);
          setActiveSubId((cur) => (cur === 'off' ? loaded[0].id : cur));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      onlineCtrl.abort();
      subAbortRef.current?.abort();
    };
  }, [directStreamUrl, apiBase]);

  // Background pre-probe next episode
  useEffect(() => {
    if (!playback || !nextEpisodeInfo || apiBase === null) return;
    const epPath = nextEpisodeInfo.episode.p.startsWith('/')
      ? nextEpisodeInfo.episode.p
      : `${playback.item.d.endsWith('/') ? playback.item.d : `${playback.item.d}/`}${nextEpisodeInfo.episode.p}`;
    const timer = window.setTimeout(() => {
      prefetchProbeMedia(apiBase, playback.item.s, epPath);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [playback, nextEpisodeInfo, apiBase]);

  // Detect slow stall (> 3.5s)
  useEffect(() => {
    if (!buffering || videoError || apiBase === null || streamQuality === '480' || streamQuality === '360') {
      setSlowStall(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowStall(true), 3500);
    return () => window.clearTimeout(timer);
  }, [buffering, videoError, apiBase, streamQuality]);

  const bumpControls = () => {
    if (locked) {
      setShowLockButton(true);
      if (lockHintTimerRef.current) window.clearTimeout(lockHintTimerRef.current);
      lockHintTimerRef.current = window.setTimeout(() => setShowLockButton(false), 2600);
      return;
    }
    setShowControls(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && activeMenu === 'none') {
        setShowControls(false);
      }
    }, 3200);
  };

  const persistNow = useCallback(() => {
    const vid = videoRef.current;
    const dur = probedDuration > 0 ? probedDuration : vid?.duration || 0;
    const cur = streamMode === 'remux' ? streamOffset + (vid?.currentTime || 0) : vid?.currentTime || 0;
    if (!playback || !dur || cur < 3) return;
    onSaveProgress({
      itemId: playback.item.id,
      kind: playback.item.k,
      title: playback.item.t,
      poster: playback.item.p,
      dir: playback.item.d,
      server: playback.item.s,
      episodePath: playback.item.k === 'series' ? playback.videoPath : undefined,
      episodeName: playback.item.k === 'series' ? playback.videoTitle : undefined,
      seasonName: playback.seasonName,
      currentTime: cur,
      duration: dur,
      updatedAt: Date.now(),
    });
  }, [playback, probedDuration, streamMode, streamOffset, onSaveProgress]);

  const seekTo = useCallback(
    (targetSec: number) => {
      if (locked) return;
      const vid = videoRef.current;
      if (!vid) return;
      const maxDur = effectiveDuration || Infinity;
      const clamped = Math.min(maxDur, Math.max(0, targetSec));

      const syncSubOnSeek = (target: number) => {
        if (!activeSubIdRef.current.startsWith('emb:')) return;
        const subIdx = parseInt(activeSubIdRef.current.slice(4), 10);
        if (Number.isNaN(subIdx)) return;
        const cached = embeddedSubCacheRef.current.get(subIdx) || [];
        const hasNearby = cached.some((c) => c.end >= target - 5 && c.start <= target + 20);
        if (!hasNearby) {
          startEmbeddedSubtitleStream(subIdx, target);
        }
      };

      if (streamMode === 'direct') {
        vid.currentTime = clamped;
        setRawCurrentTime(clamped);
        syncSubOnSeek(clamped);
        return;
      }

      const relTarget = clamped - streamOffset;
      if (
        relTarget >= 0 &&
        vid.seekable.length > 0 &&
        relTarget >= vid.seekable.start(0) &&
        relTarget <= vid.seekable.end(0)
      ) {
        vid.currentTime = relTarget;
        setRawCurrentTime(relTarget);
        syncSubOnSeek(clamped);
      } else {
        const nextStart = Math.max(0, Math.floor(clamped));
        setStreamOffset(nextStart);
        setRawCurrentTime(0);
        setBufferedEnd(0);
        setBuffering(true);
        setRemuxNonce((n) => n + 1);
        syncSubOnSeek(nextStart);
      }
    },
    [locked, effectiveDuration, streamMode, streamOffset, startEmbeddedSubtitleStream]
  );

  const seekBy = useCallback(
    (delta: number, side: 'left' | 'right') => {
      if (locked) return;
      seekTo(effectiveCurrentTime + delta);
      setSeekBadge({ side, delta });
      if (seekBadgeTimerRef.current) window.clearTimeout(seekBadgeTimerRef.current);
      seekBadgeTimerRef.current = window.setTimeout(() => setSeekBadge(null), 650);
    },
    [locked, effectiveCurrentTime, seekTo]
  );

  const togglePlay = useCallback(() => {
    if (locked) return;
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) vid.play().catch(() => {});
    else vid.pause();
    bumpControls();
  }, [locked]);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (vid?.webkitEnterFullscreen) {
          vid.webkitEnterFullscreen();
        }
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      if (vid?.webkitEnterFullscreen) {
        try {
          vid.webkitEnterFullscreen();
        } catch {
          // Fallback: CSS full viewport is already 100dvh x 100dvw
        }
      }
    }
  };

  const toggleRotateScreen = async () => {
    const el = containerRef.current;
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
      unlock?: () => void;
    };

    if (!cssLandscape && el) {
      try {
        if (!document.fullscreenElement && el.requestFullscreen) {
          await el.requestFullscreen();
        }
        if (orient?.lock) {
          await orient.lock('landscape');
          return;
        }
      } catch {
        // Native orientation lock not allowed (e.g. iOS Safari or desktop) -> use CSS landscape rotation!
      }
      setCssLandscape(true);
    } else {
      try {
        orient?.unlock?.();
        if (document.fullscreenElement) {
          await document.exitFullscreen?.();
        }
      } catch {
        // ignore
      }
      setCssLandscape(false);
    }
  };

  const applyFitMode = useCallback((mode: FitMode) => {
    setFitMode(mode);
    setZoomBadge(FIT_MODE_LABELS[mode]);
    if (zoomBadgeTimerRef.current) window.clearTimeout(zoomBadgeTimerRef.current);
    zoomBadgeTimerRef.current = window.setTimeout(() => setZoomBadge(null), 900);
  }, []);

  const cycleFitMode = useCallback(() => {
    setFitMode((cur) => {
      const idx = FIT_MODE_ORDER.indexOf(cur);
      const next = FIT_MODE_ORDER[(idx + 1) % FIT_MODE_ORDER.length];
      setZoomBadge(FIT_MODE_LABELS[next]);
      if (zoomBadgeTimerRef.current) window.clearTimeout(zoomBadgeTimerRef.current);
      zoomBadgeTimerRef.current = window.setTimeout(() => setZoomBadge(null), 900);
      return next;
    });
  }, []);

  const handleClose = useCallback(() => {
    subAbortRef.current?.abort();
    persistNow();
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    try {
      (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
    } catch {
      // ignore
    }
    onClose();
  }, [persistNow, onClose]);

  useEffect(() => {
    if (!playback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeMenu !== 'none') setActiveMenu('none');
        else if (locked) setLocked(false);
        else handleClose();
        return;
      }
      if (locked) return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'a' || e.key.toLowerCase() === 'z') {
        cycleFitMode();
      } else if (e.key.toLowerCase() === 'm') {
        if (videoRef.current) {
          videoRef.current.muted = !videoRef.current.muted;
          setMuted(videoRef.current.muted);
        }
      } else if (e.key === 'ArrowRight') {
        seekBy(10, 'right');
      } else if (e.key === 'ArrowLeft') {
        seekBy(-10, 'left');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const nextVol = Math.min(1, Number((volume + 0.1).toFixed(2)));
        setVolume(nextVol);
        setMuted(false);
        if (videoRef.current) {
          videoRef.current.volume = nextVol;
          videoRef.current.muted = false;
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextVol = Math.max(0, Number((volume - 0.1).toFixed(2)));
        setVolume(nextVol);
        setMuted(nextVol === 0);
        if (videoRef.current) {
          videoRef.current.volume = nextVol;
          videoRef.current.muted = nextVol === 0;
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playback, locked, activeMenu, togglePlay, seekBy, handleClose, volume, cycleFitMode]);

  if (!playback) return null;

  const readBrowserAudioTracks = () => {
    const vid = videoRef.current as (HTMLVideoElement & {
      audioTracks?: {
        length: number;
        [idx: number]: { id: string; label: string; language: string; enabled: boolean };
      };
    }) | null;
    if (!vid || !vid.audioTracks) {
      setBrowserAudioTracks([]);
      return;
    }
    const tracks: BrowserAudioTrack[] = [];
    for (let i = 0; i < vid.audioTracks.length; i++) {
      const tr = vid.audioTracks[i];
      tracks.push({
        id: tr.id || String(i),
        label: tr.label || `Audio Track ${i + 1}`,
        language: tr.language || '',
        enabled: Boolean(tr.enabled),
      });
    }
    setBrowserAudioTracks(tracks);
  };

  const selectBrowserAudioTrack = (index: number) => {
    const vid = videoRef.current as (HTMLVideoElement & {
      audioTracks?: { length: number; [idx: number]: { enabled: boolean } };
    }) | null;
    if (!vid || !vid.audioTracks) return;
    for (let i = 0; i < vid.audioTracks.length; i++) {
      vid.audioTracks[i].enabled = i === index;
    }
    readBrowserAudioTracks();
  };

  const switchStream = (nextAudioIdx: number, nextQuality: StreamQuality, forceTranscode = forceVideoTranscode) => {
    const curPos = Math.max(0, Math.floor(effectiveCurrentTime));
    const vCodecLower = probedVideoCodec.toLowerCase();
    const keepTranscode = forceTranscode || UNSUPPORTED_BROWSER_VIDEO.has(vCodecLower);
    setSelectedAudioIdx(nextAudioIdx);
    setStreamQuality(nextQuality);
    setForceVideoTranscode(keepTranscode);
    setStreamOffset(curPos);
    setRawCurrentTime(0);
    setBufferedEnd(0);
    setBuffering(true);
    setSlowStall(false);
    setBlackVideoWarning(false);
    setVideoError('');
    if (
      !keepTranscode &&
      nextAudioIdx === 0 &&
      nextQuality === 'orig' &&
      !UNSUPPORTED_BROWSER_AUDIO.has((probedAudioTracks[0]?.codec || '').toLowerCase())
    ) {
      setStreamMode('direct');
    } else {
      setStreamMode('remux');
    }
    setRemuxNonce((n) => n + 1);
    setActiveMenu('none');
  };

  const handleSelectSubtitle = async (id: string) => {
    userToggledSubRef.current = true;
    activeSubIdRef.current = id;
    setActiveSubId(id);
    if (id.startsWith('emb:')) {
      const subIdx = parseInt(id.slice(4), 10);
      if (!Number.isNaN(subIdx)) {
        startEmbeddedSubtitleStream(subIdx, effectiveCurrentTime);
      }
      return;
    }
    subAbortRef.current?.abort();
    if (id.startsWith('online:')) {
      const target = onlineSubs.find((s) => s.id === id);
      if (target && !target.cues) {
        setLoadingSubStream(true);
        const cues = await downloadOnlineSubtitle(target.url);
        setLoadingSubStream(false);
        if (cues.length > 0) {
          setOnlineSubs((prev) => prev.map((s) => (s.id === id ? { ...s, cues } : s)));
        }
      } else {
        setLoadingSubStream(false);
      }
      return;
    }
    setLoadingSubStream(false);
  };

  const updateBufferedProgress = () => {
    const vid = videoRef.current;
    if (!vid || !vid.buffered || vid.buffered.length === 0) return;
    const cur = vid.currentTime;
    for (let i = 0; i < vid.buffered.length; i++) {
      if (vid.buffered.start(i) <= cur + 1 && vid.buffered.end(i) >= cur) {
        setBufferedEnd(vid.buffered.end(i));
        return;
      }
    }
    setBufferedEnd(vid.buffered.end(vid.buffered.length - 1));
  };

  const checkBlackVideoCodec = () => {
    const vid = videoRef.current;
    if (!vid) return;
    // Detect audio-playing-with-black-video (videoWidth === 0 when playback has started)
    if (vid.readyState >= 1 && vid.videoWidth === 0 && vid.videoHeight === 0 && vid.currentTime > 0.2) {
      if (apiBase !== null && !forceVideoTranscode) {
        switchStream(selectedAudioIdx, streamQuality === 'orig' ? '720' : streamQuality, true);
      } else {
        setBlackVideoWarning(true);
      }
    }
  };

  const handleLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    setRawDuration(vid.duration || 0);
    readBrowserAudioTracks();

    if (streamMode === 'direct' && settings.resumePlayback) {
      const saved = getHistoryForItem(playback.item.id);
      const matches =
        saved &&
        (playback.item.k === 'movie' || saved.episodePath === playback.videoPath) &&
        saved.currentTime > 10 &&
        saved.currentTime < (vid.duration || Infinity) * 0.94;
      if (matches && saved) {
        vid.currentTime = saved.currentTime;
        if (activeSubIdRef.current.startsWith('emb:')) {
          const subIdx = parseInt(activeSubIdRef.current.slice(4), 10);
          if (!Number.isNaN(subIdx)) {
            startEmbeddedSubtitleStream(subIdx, saved.currentTime);
          }
        }
      }
    }

    vid.playbackRate = speed;
    vid.volume = volume;
    vid.muted = muted;
    updateBufferedProgress();
    vid.play().catch(() => {
      // Mobile browsers (iOS Safari / Chrome strict autoplay) may pause until user taps Play
      setBuffering(false);
      setHasFirstFrame(true);
      setShowControls(true);
    });
    window.setTimeout(checkBlackVideoCodec, 900);
    window.setTimeout(checkBlackVideoCodec, 2400);
  };

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    setRawCurrentTime(vid.currentTime);
    updateBufferedProgress();

    if (vid.currentTime > 0.5 && vid.videoWidth === 0 && !blackVideoWarning) {
      checkBlackVideoCodec();
    }

    const dur = probedDuration > 0 ? probedDuration : vid.duration;
    const cur = streamMode === 'remux' ? streamOffset + vid.currentTime : vid.currentTime;
    if (dur > 0) {
      const ratio = cur / dur;
      if (ratio >= 0.9 && !markedRef.current) {
        markedRef.current = true;
        onAutoMarkWatched(
          playback.item.id,
          playback.item.k === 'series' ? playback.videoPath : undefined
        );
      }
      if (Math.floor(cur) % 5 === 0) {
        persistNow();
      }
    }
  };

  const handlePlayNext = () => {
    if (!nextEpisodeInfo || !playback) return;
    persistNow();
    onSwitchPlayback({
      item: playback.item,
      videoPath: nextEpisodeInfo.episode.p,
      videoTitle: cleanEpisodeName(nextEpisodeInfo.episode.n),
      seasonName: nextEpisodeInfo.seasonName,
      episodeIndex: nextEpisodeInfo.episodeIndex,
      seasonEpisodes: nextEpisodeInfo.seasonEpisodes,
      allSeasons: playback.allSeasons,
    });
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(rawHttpUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const applyVolume = (nextVol: number) => {
    const clamped = Math.min(1, Math.max(0, nextVol));
    setVolume(clamped);
    setMuted(clamped === 0);
    if (videoRef.current) {
      videoRef.current.volume = clamped;
      videoRef.current.muted = clamped === 0;
    }
  };

  const applyBrightness = (nextBright: number) => {
    setBrightness(Math.min(1.5, Math.max(0.3, nextBright)));
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() < ignoreNextClickUntilRef.current) return;
    if (locked) {
      bumpControls();
      return;
    }
    if (activeMenu !== 'none') {
      setActiveMenu('none');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const isLeft = e.clientX - rect.left < rect.width / 2;

    if (e.detail === 2) {
      if (clickTimerRef.current) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      seekBy(isLeft ? -10 : 10, isLeft ? 'left' : 'right');
      return;
    }

    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      togglePlay();
    }, 220);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (locked) {
      bumpControls();
      return;
    }
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDistRef.current = Math.hypot(dx, dy);
      touchStateRef.current = null;
      return;
    }
    if (e.touches.length !== 1) return;
    pinchDistRef.current = null;
    const t = e.touches[0];
    const vid = videoRef.current;
    touchStateRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: effectiveCurrentTime,
      startVol: vid?.volume ?? volume,
      startBright: brightness,
      mode: 'none',
      targetTime: effectiveCurrentTime,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (locked) return;
    if (e.touches.length === 2 && pinchDistRef.current !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / Math.max(1, pinchDistRef.current);
      if (ratio > 1.18) {
        applyFitMode('cover');
        pinchDistRef.current = dist;
      } else if (ratio < 0.84) {
        applyFitMode('contain');
        pinchDistRef.current = dist;
      }
      return;
    }
    if (!touchStateRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const st = touchStateRef.current;
    const rawDx = t.clientX - st.startX;
    const rawDy = t.clientY - st.startY;
    // Remap axes cleanly when container is CSS-rotated 90deg clockwise on mobile
    const dx = cssLandscape ? rawDy : rawDx;
    const dy = cssLandscape ? -rawDx : rawDy;
    const rect = e.currentTarget.getBoundingClientRect();
    const axisSpanX = cssLandscape ? rect.height : rect.width;
    const axisSpanY = cssLandscape ? rect.width : rect.height;

    if (st.mode === 'none') {
      if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        st.mode = 'seek';
      } else {
        const isLeft = cssLandscape
          ? st.startY - rect.top < rect.height / 2
          : st.startX - rect.left < rect.width / 2;
        st.mode = isLeft ? 'brightness' : 'volume';
      }
    }

    if (st.mode === 'seek') {
      const secondsPerPixel = Math.max(0.18, (effectiveDuration || 1200) / Math.max(axisSpanX * 3.5, 600));
      const delta = Math.round(dx * secondsPerPixel);
      const target = Math.min(effectiveDuration || Infinity, Math.max(0, st.startTime + delta));
      st.targetTime = target;
      setGestureHud({ type: 'seek', delta: target - st.startTime, target });
    } else if (st.mode === 'volume') {
      const nextVol = Math.min(1, Math.max(0, st.startVol - dy / Math.max(axisSpanY * 0.65, 180)));
      applyVolume(nextVol);
      setGestureHud({ type: 'volume', value: Math.round(nextVol * 100) });
    } else if (st.mode === 'brightness') {
      const nextBright = Math.min(
        1.5,
        Math.max(0.3, st.startBright - dy / Math.max(axisSpanY * 0.65, 180))
      );
      applyBrightness(nextBright);
      setGestureHud({ type: 'brightness', value: Math.round(nextBright * 100) });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    ignoreNextClickUntilRef.current = Date.now() + 450;
    if (pinchDistRef.current !== null) {
      if (e.touches.length === 0) pinchDistRef.current = null;
      touchStateRef.current = null;
      return;
    }
    if (locked) return;
    if (activeMenu !== 'none') {
      touchStateRef.current = null;
      setActiveMenu('none');
      return;
    }
    const st = touchStateRef.current;
    touchStateRef.current = null;

    if (st && st.mode === 'seek') {
      seekTo(st.targetTime);
      setGestureHud(null);
      return;
    }
    if (st && (st.mode === 'volume' || st.mode === 'brightness')) {
      setGestureHud(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const changed = e.changedTouches[0];
    if (!changed) return;
    const isLeft = cssLandscape
      ? changed.clientY - rect.top < rect.height / 2
      : changed.clientX - rect.left < rect.width / 2;
    const side: 'left' | 'right' = isLeft ? 'left' : 'right';
    const now = Date.now();
    if (now - lastTapRef.current.time < 280 && lastTapRef.current.side === side) {
      lastTapRef.current = { time: 0, side };
      seekBy(side === 'left' ? -10 : 10, side);
    } else {
      lastTapRef.current = { time: now, side };
      setShowControls((prev) => !prev);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        if (videoRef.current && !videoRef.current.paused && activeMenu === 'none') {
          setShowControls(false);
        }
      }, 3200);
    }
  };

  const handleSubtitleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const cues = parseSubtitles(text);
    if (cues.length > 0) {
      const id = `local:${Date.now()}`;
      setExternalSubTracks((prev) => [...prev, { id, label: file.name, cues }]);
      handleSelectSubtitle(id);
    }
    e.target.value = '';
  };

  const activeCue = activeCues.length > 0 ? findActiveCue(activeCues, effectiveCurrentTime - subOffset) : null;
  const playedPct = effectiveDuration > 0 ? Math.min(100, (effectiveCurrentTime / effectiveDuration) * 100) : 0;
  const bufferedPct = effectiveDuration > 0 ? Math.min(100, (effectiveBufferedEnd / effectiveDuration) * 100) : 0;

  const subtitleFontClass =
    settings.subtitleSize === 'lg'
      ? 'text-lg sm:text-2xl'
      : settings.subtitleSize === 'sm'
        ? 'text-xs sm:text-base'
        : 'text-base sm:text-xl';

  return (
    <div
      ref={containerRef}
      onMouseMove={bumpControls}
      className={`z-[60] flex flex-col bg-black text-white select-none overflow-hidden ${
        cssLandscape
          ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[100dvh] h-[100dvw] rotate-90'
          : 'fixed inset-0 w-[100dvw] h-[100dvh]'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".srt,.vtt,.txt"
        onChange={handleSubtitleFileUpload}
        className="hidden"
      />

      {/* Netflix-Style Minimal Top Bar */}
      {!locked && (
        <div
          className={`absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/40 to-transparent px-3 py-3 sm:px-6 sm:py-4 transition-opacity duration-300 ${
            showControls || videoError || activeMenu !== 'none'
              ? 'opacity-100'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Back"
              onClick={handleClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/40 text-white hover:bg-white/20"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm sm:text-base font-bold text-white">{playback.item.t}</h2>
                {streamMode === 'remux' && (
                  <span className="shrink-0 rounded bg-[#E50914] px-1.5 py-0.5 text-[10px] font-bold">
                    {probedAudioTracks[selectedAudioIdx]?.language?.toUpperCase() || `TRK ${selectedAudioIdx + 1}`}
                    {streamQuality !== 'orig' ? ` • ${streamQuality}p` : ''}
                  </span>
                )}
              </div>
              {playback.item.k === 'series' && (
                <p className="truncate text-[11px] sm:text-xs text-zinc-300">
                  {playback.seasonName} • {playback.videoTitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              title={`Aspect Ratio / Zoom: ${FIT_MODE_LABELS[fitMode]} (Z)`}
              onClick={cycleFitMode}
              className={`flex h-9 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition ${
                fitMode !== 'contain' ? 'bg-[#E50914] text-white' : 'bg-black/40 text-white hover:bg-white/20'
              }`}
            >
              <Scaling className="h-4 w-4" />
              <span className="hidden sm:inline">{FIT_MODE_LABELS[fitMode]}</span>
            </button>

            <button
              type="button"
              title="Rotate Screen (Landscape / Portrait)"
              onClick={toggleRotateScreen}
              className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                cssLandscape ? 'bg-[#E50914] text-white' : 'bg-black/40 text-white hover:bg-white/20'
              }`}
            >
              <Smartphone className="h-4 w-4" />
            </button>

            <button
              type="button"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              onClick={toggleFullscreen}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white hover:bg-white/20"
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>

            <button
              type="button"
              title="Lock Screen"
              onClick={() => {
                setLocked(true);
                setActiveMenu('none');
                setShowControls(false);
                setShowLockButton(true);
                if (lockHintTimerRef.current) window.clearTimeout(lockHintTimerRef.current);
                lockHintTimerRef.current = window.setTimeout(() => setShowLockButton(false), 2400);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white hover:bg-white/20"
            >
              <Lock className="h-4 w-4" />
            </button>

            <button
              type="button"
              title="More options"
              onClick={() => setActiveMenu((m) => (m === 'more' ? 'none' : 'more'))}
              className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                activeMenu === 'more' ? 'bg-[#E50914] text-white' : 'bg-black/40 text-white hover:bg-white/20'
              }`}
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Video Surface + Gesture Layer */}
      <div
        onClick={handleSurfaceClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative flex flex-1 min-h-0 items-center justify-center bg-black overflow-hidden touch-none"
      >
        <video
          key={`${streamMode}-${streamQuality}-${forceVideoTranscode ? 'tx' : 'cp'}-${remuxNonce}`}
          ref={videoRef}
          src={activeVideoSrc}
          preload="auto"
          autoPlay
          playsInline
          {...({ 'webkit-playsinline': 'true' } as Record<string, string>)}
          style={{
            filter: [
              brightness !== 1 ? `brightness(${brightness})` : '',
              contrast !== 1 ? `contrast(${contrast})` : '',
              nightComfort ? 'sepia(0.18) saturate(0.92)' : '',
            ]
              .filter(Boolean)
              .join(' ') || undefined,
          }}
          onLoadStart={() => setBuffering(true)}
          onWaiting={() => setBuffering(true)}
          onLoadedData={() => {
            setHasFirstFrame(true);
            setBuffering(false);
            setSlowStall(false);
          }}
          onProgress={updateBufferedProgress}
          onCanPlay={() => {
            setHasFirstFrame(true);
            setBuffering(false);
            setSlowStall(false);
            updateBufferedProgress();
            readBrowserAudioTracks();
          }}
          onPlaying={() => {
            setHasFirstFrame(true);
            setPlaying(true);
            setBuffering(false);
            setSlowStall(false);
          }}
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onPlay={() => {
            setPlaying(true);
            setBuffering(false);
            setSlowStall(false);
          }}
          onPause={() => {
            setPlaying(false);
            persistNow();
          }}
          onEnded={() => {
            setPlaying(false);
            onAutoMarkWatched(
              playback.item.id,
              playback.item.k === 'series' ? playback.videoPath : undefined
            );
            persistNow();
            if (settings.autoPlayNext && nextEpisodeInfo) {
              handlePlayNext();
            }
          }}
          onError={() => {
            if (streamMode === 'direct' && apiBase !== null) {
              setStreamMode('remux');
              setRemuxNonce((n) => n + 1);
              return;
            }
            if (streamMode === 'remux' && !forceVideoTranscode && apiBase !== null) {
              setForceVideoTranscode(true);
              setRemuxNonce((n) => n + 1);
              return;
            }
            setBuffering(false);
            setVideoError(
              isHttpsOrigin() && apiBase === null
                ? 'Vercel (HTTPS) থেকে প্রাইভেট HTTP ISP সার্ভার (172.16.50.x) ব্রাউজারের নিয়মে সরাসরি ব্লক হয় অথবা MKV কোডেক সাপোর্ট করে না। ব্রাউজার সেটিংস না বদলেই চালাতে পিসিতে Start-DhakaFlix.bat বা npm run proxy চালান (অটো-কানেক্ট হবে), অথবা নিচে Direct HTTP Tab / VLC ব্যবহার করুন।'
                : 'ব্রাউজারে এই ভিডিও ফাইলটি সরাসরি চালানো যায়নি (HEVC/MKV কোডেক অথবা FTP সার্ভার অপ্রাপ্য হতে পারে)।'
            );
          }}
          className={`absolute inset-0 m-auto ${
            fitMode === 'cover'
              ? 'h-full w-full object-cover'
              : fitMode === 'fill'
                ? 'h-full w-full object-fill'
                : fitMode === '16:9'
                  ? 'w-full aspect-video max-h-full object-cover'
                  : 'h-full w-full object-contain'
          }`}
        />

        {/* Black Video Warning Card (when browser plays audio-only without proxy/FFmpeg) */}
        {blackVideoWarning && !videoError && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute z-30 w-[92%] max-w-md rounded-2xl bg-[#16161e]/95 p-5 text-white ring-1 ring-amber-400/40 backdrop-blur-xl shadow-2xl space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                <div>
                  <h4 className="text-sm font-bold text-amber-200">Audio Only — HEVC/MKV Video Blocked by Browser</h4>
                  <p className="mt-1 text-xs text-zinc-300 leading-relaxed">
                    এই MKV ফাইলের ভিডিও কোডেক (x265/HEVC) সরাসরি প্রক্সি ছাড়া ব্রাউজারে দেখা যায় না। ভিডিওসহ দেখতে নিচের প্লেয়ার ব্যবহার করুন অথবা পিসিতে <code className="text-white">Start-DhakaFlix.bat</code> চালান:
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlackVideoWarning(false)}
                className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold text-zinc-300 hover:bg-white/20"
              >
                Hide
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <a
                href={getVlcUrl(rawHttpUrl)}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[#E50914] px-3 py-2 font-bold text-white hover:bg-red-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open in VLC</span>
              </a>
              <a
                href={getMxPlayerIntentUrl(rawHttpUrl, playback.videoTitle)}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-semibold text-white hover:bg-white/20"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>MX Player</span>
              </a>
              <a
                href={rawHttpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-semibold text-white hover:bg-white/20"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Direct Tab</span>
              </a>
              <a
                href={rawHttpUrl}
                download
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 font-bold text-black hover:bg-zinc-200"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </a>
            </div>
          </div>
        )}

        {/* Initial Content-Type Loading Card ONLY before the first frame appears */}
        {buffering && !hasFirstFrame && !videoError && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#14141c]/95 p-4 ring-1 ring-white/15 shadow-2xl space-y-3.5">
              <div className="flex items-center gap-3.5">
                {posterUrl && !posterFailed ? (
                  <img
                    src={posterUrl}
                    alt={playback.item.t}
                    referrerPolicy="no-referrer"
                    onError={() => setPosterFailed(true)}
                    className="h-20 w-14 shrink-0 rounded-lg object-cover ring-1 ring-white/20"
                  />
                ) : (
                  <div className="h-20 w-14 shrink-0 rounded-lg skeleton-shimmer" />
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="truncate text-sm font-bold text-white">{playback.item.t}</p>
                  {playback.item.k === 'series' && (
                    <p className="truncate text-xs text-zinc-400">{playback.videoTitle}</p>
                  )}
                  <div className="flex flex-wrap gap-1 text-[10px] font-semibold">
                    {playback.item.q && (
                      <span className="rounded bg-[#E50914] px-1.5 py-0.5 text-white">{playback.item.q}</span>
                    )}
                    {playback.item.a && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-emerald-300">
                        {playback.item.a}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div className="h-full w-full skeleton-shimmer bg-[#E50914]/70" />
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span>{probing ? 'Preparing stream & audio...' : 'Starting playback...'}</span>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E50914]" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Non-blocking subtle top pill if buffering happens mid-video */}
        {buffering && hasFirstFrame && !videoError && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-black/75 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 ring-1 ring-white/15 backdrop-blur-md"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E50914]" />
            <span>Buffering...</span>
            {slowStall && apiBase !== null && streamQuality !== '480' && (
              <button
                type="button"
                onClick={() => switchStream(selectedAudioIdx, '480')}
                className="ml-1 flex items-center gap-1 rounded-full bg-[#E50914] px-2 py-0.5 text-[11px] font-bold text-white hover:bg-red-700"
              >
                <Wifi className="h-3 w-3" />
                <span>480p</span>
              </button>
            )}
          </div>
        )}

        {/* Netflix-Style Center Transport Controls (-10s | Play/Pause | +10s) */}
        {showControls && !buffering && !videoError && !locked && !gestureHud && activeMenu === 'none' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute z-20 flex items-center justify-center gap-8 sm:gap-14"
          >
            <button
              type="button"
              aria-label="Rewind 10s"
              onClick={() => {
                seekBy(-10, 'left');
                bumpControls();
              }}
              className="flex h-12 w-12 sm:h-14 sm:w-14 flex-col items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/20 transition hover:bg-black/70 active:scale-90"
            >
              <RotateCcw className="h-5 w-5 sm:h-6 sm:w-6" />
              <span className="text-[9px] font-bold leading-none">10</span>
            </button>

            <button
              type="button"
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={togglePlay}
              className="flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full bg-black/55 text-white ring-2 ring-white/30 backdrop-blur-sm transition hover:scale-105 active:scale-95"
            >
              {playing ? (
                <Pause className="h-7 w-7 sm:h-9 sm:w-9 fill-current" />
              ) : (
                <Play className="ml-1 h-8 w-8 sm:h-10 sm:w-10 fill-current" />
              )}
            </button>

            <button
              type="button"
              aria-label="Forward 10s"
              onClick={() => {
                seekBy(10, 'right');
                bumpControls();
              }}
              className="flex h-12 w-12 sm:h-14 sm:w-14 flex-col items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/20 transition hover:bg-black/70 active:scale-90"
            >
              <RotateCw className="h-5 w-5 sm:h-6 sm:w-6" />
              <span className="text-[9px] font-bold leading-none">10</span>
            </button>
          </div>
        )}

        {/* Borderless, Transparent-Background Subtitles */}
        {activeCue && !videoError && (
          <div
            className={`pointer-events-none absolute inset-x-4 z-20 flex justify-center text-center transition-all ${
              showControls && !locked ? 'bottom-24 sm:bottom-28' : 'bottom-6 sm:bottom-10'
            }`}
          >
            <p
              className={`max-w-3xl whitespace-pre-line font-semibold leading-snug text-white ${subtitleFontClass}`}
              style={{
                textShadow:
                  '0 2px 6px rgba(0,0,0,0.95), 0 0 3px rgba(0,0,0,1), 1px 1px 2px rgba(0,0,0,0.95), -1px -1px 2px rgba(0,0,0,0.95)',
              }}
            >
              {activeCue.text}
            </p>
          </div>
        )}

        {/* Side Double-Tap ±10s Feedback */}
        {seekBadge && (
          <div
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 flex flex-col items-center justify-center rounded-full bg-black/65 px-5 py-4 backdrop-blur-md ring-1 ring-white/20 ${
              seekBadge.side === 'left' ? 'left-6 sm:left-14' : 'right-6 sm:right-14'
            }`}
          >
            <span className="text-lg sm:text-xl font-extrabold text-white">
              {seekBadge.delta > 0 ? `+${seekBadge.delta}s »` : `« ${seekBadge.delta}s`}
            </span>
          </div>
        )}

        {/* Aspect Ratio / Zoom Mode Toast (MX Player Style) */}
        {zoomBadge && !gestureHud && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="rounded-xl bg-black/80 px-5 py-2.5 text-sm font-extrabold uppercase tracking-wider text-white ring-1 ring-white/25 backdrop-blur-md shadow-2xl">
              {zoomBadge}
            </div>
          </div>
        )}

        {/* Mobile Touch Slide Gesture HUD */}
        {gestureHud && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="flex items-center gap-2.5 rounded-2xl bg-black/80 px-5 py-3 text-white ring-1 ring-white/20 backdrop-blur-md shadow-2xl">
              {gestureHud.type === 'seek' && (
                <div className="text-center">
                  <p className="text-lg font-extrabold text-[#E50914]">
                    {gestureHud.delta >= 0 ? `+${Math.round(gestureHud.delta)}s` : `${Math.round(gestureHud.delta)}s`}
                  </p>
                  <p className="text-xs font-mono text-zinc-200">{formatDuration(gestureHud.target)}</p>
                </div>
              )}
              {gestureHud.type === 'volume' && (
                <>
                  <Volume2 className="h-5 w-5 text-[#E50914]" />
                  <span className="text-base font-bold">{gestureHud.value}%</span>
                </>
              )}
              {gestureHud.type === 'brightness' && (
                <>
                  <Sun className="h-5 w-5 text-amber-400" />
                  <span className="text-base font-bold">{gestureHud.value}%</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Screen Lock Floating Unlock Button */}
        {locked && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLocked(false);
              setShowControls(true);
            }}
            className={`absolute left-4 bottom-6 sm:left-6 sm:bottom-8 z-40 flex items-center gap-2 rounded-full bg-black/80 px-4 py-2.5 text-xs sm:text-sm font-bold text-white ring-1 ring-white/30 backdrop-blur-md shadow-xl transition-opacity duration-300 ${
              showLockButton ? 'opacity-100' : 'opacity-25 hover:opacity-100'
            }`}
          >
            <Unlock className="h-4 w-4 text-[#E50914]" />
            <span>Screen Locked • Tap to Unlock</span>
          </button>
        )}

        {/* Error / Recovery Overlay */}
        {videoError && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/90 p-4"
          >
            <div className="w-full max-w-lg rounded-2xl bg-[#18181f] p-6 ring-1 ring-white/15 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Direct Browser Playback Unavailable</h3>
                  <p className="mt-1 text-xs sm:text-sm text-zinc-300 leading-relaxed">{videoError}</p>
                </div>
              </div>

              {isHttpsOrigin() && apiBase === null && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={checkingBridge}
                    onClick={async () => {
                      setCheckingBridge(true);
                      const found = await detectLocalProxyBridge(true);
                      setCheckingBridge(false);
                      if (found) {
                        setVideoError('');
                        setBuffering(true);
                        setRemuxNonce((n) => n + 1);
                      }
                    }}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 py-2.5 text-xs sm:text-sm font-bold text-black hover:bg-emerald-400 disabled:opacity-60"
                  >
                    <Wifi className={`h-4 w-4 ${checkingBridge ? 'animate-pulse' : ''}`} />
                    <span>{checkingBridge ? 'Checking Local Bridge...' : 'Retry PC Auto-Bridge'}</span>
                  </button>
                  {onOpenSetup && (
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        onOpenSetup();
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg bg-white/15 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-white/25"
                    >
                      <span>Setup Guide (No Server)</span>
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <a
                  href={rawHttpUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg bg-[#E50914] px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Play in Direct Tab</span>
                </a>
                <a
                  href={getVlcUrl(rawHttpUrl)}
                  className="flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open in VLC Player</span>
                </a>
                <a
                  href={getMxPlayerIntentUrl(rawHttpUrl, playback.videoTitle)}
                  className="flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>MX Player (Android)</span>
                </a>
                <a
                  href={rawHttpUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg bg-white text-black px-4 py-2.5 text-sm font-bold hover:bg-zinc-200"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Video</span>
                </a>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clean Popover Menus */}
      {!locked && activeMenu !== 'none' && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="custom-scroll absolute bottom-20 sm:bottom-24 right-3 sm:right-6 z-40 max-h-[68dvh] overflow-y-auto w-[min(20rem,calc(100%-1.5rem))] rounded-2xl bg-[#181820]/95 p-4 text-white ring-1 ring-white/20 backdrop-blur-xl shadow-2xl space-y-3"
        >
          {activeMenu === 'audio' && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Audio &amp; Language</h3>
                <button type="button" onClick={() => setActiveMenu('none')} className="text-xs text-zinc-400">
                  Close
                </button>
              </div>
              {probing ? (
                <div className="flex items-center gap-2 py-3 text-xs text-zinc-300">
                  <Loader2 className="h-4 w-4 animate-spin text-[#E50914]" />
                  <span>Detecting MKV audio tracks...</span>
                </div>
              ) : probedAudioTracks.length > 0 ? (
                <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scroll">
                  {probedAudioTracks.map((tr) => {
                    const isSelected = tr.audioIndex === selectedAudioIdx;
                    return (
                      <button
                        key={tr.streamIndex}
                        type="button"
                        onClick={() => switchStream(tr.audioIndex, streamQuality)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                          isSelected ? 'bg-[#E50914] text-white' : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                        }`}
                      >
                        <span className="truncate">{tr.label}</span>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ) : browserAudioTracks.length > 1 ? (
                <div className="space-y-1.5">
                  {browserAudioTracks.map((tr, i) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => selectBrowserAudioTrack(i)}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold ${
                        tr.enabled ? 'bg-[#E50914] text-white' : 'bg-white/10 text-zinc-200'
                      }`}
                    >
                      <span>{tr.label}</span>
                      {tr.enabled && <Check className="h-3.5 w-3.5" />}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-2.5 rounded-xl bg-white/[0.05] p-3 text-xs text-zinc-300">
                  <p className="font-semibold text-white">
                    {audioHints.length > 0 ? `Detected: ${audioHints.join(', ')}` : 'Default Audio Track'}
                  </p>
                  <p className="text-zinc-400 leading-relaxed">
                    {apiBase === null
                      ? 'প্রক্সি ছাড়া Chrome/Edge ব্রাউজারে MKV-র একাধিক অডিও ট্র্যাক সুইচ করা যায় না। অন্য ভাষা শুনতে VLC / MX Player ব্যবহার করুন অথবা পিসিতে Start-DhakaFlix.bat চালান।'
                      : 'এই ফাইলে একটিই অডিও ট্র্যাক রয়েছে।'}
                  </p>
                  {apiBase === null && (
                    <div className="flex gap-2 pt-0.5">
                      <a
                        href={getVlcUrl(rawHttpUrl)}
                        className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#E50914] px-2.5 py-1.5 font-bold text-white hover:bg-red-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open in VLC</span>
                      </a>
                      <a
                        href={getMxPlayerIntentUrl(rawHttpUrl, playback.videoTitle)}
                        className="sm:hidden flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 font-semibold text-white hover:bg-white/20"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>MX Player</span>
                      </a>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {activeMenu === 'subtitles' && (
            <>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold">Subtitles (CC)</h3>
                  {(loadingSubStream || loadingOnlineSubs) && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E50914]" />
                  )}
                </div>
                <button type="button" onClick={() => setActiveMenu('none')} className="text-xs text-zinc-400">
                  Close
                </button>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1.5 custom-scroll">
                <button
                  type="button"
                  onClick={() => handleSelectSubtitle('off')}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold ${
                    activeSubId === 'off' ? 'bg-[#E50914] text-white' : 'bg-white/10 text-zinc-200'
                  }`}
                >
                  <span>Off</span>
                  {activeSubId === 'off' && <Check className="h-3.5 w-3.5" />}
                </button>
                {externalSubTracks.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleSelectSubtitle(sub.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold ${
                      activeSubId === sub.id ? 'bg-[#E50914] text-white' : 'bg-white/10 text-zinc-200'
                    }`}
                  >
                    <span className="truncate">{sub.label}</span>
                    {activeSubId === sub.id && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                ))}
                {probedSubTracks.map((sub) => {
                  const id = `emb:${sub.subIndex}`;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectSubtitle(id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold ${
                        activeSubId === id ? 'bg-[#E50914] text-white' : 'bg-white/10 text-zinc-200'
                      }`}
                    >
                      <span className="truncate">{sub.label}</span>
                      {activeSubId === id && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
                {onlineSubs.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleSelectSubtitle(sub.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold ${
                      activeSubId === sub.id ? 'bg-[#E50914] text-white' : 'bg-white/10 text-zinc-200'
                    }`}
                  >
                    <span className="truncate">{sub.label}</span>
                    {activeSubId === sub.id && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Load .SRT / .VTT from Device</span>
              </button>
              <div className="space-y-2 border-t border-white/10 pt-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Size</span>
                  <div className="flex gap-1">
                    {(['sm', 'md', 'lg'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, subtitleSize: sz })}
                        className={`rounded px-2 py-0.5 uppercase font-semibold ${
                          settings.subtitleSize === sz ? 'bg-white text-black' : 'bg-white/10 text-zinc-300'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Sync: {subOffset >= 0 ? `+${subOffset}s` : `${subOffset}s`}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setSubOffset((v) => Number((v - 0.5).toFixed(1)))}
                      className="rounded bg-white/10 px-2 py-0.5 font-semibold"
                    >
                      -0.5s
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubOffset(0)}
                      className="rounded bg-white/10 px-2 py-0.5 font-semibold"
                    >
                      0s
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubOffset((v) => Number((v + 0.5).toFixed(1)))}
                      className="rounded bg-white/10 px-2 py-0.5 font-semibold"
                    >
                      +0.5s
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeMenu === 'quality' && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Video Quality &amp; Compatibility</h3>
                <button type="button" onClick={() => setActiveMenu('none')} className="text-xs text-zinc-400">
                  Close
                </button>
              </div>
              {apiBase === null ? (
                <p className="text-xs text-zinc-400">
                  কোয়ালিটি বা মোবাইল H.264 ফিক্স ব্যবহার করতে লোকাল সার্ভার বা Proxy/Tunnel চালু করুন।
                </p>
              ) : (
                <div className="space-y-1.5">
                  {(
                    [
                      { id: 'orig', label: 'Auto / Original', desc: 'Full quality direct stream' },
                      { id: '720', label: '720p Fast', desc: 'H.264 • Smooth HD' },
                      { id: '480', label: '480p Smooth', desc: 'H.264 • Low Wi-Fi' },
                      { id: '360', label: '360p Data Saver', desc: 'H.264 • Very Slow Net' },
                    ] as const
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => switchStream(selectedAudioIdx, q.id, q.id !== 'orig')}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs ${
                        streamQuality === q.id && !forceVideoTranscode
                          ? 'bg-[#E50914] text-white'
                          : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      <div>
                        <p className="font-bold">{q.label}</p>
                        <p className="text-[10px] opacity-80">{q.desc}</p>
                      </div>
                      {streamQuality === q.id && <Check className="h-4 w-4 shrink-0" />}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => switchStream(selectedAudioIdx, streamQuality, true)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs ring-1 ${
                      forceVideoTranscode
                        ? 'bg-emerald-600 text-white ring-emerald-400'
                        : 'bg-white/5 text-zinc-200 ring-white/15 hover:bg-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Wrench className="h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-bold">Fix Black Video (Mobile H.264)</p>
                        <p className="text-[10px] opacity-80">Converts HEVC/10-bit for all phones</p>
                      </div>
                    </div>
                    {forceVideoTranscode && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                </div>
              )}
            </>
          )}

          {activeMenu === 'display' && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Sound &amp; Brightness</h3>
                <button type="button" onClick={() => setActiveMenu('none')} className="text-xs text-zinc-400">
                  Close
                </button>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-zinc-200">
                    {muted || volume === 0 ? (
                      <VolumeX className="h-3.5 w-3.5 text-zinc-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-[#E50914]" />
                    )}
                    <span>Sound Volume</span>
                  </span>
                  <span className="font-mono text-zinc-300">{muted ? 0 : Math.round(volume * 100)}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyVolume(volume - 0.1)}
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    aria-label="Sound Volume"
                    min={0}
                    max={100}
                    value={muted ? 0 : Math.round(volume * 100)}
                    onChange={(e) => applyVolume(Number(e.target.value) / 100)}
                    className="h-1.5 flex-1 cursor-pointer accent-[#E50914]"
                  />
                  <button
                    type="button"
                    onClick={() => applyVolume(volume + 0.1)}
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-zinc-200">
                    <Sun className="h-3.5 w-3.5 text-amber-400" />
                    <span>Brightness</span>
                  </span>
                  <span className="font-mono text-zinc-300">{Math.round(brightness * 100)}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyBrightness(brightness - 0.1)}
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    aria-label="Brightness"
                    min={30}
                    max={150}
                    value={Math.round(brightness * 100)}
                    onChange={(e) => applyBrightness(Number(e.target.value) / 100)}
                    className="h-1.5 flex-1 cursor-pointer accent-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => applyBrightness(brightness + 0.1)}
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200">Contrast</span>
                  <span className="font-mono text-zinc-300">{Math.round(contrast * 100)}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setContrast((c) => Math.max(0.75, Number((c - 0.05).toFixed(2))))}
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    aria-label="Contrast"
                    min={75}
                    max={135}
                    value={Math.round(contrast * 100)}
                    onChange={(e) => setContrast(Number(e.target.value) / 100)}
                    className="h-1.5 flex-1 cursor-pointer accent-sky-400"
                  />
                  <button
                    type="button"
                    onClick={() => setContrast((c) => Math.min(1.35, Number((c + 0.05).toFixed(2))))}
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs">
                <div>
                  <p className="font-semibold text-zinc-200">Night Eye Comfort</p>
                  <p className="text-[10px] text-zinc-400">Softer warm filter for dark rooms</p>
                </div>
                <button
                  type="button"
                  onClick={() => setNightComfort((v) => !v)}
                  className={`rounded-full px-3 py-1 font-bold transition ${
                    nightComfort ? 'bg-amber-400 text-black' : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {nightComfort ? 'ON' : 'OFF'}
                </button>
              </div>
            </>
          )}

          {activeMenu === 'more' && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">More Options</h3>
                <button type="button" onClick={() => setActiveMenu('none')} className="text-xs text-zinc-400">
                  Close
                </button>
              </div>
              <div className="space-y-1.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    cycleFitMode();
                    setActiveMenu('none');
                  }}
                  className="flex w-full items-center justify-between rounded-lg bg-white/10 px-3 py-2 hover:bg-white/15"
                >
                  <span className="flex items-center gap-2">
                    <Scaling className="h-4 w-4" />
                    <span>Aspect Ratio / Zoom: {FIT_MODE_LABELS[fitMode]}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    seekBy(85, 'right');
                    setActiveMenu('none');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2 hover:bg-white/15"
                >
                  <FastForward className="h-4 w-4" />
                  <span>Skip Intro (+85s)</span>
                </button>
                <a
                  href={rawHttpUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2 hover:bg-white/15"
                >
                  <Download className="h-4 w-4" />
                  <span>Download File</span>
                </a>
                <a
                  href={getVlcUrl(rawHttpUrl)}
                  className="flex w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2 hover:bg-white/15"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open in VLC Player</span>
                </a>
                <a
                  href={getMxPlayerIntentUrl(rawHttpUrl, playback.videoTitle)}
                  className="flex w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2 hover:bg-white/15"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open in MX Player (Android)</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex w-full items-center gap-2 rounded-lg bg-white/10 px-3 py-2 hover:bg-white/15"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  <span>{copied ? 'Link Copied!' : 'Copy Direct Stream Link'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Netflix-Style Clean Bottom Controls */}
      {!locked && !videoError && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-3 pt-10 pb-3 sm:px-6 sm:pb-4 transition-opacity duration-300 ${
            showControls || activeMenu !== 'none' ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Seek Bar + Buffered Ahead */}
          <div className="mb-2.5 flex items-center gap-2.5 sm:gap-3">
            <span className="w-11 sm:w-12 text-right text-[11px] sm:text-xs font-mono text-zinc-200">
              {formatDuration(effectiveCurrentTime)}
            </span>

            <div
              className="relative flex-1 h-5 flex items-center group/seek cursor-pointer"
              onMouseMove={(e) => {
                if (!effectiveDuration) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                setHoverSeek({ pct: pct * 100, time: pct * effectiveDuration });
              }}
              onMouseLeave={() => setHoverSeek(null)}
            >
              {hoverSeek && (
                <div
                  className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded bg-black/90 px-2 py-0.5 text-[11px] font-mono font-bold text-white ring-1 ring-white/20"
                  style={{ left: `${hoverSeek.pct}%` }}
                >
                  {formatDuration(hoverSeek.time)}
                </div>
              )}

              <div className="relative h-1.5 group-hover/seek:h-2 w-full rounded-full bg-white/20 transition-all overflow-hidden">
                <div className="absolute inset-y-0 left-0 bg-white/40" style={{ width: `${bufferedPct}%` }} />
                <div className="absolute inset-y-0 left-0 bg-[#E50914]" style={{ width: `${playedPct}%` }} />
              </div>

              <input
                type="range"
                aria-label="Seek"
                min={0}
                max={effectiveDuration || 100}
                value={effectiveCurrentTime}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="absolute inset-0 w-full opacity-0 cursor-pointer"
              />
            </div>

            <span className="w-11 sm:w-12 text-[11px] sm:text-xs font-mono text-zinc-400">
              {formatDuration(effectiveDuration)}
            </span>
          </div>

          {/* Minimal Netflix Bottom Bar (evenly spaced, zero clutter on mobile) */}
          <div className="flex items-center justify-between sm:justify-between gap-0.5 sm:gap-1">
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => {
                const s = Number(e.target.value);
                setSpeed(s);
                if (videoRef.current) videoRef.current.playbackRate = s;
              }}
              className="rounded-lg bg-transparent px-1 sm:px-2 py-1.5 text-[11px] sm:text-xs font-semibold text-zinc-200 hover:bg-white/10 focus:outline-none"
            >
              {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5].map((r) => (
                <option key={r} value={r} className="bg-zinc-900">
                  {r}x
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setActiveMenu((m) => (m === 'quality' ? 'none' : 'quality'))}
              className={`flex items-center gap-1 rounded-lg px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition ${
                activeMenu === 'quality' || streamQuality !== 'orig' || forceVideoTranscode
                  ? 'text-[#E50914]'
                  : 'text-zinc-200 hover:bg-white/10'
              }`}
            >
              <Gauge className="h-4 w-4 shrink-0" />
              <span>{forceVideoTranscode && streamQuality === 'orig' ? 'H.264' : QUALITY_LABELS[streamQuality]}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveMenu((m) => (m === 'audio' ? 'none' : 'audio'))}
              className={`flex items-center gap-1 rounded-lg px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition ${
                activeMenu === 'audio' ? 'text-[#E50914]' : 'text-zinc-200 hover:bg-white/10'
              }`}
            >
              <Languages className="h-4 w-4 shrink-0" />
              <span>Audio{probedAudioTracks.length > 1 ? ` (${probedAudioTracks.length})` : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveMenu((m) => (m === 'subtitles' ? 'none' : 'subtitles'))}
              className={`flex items-center gap-1 rounded-lg px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition ${
                activeMenu === 'subtitles' || activeSubId !== 'off' ? 'text-[#E50914]' : 'text-zinc-200 hover:bg-white/10'
              }`}
            >
              <Subtitles className="h-4 w-4 shrink-0" />
              <span className="sm:hidden">CC</span>
              <span className="hidden sm:inline">Subtitles</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveMenu((m) => (m === 'display' ? 'none' : 'display'))}
              className={`flex items-center gap-1 rounded-lg px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition ${
                activeMenu === 'display' || brightness !== 1 ? 'text-amber-400' : 'text-zinc-200 hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Sound &amp; Light</span>
            </button>

            {nextEpisodeInfo && (
              <button
                type="button"
                onClick={handlePlayNext}
                className="flex items-center gap-1 rounded-lg bg-[#E50914] px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-white hover:bg-red-700"
              >
                <SkipForward className="h-3.5 w-3.5 shrink-0" />
                <span>Next</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
