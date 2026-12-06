import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Globe,
  HardDrive,
  Info,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes, getDetectedLocalBridge, getEffectiveApiBase, isHttpsOrigin } from '../lib/catalog';
import { getStorageStats } from '../lib/storage';
import type { StorageStats, UserSettings } from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: UserSettings;
  catalogGeneratedAt?: string;
  totalCatalogCount: number;
  onClose: () => void;
  onUpdateSettings: (next: UserSettings) => void;
  onClearAllCache: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  catalogGeneratedAt,
  totalCatalogCount,
  onClose,
  onUpdateSettings,
  onClearAllCache,
}) => {
  const [stats, setStats] = useState<StorageStats>(() => getStorageStats());
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedToast, setClearedToast] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [copiedLabel, setCopiedLabel] = useState('');

  useEffect(() => {
    if (open) {
      setStats(getStorageStats());
      setConfirmClear(false);
      setClearedToast(false);
      const apiBase = getEffectiveApiBase(settings.customProxyUrl);
      if (apiBase !== null) {
        fetch(`${apiBase}/api/network-info`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { ok?: boolean; lanIps?: string[] } | null) => {
            if (d?.ok && Array.isArray(d.lanIps)) {
              setLanIps(d.lanIps);
            }
          })
          .catch(() => {});
      }
    }
  }, [open, settings.customProxyUrl]);

  const copyText = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedLabel(key);
    window.setTimeout(() => setCopiedLabel(''), 1800);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearAllCache();
      setStats(getStorageStats());
      setConfirmClear(false);
      setClearedToast(true);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="custom-scroll relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#141419] p-5 sm:p-6 text-white ring-1 ring-white/15 shadow-2xl space-y-6"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-white">Settings &amp; Local Cache</h2>
            <p className="text-xs text-zinc-400">
              Zero database — all watch history &amp; bookmarks stay inside your browser.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Browser Cache Breakdown */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Local Browser Storage
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
              <div className="flex items-center gap-1.5 text-zinc-400 text-xs">
                <Clock className="h-3.5 w-3.5 text-[#E50914]" />
                <span>History</span>
              </div>
              <p className="mt-1 text-lg font-bold text-white">{stats.historyCount}</p>
            </div>
            <div className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
              <div className="flex items-center gap-1.5 text-zinc-400 text-xs">
                <Bookmark className="h-3.5 w-3.5 text-amber-400" />
                <span>My List</span>
              </div>
              <p className="mt-1 text-lg font-bold text-white">{stats.myListCount}</p>
            </div>
            <div className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
              <div className="flex items-center gap-1.5 text-zinc-400 text-xs">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>Watched</span>
              </div>
              <p className="mt-1 text-lg font-bold text-white">{stats.watchedCount}</p>
            </div>
            <div className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
              <div className="flex items-center gap-1.5 text-zinc-400 text-xs">
                <HardDrive className="h-3.5 w-3.5 text-sky-400" />
                <span>Cache Size</span>
              </div>
              <p className="mt-1 text-lg font-bold text-white">{formatBytes(stats.totalBytes)}</p>
            </div>
          </div>
        </div>

        {/* Playback Preferences */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Playback Preferences
          </h3>

          <label className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-white">Resume from last position</p>
              <p className="text-xs text-zinc-400">Jump back to where you paused movies or episodes.</p>
            </div>
            <input
              type="checkbox"
              checked={settings.resumePlayback}
              onChange={(e) => onUpdateSettings({ ...settings, resumePlayback: e.target.checked })}
              className="h-4 w-4 accent-[#E50914]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-white">Auto-play next episode</p>
              <p className="text-xs text-zinc-400">Automatically start the next episode when one ends.</p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoPlayNext}
              onChange={(e) => onUpdateSettings({ ...settings, autoPlayNext: e.target.checked })}
              className="h-4 w-4 accent-[#E50914]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-white">Show watched checkmarks</p>
              <p className="text-xs text-zinc-400">Display green check badges on completed titles.</p>
            </div>
            <input
              type="checkbox"
              checked={settings.showWatchedBadge}
              onChange={(e) => onUpdateSettings({ ...settings, showWatchedBadge: e.target.checked })}
              className="h-4 w-4 accent-[#E50914]"
            />
          </label>
        </div>

        {/* Network / Tunnel Proxy Configuration */}
        <div className="space-y-3 rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#E50914]" />
            <h3 className="text-sm font-bold text-white">Remote / HTTPS Tunnel Proxy (Optional)</h3>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            <code className="text-zinc-200">172.16.50.x</code> একটি প্রাইভেট লোকাল ISP সার্ভার। বাসার বাইরে বা <code className="text-zinc-200">https://masrur-siam.github.io/DhakaFlix/</code> থেকে ব্রাউজার সেটিংস না বদলেই সব MKV ও Dual-Audio দেখতে চাইলে <code className="text-zinc-200">npm run proxy</code> + Cloudflare Tunnel চালিয়ে সেই HTTPS লিংকটি নিচে দিন:
          </p>

          <input
            type="url"
            value={settings.customProxyUrl}
            onChange={(e) => onUpdateSettings({ ...settings, customProxyUrl: e.target.value })}
            placeholder="https://your-tunnel.trycloudflare.com"
            className="w-full rounded-lg bg-zinc-900 px-3 py-2 text-xs sm:text-sm text-white placeholder-zinc-500 ring-1 ring-white/15 focus:outline-none focus:ring-[#E50914]"
          />

          {settings.customProxyUrl.trim() && typeof window !== 'undefined' && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-500/10 p-2.5 ring-1 ring-emerald-500/30 text-[11px] text-emerald-200">
              <div className="min-w-0">
                <p className="font-semibold text-emerald-300">1-Tap Mobile Share Link</p>
                <p className="truncate text-emerald-100/80">
                  {`${window.location.origin}${window.location.pathname}?proxy=${encodeURIComponent(settings.customProxyUrl.trim().replace(/\/$/, ''))}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    `${window.location.origin}${window.location.pathname}?proxy=${encodeURIComponent(settings.customProxyUrl.trim().replace(/\/$/, ''))}`,
                    'mobile-share'
                  )
                }
                className="flex shrink-0 items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1.5 font-bold text-black hover:bg-emerald-400"
              >
                {copiedLabel === 'mobile-share' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedLabel === 'mobile-share' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}

          {lanIps.length > 0 && (
            <div className="space-y-1.5 rounded-lg bg-white/[0.04] p-2.5 ring-1 ring-white/10 text-[11px]">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <Smartphone className="h-3.5 w-3.5 text-[#E50914]" />
                <span>Mobile Same Wi-Fi Links (Zero Blocking):</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {lanIps.map((ip) => {
                  const mobileUrl = `http://${ip}:5173/`;
                  return (
                    <button
                      key={ip}
                      type="button"
                      onClick={() => copyText(mobileUrl, ip)}
                      className="flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 font-mono text-white hover:bg-white/20"
                    >
                      <span>{mobileUrl}</span>
                      {copiedLabel === ip ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3 text-zinc-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!isHttpsOrigin() && (
            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-zinc-200">Use Local Dev Proxy (/proxy)</p>
                <p className="text-[11px] text-zinc-400">
                  Enables automatic FTP .srt/.vtt subtitle loading while running locally.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.useLocalProxy}
                onChange={(e) => onUpdateSettings({ ...settings, useLocalProxy: e.target.checked })}
                className="h-4 w-4 accent-[#E50914]"
              />
            </label>
          )}
        </div>

        {/* Catalog & GitHub Pages HTTPS Info */}
        <div className="rounded-xl bg-sky-500/10 p-3.5 ring-1 ring-sky-500/25 space-y-1.5 text-xs text-sky-100">
          <div className="flex items-center gap-2 font-semibold text-sky-300">
            <Info className="h-4 w-4 shrink-0" />
            <span>FTP Catalog Info ({totalCatalogCount.toLocaleString()} titles)</span>
          </div>
          <p className="text-sky-100/80 leading-relaxed">
            Connected to DhakaFlix servers (<code className="text-sky-200">172.16.50.7 / .10 / .12 / .14</code>).
            {catalogGeneratedAt && <> Last indexed: {new Date(catalogGeneratedAt).toLocaleString()}.</>}
          </p>
          {isHttpsOrigin() && !settings.customProxyUrl && (
            getDetectedLocalBridge() ? (
              <p className="text-emerald-300 leading-relaxed">
                PC Auto-Bridge কানেক্টেড (<code className="text-emerald-200">{getDetectedLocalBridge()}</code>) — ব্রাউজার সেটিংস ছাড়াই সব MKV, Dual Audio ও Subtitle কাজ করবে।
              </p>
            ) : (
              <p className="text-amber-300 leading-relaxed">
                আপনি GitHub Pages HTTPS-এ আছেন। কোনো ব্রাউজার সেটিংস না বদলেই চালাতে পিসিতে <code className="text-amber-100">Start-DhakaFlix.bat</code> অথবা <code className="text-amber-100">npm run proxy</code> চালু রাখুন (অটো-কানেক্ট হবে), অথবা Remote Tunnel URL দিন।
              </p>
            )
          )}
        </div>

        {/* Permanent Clear All Cache */}
        <div className="rounded-xl border border-red-500/30 bg-red-500/[0.07] p-4 space-y-3">
          <div className="flex items-start gap-3">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div>
              <h3 className="text-sm font-bold text-red-200">Clear All Cache &amp; Browser Data</h3>
              <p className="mt-0.5 text-xs text-red-200/75">
                Permanently deletes all watch history, resume timestamps, My List bookmarks, watched markers,
                custom proxy settings, and browser storage caches on this device. This cannot be undone.
              </p>
            </div>
          </div>

          {clearedToast && (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>All browser cache, history, bookmarks, and settings have been permanently cleared!</span>
            </div>
          )}

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 active:scale-[0.99]"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Cache Permanently</span>
            </button>
          ) : (
            <div className="space-y-2 rounded-lg bg-black/40 p-3 ring-1 ring-red-500/40">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Are you sure? Every watched item and bookmark will be erased forever.</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={handleConfirmClear}
                  className="flex-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {clearing ? 'Clearing...' : 'Yes, Delete Everything'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="flex-1 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/20"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
