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
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scaling,
  SkipForward,
  SlidersHorizontal,
  Subtitles,
  Sun,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {
  buildMediaUrl,
  cleanEpisodeName,
  extractAudioHints,
  formatDuration,
  getMxPlayerIntentUrl,
  getRawFolderName,
  getVlcUrl,
  isHttpsOrigin,
  prefetchProbeMedia,
  type ProbeAudioTrack,
  type ProbeSubTrack,
} from '../lib/catalog';
import { getHistoryForItem } from '../lib/storage';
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
type FitMode = 'contain' | 'cover';

const UNSUPPORTED_BROWSER_AUDIO = new Set(['ac3', 'eac3', 'dts', 'truehd', 'mlp', 'dca']);
const UNSUPPORTED_BROWSER_VIDEO = new Set(['mpeg4', 'msmpeg4v3', 'wmv3', 'vc1']);

const QUALITY_LABELS: Record<StreamQuality, string> = {
  orig: 'Original',
  '720': '720p Fast',
  '480': '480p Smooth',
  '360': '360p Saver',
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
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const markedRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);
  const lockHintTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const seekBadgeTimerRef = useRef<number | null>(null);
  const subAbortRef = useRef<AbortController | null>(null);
  const embeddedSubCacheRef = useRef<Map<number, SubtitleCue[]>>(new Map());
  const userToggledSubRef = useRef(false);
  const activeSubIdRef = useRef('off');
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' }>({ time: 0, side: 'left' });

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
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [brightness, setBrightness] = useState(1);
  const [rawCurrentTime, setRawCurrentTime] = useState(0);
  const [rawDuration, setRawDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [videoError, setVideoError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [fitMode, setFitMode] = useState<FitMode>('contain');
  const [hoverSeek, setHoverSeek] = useState<{ pct: number; time: number } | null>(null);

  // Remux, Quality & Probe State
  const [streamMode, setStreamMode] = useState<'direct' | 'remux'>('direct');
  const [streamQuality, setStreamQuality] = useState<StreamQuality>('orig');
  const [streamOffset, setStreamOffset] = useState(0);
  const [remuxNonce, setRemuxNonce] = useState(0);
  const [forceVideoTranscode, setForceVideoTranscode] = useState(false);
  const [selectedAudioIdx, setSelectedAudioIdx] = useState(0);
  const [probing, setProbing] = useState(false);
  const [probeAvailable, setProbeAvailable] = useState(false);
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
  const [activeMenu, setActiveMenu] = useState<'none' | 'audio' | 'subtitles' | 'quality' | 'display'>('none');
  const [externalSubTracks, setExternalSubTracks] = useState<LoadedSubTrack[]>([]);
  const [embeddedSubCues, setEmbeddedSubCues] = useState<SubtitleCue[]>([]);
  const [activeSubId, setActiveSubId] = useState<string>('off');
  activeSubIdRef.current = activeSubId;
  const [loadingSubStream, setLoadingSubStream] = useState(false);
  const [subOffset, setSubOffset] = useState(0);
  const [posterFailed, setPosterFailed] = useState(false);

  const resolvedRelPath = useMemo(() => {
    if (!playback) return '';
    if (playback.videoPath.startsWith('/')) return playback.videoPath;
    const cleanDir = playback.item.d.endsWith('/') ? playback.item.d : `${playback.item.d}/`;
    return `${cleanDir}${playback.videoPath}`;
  }, [playback]);

  const directStreamUrl = playback
    ? buildMediaUrl(playback.item.s, playback.videoPath, servers, playback.item.d)
    : '';

  const posterUrl = playback
    ? buildMediaUrl(playback.item.s, playback.item.p, servers, playback.item.d)
    : '';

  const apiBase = useMemo(() => {
    const custom = settings.customProxyUrl.trim().replace(/\/$/, '');
    if (custom) return custom;
    if (typeof window !== 'undefined' && !isHttpsOrigin()) return '';
    return null;
  }, [settings.customProxyUrl]);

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
    return externalSubTracks.find((s) => s.id === activeSubId)?.cues || [];
  }, [activeSubId, embeddedSubCues, externalSubTracks]);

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
    setEmbeddedSubCues([]);
    setActiveSubId('off');
    setLoadingSubStream(false);
    setSubOffset(0);
    setLocked(false);
    setProbeAvailable(false);

    if (!playback || apiBase === null) return;

    let cancelled = false;
    setProbing(true);
    prefetchProbeMedia(apiBase, playback.item.s, resolvedRelPath)
      .then((data) => {
        if (cancelled || !data?.ok) return;
        setProbeAvailable(true);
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
        const needsRemux =
          (firstTrack && UNSUPPORTED_BROWSER_AUDIO.has(firstTrack.codec.toLowerCase())) ||
          UNSUPPORTED_BROWSER_VIDEO.has((data.videoCodec || '').toLowerCase());

        if (needsRemux) {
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
          setStreamOffset(resumeSec);
          setStreamMode('remux');
          setRemuxNonce((n) => n + 1);
        }

        // Auto-select best Full Bengali/English embedded subtitle if user hasn't explicitly toggled CC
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
      subAbortRef.current?.abort();
    };
  }, [directStreamUrl]);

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
    [locked, effectiveDuration, streamMode, streamOffset, activeSubId, startEmbeddedSubtitleStream]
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

  const handleClose = useCallback(() => {
    subAbortRef.current?.abort();
    persistNow();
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
  }, [playback, locked, activeMenu, togglePlay, seekBy, handleClose, volume]);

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

  const switchStream = (nextAudioIdx: number, nextQuality: StreamQuality) => {
    const curPos = Math.max(0, Math.floor(effectiveCurrentTime));
    setSelectedAudioIdx(nextAudioIdx);
    setStreamQuality(nextQuality);
    setStreamOffset(curPos);
    setRawCurrentTime(0);
    setBufferedEnd(0);
    setBuffering(true);
    setSlowStall(false);
    setVideoError('');
    if (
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

  const handleSelectSubtitle = (id: string) => {
    userToggledSubRef.current = true;
    setActiveSubId(id);
    if (id.startsWith('emb:')) {
      const subIdx = parseInt(id.slice(4), 10);
      if (!Number.isNaN(subIdx)) {
        startEmbeddedSubtitleStream(subIdx, effectiveCurrentTime);
      }
    } else {
      subAbortRef.current?.abort();
      setLoadingSubStream(false);
    }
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
    vid.play().catch(() => {});
  };

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    setRawCurrentTime(vid.currentTime);
    updateBufferedProgress();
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
    navigator.clipboard?.writeText(directStreamUrl).catch(() => {});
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
    if (e.touches.length !== 1) return;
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
    if (locked || !touchStateRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const st = touchStateRef.current;
    const dx = t.clientX - st.startX;
    const dy = t.clientY - st.startY;
    const rect = e.currentTarget.getBoundingClientRect();

    if (st.mode === 'none') {
      if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        st.mode = 'seek';
      } else {
        const isLeft = st.startX - rect.left < rect.width / 2;
        st.mode = isLeft ? 'brightness' : 'volume';
      }
    }

    if (st.mode === 'seek') {
      const secondsPerPixel = Math.max(0.18, (effectiveDuration || 1200) / Math.max(rect.width * 3.5, 600));
      const delta = Math.round(dx * secondsPerPixel);
      const target = Math.min(effectiveDuration || Infinity, Math.max(0, st.startTime + delta));
      st.targetTime = target;
      setGestureHud({ type: 'seek', delta: target - st.startTime, target });
    } else if (st.mode === 'volume') {
      const nextVol = Math.min(1, Math.max(0, st.startVol - dy / Math.max(rect.height * 0.65, 180)));
      applyVolume(nextVol);
      setGestureHud({ type: 'volume', value: Math.round(nextVol * 100) });
    } else if (st.mode === 'brightness') {
      const nextBright = Math.min(
        1.5,
        Math.max(0.3, st.startBright - dy / Math.max(rect.height * 0.65, 180))
      );
      applyBrightness(nextBright);
      setGestureHud({ type: 'brightness', value: Math.round(nextBright * 100) });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (locked) return;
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
    const side: 'left' | 'right' = changed.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    const now = Date.now();
    if (now - lastTapRef.current.time < 280 && lastTapRef.current.side === side) {
      lastTapRef.current = { time: 0, side };
      seekBy(side === 'left' ? -10 : 10, side);
    } else {
      lastTapRef.current = { time: now, side };
      bumpControls();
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
      onMouseMove={bumpControls}
      className="fixed inset-0 z-[60] flex flex-col bg-black text-white select-none"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".srt,.vtt,.txt"
        onChange={handleSubtitleFileUpload}
        className="hidden"
      />

      {/* Top Bar */}
      {!locked && (
        <div
          className={`absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/90 via-black/55 to-transparent px-3 py-3 sm:px-6 sm:py-4 transition-opacity duration-300 ${
            showControls || videoError || activeMenu !== 'none'
              ? 'opacity-100'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={handleClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm sm:text-base font-bold text-white">{playback.item.t}</h2>
                {streamMode === 'remux' && (
                  <span className="shrink-0 rounded bg-[#E50914]/90 px-1.5 py-0.5 text-[10px] font-bold">
                    {probedAudioTracks[selectedAudioIdx]?.language?.toUpperCase() || `TRK ${selectedAudioIdx + 1}`}
                    {streamQuality !== 'orig' ? ` • ${streamQuality}p` : ''}
                  </span>
                )}
              </div>
              {playback.item.k === 'series' && (
                <p className="truncate text-xs text-zinc-300">
                  {playback.seasonName} • {playback.videoTitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <a
              href={directStreamUrl}
              download
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download</span>
            </a>
            <a
              href={getVlcUrl(directStreamUrl)}
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">VLC</span>
            </a>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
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
        className="relative flex flex-1 items-center justify-center bg-black overflow-hidden touch-none"
      >
        <video
          key={`${streamMode}-${streamQuality}-${remuxNonce}`}
          ref={videoRef}
          src={activeVideoSrc}
          preload="auto"
          autoPlay
          playsInline
          style={{ filter: brightness !== 1 ? `brightness(${brightness})` : undefined }}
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
            if (streamMode === 'direct' && probeAvailable) {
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
              isHttpsOrigin() && !settings.customProxyUrl
                ? 'HTTPS ব্রাউজার নিরাপত্তা নিয়মে HTTP স্ট্রিম ব্লক হয়েছে অথবা MKV কোডেক ব্রাউজারে সাপোর্ট করছে না।'
                : 'ব্রাউজারে এই ভিডিও ফাইলটি সরাসরি চালানো যায়নি (HEVC/MKV কোডেক অথবা FTP সার্ভার অপ্রাপ্য হতে পারে)।'
            );
          }}
          className={`h-full w-full pointer-events-none ${
            fitMode === 'cover' ? 'object-cover' : 'object-contain'
          }`}
        />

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

        {/* Center Play Overlay when paused & not buffering */}
        {!playing && !buffering && !videoError && !locked && !gestureHud && (
          <button
            type="button"
            aria-label="Play video"
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            className="absolute z-20 flex h-16 w-16 items-center justify-center rounded-full bg-[#E50914]/90 text-white shadow-2xl ring-2 ring-white/30 transition hover:scale-110 active:scale-95"
          >
            <Play className="ml-1 h-7 w-7 fill-current" />
          </button>
        )}

        {/* Borderless, Transparent-Background Subtitles (Pure Crisp Text Only) */}
        {activeCue && !videoError && (
          <div
            className={`pointer-events-none absolute inset-x-4 z-20 flex justify-center text-center transition-all ${
              showControls && !locked ? 'bottom-28 sm:bottom-32' : 'bottom-6 sm:bottom-10'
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
                  {isHttpsOrigin() && !settings.customProxyUrl && (
                    <p className="mt-2 text-xs text-zinc-400">
                      বিকল্প: নিচের <strong>Play in Direct Tab</strong> বাটনে ক্লিক করুন অথবা Settings → Custom Proxy/Tunnel URL সেট করুন।
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                <a
                  href={directStreamUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg bg-[#E50914] px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Play in Direct Tab</span>
                </a>
                <a
                  href={getVlcUrl(directStreamUrl)}
                  className="flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open in VLC Player</span>
                </a>
                <a
                  href={getMxPlayerIntentUrl(directStreamUrl, playback.videoTitle)}
                  className="flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>MX Player (Android)</span>
                </a>
                <a
                  href={directStreamUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg bg-white text-black px-4 py-2.5 text-sm font-bold hover:bg-zinc-200"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Video</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="sm:col-span-2 flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
                >
                  <Copy className="h-4 w-4" />
                  <span>{copied ? 'Copied URL!' : 'Copy Stream URL'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Popover Menus: Audio, Subtitles, Quality, Sound & Brightness */}
      {!locked && activeMenu !== 'none' && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-28 right-3 sm:right-6 z-40 w-72 sm:w-80 rounded-2xl bg-[#181820]/95 p-4 text-white ring-1 ring-white/20 backdrop-blur-xl shadow-2xl space-y-3"
        >
          {activeMenu === 'audio' && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Audio &amp; Language</h3>
                <button
                  type="button"
                  onClick={() => setActiveMenu('none')}
                  className="text-xs text-zinc-400 hover:text-white"
                >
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
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        tr.enabled ? 'bg-[#E50914] text-white' : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      <span>
                        {tr.label} {tr.language ? `(${tr.language})` : ''}
                      </span>
                      {tr.enabled && <Check className="h-3.5 w-3.5" />}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-2 rounded-xl bg-white/[0.05] p-3 text-xs text-zinc-300">
                  <p className="font-semibold text-white">
                    {audioHints.length > 0 ? `Detected: ${audioHints.join(', ')}` : 'Default Audio Track'}
                  </p>
                  <p className="text-zinc-400 leading-relaxed">
                    {apiBase === null
                      ? 'Vercel HTTPS-এ ব্রাউজার থেকেই MKV ডুয়াল-অডিও বদলাতে Settings-এ Proxy/Tunnel URL দিন, অথবা নিচের VLC/MX Player-এ খুলুন।'
                      : 'এই ফাইলে একটিই অডিও ট্র্যাক পাওয়া গেছে।'}
                  </p>
                  <div className="flex gap-2 pt-1">
                    <a
                      href={getVlcUrl(directStreamUrl)}
                      className="flex-1 rounded-lg bg-[#E50914] py-1.5 text-center font-bold text-white"
                    >
                      Open in VLC
                    </a>
                    <a
                      href={getMxPlayerIntentUrl(directStreamUrl, playback.videoTitle)}
                      className="flex-1 rounded-lg bg-white/10 py-1.5 text-center font-semibold text-white"
                    >
                      MX Player
                    </a>
                  </div>
                </div>
              )}
            </>
          )}

          {activeMenu === 'subtitles' && (
            <>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold">Subtitles (CC)</h3>
                  {loadingSubStream && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E50914]" />}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMenu('none')}
                  className="text-xs text-zinc-400 hover:text-white"
                >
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
                        activeSubId === id ? 'bg-[#E50914] text-white' : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      <span className="truncate">{sub.label}</span>
                      {activeSubId === id && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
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
                      className="rounded bg-white/10 px-2 py-0.5 font-semibold hover:bg-white/20"
                    >
                      -0.5s
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubOffset(0)}
                      className="rounded bg-white/10 px-2 py-0.5 font-semibold hover:bg-white/20"
                    >
                      0s
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubOffset((v) => Number((v + 0.5).toFixed(1)))}
                      className="rounded bg-white/10 px-2 py-0.5 font-semibold hover:bg-white/20"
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
                <h3 className="text-sm font-bold">Stream Quality / Wi-Fi Mode</h3>
                <button
                  type="button"
                  onClick={() => setActiveMenu('none')}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              {apiBase === null ? (
                <p className="text-xs text-zinc-400 leading-relaxed">
                  লো-স্পিড Wi-Fi অ্যাডাপ্টিভ কোয়ালিটি (`720p / 480p / 360p`) ব্যবহার করতে লোকাল ডেভ সার্ভার বা Settings-এ Proxy/Tunnel চালু করুন।
                </p>
              ) : (
                <div className="space-y-1.5">
                  {(
                    [
                      { id: 'orig', label: 'Original Quality', desc: 'Zero transcode, full resolution' },
                      { id: '720', label: '720p Fast', desc: 'Up to 1.6 Mbps • Smooth HD' },
                      { id: '480', label: '480p Smooth', desc: 'Up to 850 Kbps • Low Wi-Fi' },
                      { id: '360', label: '360p Data Saver', desc: 'Up to 450 Kbps • Very Slow Net' },
                    ] as const
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => switchStream(selectedAudioIdx, q.id)}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                        streamQuality === q.id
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
                </div>
              )}
            </>
          )}

          {activeMenu === 'display' && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Sound &amp; Brightness</h3>
                <button
                  type="button"
                  onClick={() => setActiveMenu('none')}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Close
                </button>
              </div>

              {/* Sound Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-zinc-200">
                    <Volume2 className="h-3.5 w-3.5 text-[#E50914]" />
                    <span>Sound Volume</span>
                  </span>
                  <span className="font-mono text-zinc-300">{muted ? 0 : Math.round(volume * 100)}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyVolume(volume - 0.1)}
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20"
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
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Brightness Slider */}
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
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20"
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
                    className="rounded bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20"
                  >
                    +
                  </button>
                </div>
                {brightness !== 1 && (
                  <button
                    type="button"
                    onClick={() => applyBrightness(1)}
                    className="text-[11px] font-semibold text-zinc-400 hover:text-white"
                  >
                    Reset Brightness to 100%
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Bottom Controls with YouTube-style Buffered Ahead Progress Bar */}
      {!locked && !videoError && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/80 to-transparent px-3 pt-10 pb-4 sm:px-6 transition-opacity duration-300 ${
            showControls || activeMenu !== 'none' ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* YouTube-style Seek & Buffer Bar */}
          <div className="mb-3 flex items-center gap-2.5 sm:gap-3">
            <span className="w-12 text-right text-xs font-mono text-zinc-200">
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
                <div
                  className="absolute inset-y-0 left-0 bg-white/40 transition-all"
                  style={{ width: `${bufferedPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-[#E50914]"
                  style={{ width: `${playedPct}%` }}
                />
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

            <span className="w-12 text-xs font-mono text-zinc-400">{formatDuration(effectiveDuration)}</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Left Transport + Inline Sound Slider */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                aria-label={playing ? 'Pause' : 'Play'}
                onClick={togglePlay}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-black hover:bg-zinc-200"
              >
                {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
              </button>

              <button
                type="button"
                title="Rewind 10s"
                onClick={() => seekBy(-10, 'left')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                title="Forward 10s"
                onClick={() => seekBy(10, 'right')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <RotateCw className="h-4 w-4" />
              </button>

              <button
                type="button"
                title="Skip Intro (+85s)"
                onClick={() => seekBy(85, 'right')}
                className="hidden sm:flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 ring-1 ring-white/15 hover:bg-white/20"
              >
                <FastForward className="h-3.5 w-3.5" />
                <span>+85s</span>
              </button>

              {/* Sound Mute + Desktop Inline Volume Slider */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  onClick={() => {
                    if (!videoRef.current) return;
                    const nextMuted = !videoRef.current.muted;
                    videoRef.current.muted = nextMuted;
                    setMuted(nextMuted);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                >
                  {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={100}
                  value={muted ? 0 : Math.round(volume * 100)}
                  onChange={(e) => applyVolume(Number(e.target.value) / 100)}
                  className="hidden md:block w-20 h-1.5 cursor-pointer accent-[#E50914]"
                />
              </div>

              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(e) => {
                  const s = Number(e.target.value);
                  setSpeed(s);
                  if (videoRef.current) videoRef.current.playbackRate = s;
                }}
                className="rounded-md bg-white/10 px-2 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 focus:outline-none"
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                  <option key={r} value={r} className="bg-zinc-900">
                    {r}x
                  </option>
                ))}
              </select>
            </div>

            {/* Right Feature Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                title="Sound & Brightness"
                onClick={() => setActiveMenu((m) => (m === 'display' ? 'none' : 'display'))}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 transition ${
                  activeMenu === 'display' || brightness !== 1
                    ? 'bg-amber-500 text-black ring-amber-400'
                    : 'bg-white/10 text-white ring-white/15 hover:bg-white/20'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sound / Light</span>
              </button>

              <button
                type="button"
                title="Quality / Slow Wi-Fi Mode"
                onClick={() => setActiveMenu((m) => (m === 'quality' ? 'none' : 'quality'))}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 transition ${
                  activeMenu === 'quality' || streamQuality !== 'orig'
                    ? 'bg-[#E50914] text-white ring-[#E50914]'
                    : 'bg-white/10 text-white ring-white/15 hover:bg-white/20'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{QUALITY_LABELS[streamQuality]}</span>
              </button>

              <button
                type="button"
                title="Language & Audio"
                onClick={() => setActiveMenu((m) => (m === 'audio' ? 'none' : 'audio'))}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 transition ${
                  activeMenu === 'audio' || probedAudioTracks.length > 1
                    ? 'bg-[#E50914] text-white ring-[#E50914]'
                    : 'bg-white/10 text-white ring-white/15 hover:bg-white/20'
                }`}
              >
                <Languages className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {probedAudioTracks.length > 1 ? `Audio (${probedAudioTracks.length})` : 'Audio'}
                </span>
              </button>

              <button
                type="button"
                title="Subtitles (CC)"
                onClick={() => setActiveMenu((m) => (m === 'subtitles' ? 'none' : 'subtitles'))}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 transition ${
                  activeMenu === 'subtitles' || activeSubId !== 'off'
                    ? 'bg-[#E50914] text-white ring-[#E50914]'
                    : 'bg-white/10 text-white ring-white/15 hover:bg-white/20'
                }`}
              >
                <Subtitles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {probedSubTracks.length > 0 ? `CC (${probedSubTracks.length})` : 'CC'}
                </span>
              </button>

              <button
                type="button"
                title={fitMode === 'contain' ? 'Stretch Fit' : 'Original Fit'}
                onClick={() => setFitMode((f) => (f === 'contain' ? 'cover' : 'contain'))}
                className={`flex h-8 w-8 items-center justify-center rounded-lg ring-1 transition ${
                  fitMode === 'cover'
                    ? 'bg-[#E50914] text-white ring-[#E50914]'
                    : 'bg-white/10 text-white ring-white/15 hover:bg-white/20'
                }`}
              >
                <Scaling className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                title="Lock screen"
                onClick={() => {
                  setLocked(true);
                  setActiveMenu('none');
                  setShowControls(false);
                  setShowLockButton(true);
                  if (lockHintTimerRef.current) window.clearTimeout(lockHintTimerRef.current);
                  lockHintTimerRef.current = window.setTimeout(() => setShowLockButton(false), 2400);
                }}
                className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 hover:bg-white/20"
              >
                <Lock className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Lock</span>
              </button>

              {nextEpisodeInfo && (
                <button
                  type="button"
                  onClick={handlePlayNext}
                  className="flex items-center gap-1.5 rounded-lg bg-[#E50914] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Next</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
