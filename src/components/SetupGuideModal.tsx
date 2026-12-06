import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Github,
  Laptop,
  RefreshCw,
  Smartphone,
  Tv,
  X,
} from 'lucide-react';
import { GITHUB_PAGES_URL, GITHUB_REPO_URL } from '../lib/catalog';

interface SetupGuideModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}

type GuideTab = 'pc' | 'tv' | 'mobile' | 'autosync';

export const SetupGuideModal: React.FC<SetupGuideModalProps> = ({
  open,
  onClose,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<GuideTab>('pc');
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(''), 1800);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="custom-scroll max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-[#14141b] p-5 sm:p-6 text-white ring-1 ring-white/15 shadow-2xl space-y-5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E50914]/15 text-[#E50914] ring-1 ring-[#E50914]/30">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold">DhakaFlix Easy Setup Guide</h2>
              <p className="text-xs text-zinc-400">
                PC, Smart TV, Mobile &amp; Auto-Update guide for {GITHUB_PAGES_URL}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close setup guide"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-zinc-300 hover:bg-white hover:text-black"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Site + GitHub Repo Banner */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E50914]/35 bg-[#E50914]/10 p-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-red-300">Live Site Link</p>
              <p className="truncate text-xs font-semibold text-white">{GITHUB_PAGES_URL}</p>
            </div>
            <button
              type="button"
              onClick={() => copy(GITHUB_PAGES_URL, 'pages')}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-[#E50914] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700"
            >
              {copiedKey === 'pages' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'pages' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/[0.04] p-3">
            <div className="flex items-center gap-2 min-w-0">
              <Github className="h-5 w-5 shrink-0 text-white" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">GitHub Repo</p>
                <p className="truncate text-xs font-semibold text-white">Masrur-Siam/DhakaFlix</p>
              </div>
            </div>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-black hover:bg-zinc-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open</span>
            </a>
          </div>
        </div>

        {/* Device Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('pc')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold ring-1 transition ${
              tab === 'pc'
                ? 'bg-[#E50914] text-white ring-[#E50914]'
                : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
            }`}
          >
            <Laptop className="h-3.5 w-3.5 shrink-0" />
            <span>PC Setup</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('tv')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold ring-1 transition ${
              tab === 'tv'
                ? 'bg-[#E50914] text-white ring-[#E50914]'
                : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
            }`}
          >
            <Tv className="h-3.5 w-3.5 shrink-0" />
            <span>Smart TV</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('mobile')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold ring-1 transition ${
              tab === 'mobile'
                ? 'bg-[#E50914] text-white ring-[#E50914]'
                : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5 shrink-0" />
            <span>Mobile Setup</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('autosync')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold ring-1 transition ${
              tab === 'autosync'
                ? 'bg-[#E50914] text-white ring-[#E50914]'
                : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0" />
            <span>Auto Update</span>
          </button>
        </div>

        {/* Tab Contents */}
        {tab === 'pc' && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <h3 className="text-sm sm:text-base font-bold text-white">Easy Setup on PC (Windows / Mac / Linux)</h3>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                <strong>No-Server Direct Mode (Online GitHub Link):</strong> Open{' '}
                <code className="text-white">{GITHUB_PAGES_URL}</code> on DhakaFlix Wi-Fi. Click the Lock/Site-Info icon next to the URL → <strong>Site settings → Insecure content → Allow</strong>, then reload once. Online Bengali/English/Hindi subtitles &amp; browser-supported movies play immediately!
              </li>
              <li>
                <strong>No-Proxy HTTP Mode (Zero Chrome Settings):</strong> Double-click <code className="text-white">Start-PC-Direct.bat</code> to open on <code className="text-white">http://localhost:8080/</code>.
              </li>
              <li>
                <strong>Full Built-In FFmpeg Mode (MKV Dual Audio + x265 10-bit):</strong> Install Node.js + FFmpeg, then double-click <code className="text-white">Start-DhakaFlix.bat</code> (or run <code className="text-white">npm run dev</code>). Even <code className="text-white">{GITHUB_PAGES_URL}</code> auto-connects to it cleanly.
              </li>
            </ol>
          </div>
        )}

        {tab === 'tv' && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <h3 className="text-sm sm:text-base font-bold text-white">Easy Setup on Smart TV (Android TV / Google TV / WebOS / Tizen)</h3>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                <strong>Same Wi-Fi TV Browser (Best for MKV &amp; Subtitles):</strong> Run <code className="text-white">Start-DhakaFlix.bat</code> on your home PC, open <strong>Settings</strong> on PC to see your LAN URL (e.g. <code className="text-white">http://192.168.0.103:5173/</code>), and open that address in your TV browser (TV Bro / Chrome / Silk / Samsung Browser).
              </li>
              <li>
                <strong>TV Browser Directly (PC Off):</strong> Open <code className="text-white">{GITHUB_PAGES_URL}</code> in your TV browser (allow Mixed/Insecure Content if your TV browser asks), OR cast a Chrome tab from your PC/laptop directly to the TV!
              </li>
              <li>
                <strong>Remote Navigation Tip:</strong> Use TV D-Pad arrows or mouse pointer on cards, press <strong>Fullscreen (F)</strong> for theater view, and enjoy built-in online subtitles on the big screen.
              </li>
            </ol>
          </div>
        )}

        {tab === 'mobile' && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <h3 className="text-sm sm:text-base font-bold text-white">Easy Setup on Mobile (Android &amp; iPhone)</h3>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                <strong>Same Wi-Fi Browser:</strong> Keep <code className="text-white">Start-DhakaFlix.bat</code> running on PC, open{' '}
                <button type="button" onClick={() => { onClose(); onOpenSettings(); }} className="underline text-[#E50914] font-semibold">
                  Settings
                </button>{' '}
                to copy your <code className="text-white">http://192.168.x.x:5173/</code> link, and open it in mobile Chrome/Safari. Every MKV, Dual Audio track, subtitle, pinch-zoom &amp; Rotate Screen works inside the mobile browser.
              </li>
              <li>
                <strong>From Anywhere via GitHub Link:</strong> Run <code className="text-white">Start-DhakaFlix-Mobile.bat</code> (<code className="text-white">cloudflared</code>) and open the 1-tap <code className="text-white">{GITHUB_PAGES_URL}?proxy=...</code> link on your phone.
              </li>
              <li>
                <strong>24/7 PC-Off Mode:</strong> Host <code className="text-white">scripts/media-proxy.mjs</code> on an always-on BDIX VPS or spare mini-device with <code className="text-white">VITE_DEFAULT_PROXY_URL</code> so every browser works even while your personal PC is turned off.
              </li>
            </ol>
          </div>
        )}

        {tab === 'autosync' && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <h3 className="text-sm sm:text-base font-bold text-white">Automatic FTP Server Sync (Always Latest Uploads)</h3>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Instant Live Scan (<code className="text-white">/api/live-latest</code> + <code className="text-white">/api/live-episodes</code>):</strong> Whenever your local/BDIX proxy is connected, DhakaFlix checks the newest Movie &amp; Series FTP folders automatically on open and every 3 minutes in the background—new movies &amp; series become immediately playable without rebuilding.
              </li>
              <li>
                <strong>1-Click Windows Auto-Sync (<code className="text-white">Install-AutoSync-Task.bat</code>):</strong> Double-click <code className="text-white">Install-AutoSync-Task.bat</code> once to register a background task that runs every 3 hours while your PC is on and automatically updates <code className="text-white">https://masrur-siam.github.io/DhakaFlix/</code> with new uploads (or run <code className="text-white">Auto-Sync-Catalog.bat</code> anytime).
              </li>
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            Open Settings
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#E50914] px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
