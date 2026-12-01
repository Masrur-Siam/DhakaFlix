import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Github,
  Laptop,
  ServerOff,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { GITHUB_REPO_URL } from '../lib/catalog';

interface SetupGuideModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}

type GuideTab = 'no-server' | 'pc-direct' | 'full-proxy' | 'mobile';

export const SetupGuideModal: React.FC<SetupGuideModalProps> = ({
  open,
  onClose,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<GuideTab>('no-server');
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
              <h2 className="text-lg sm:text-xl font-bold">DhakaFlix Setup &amp; GitHub Guide</h2>
              <p className="text-xs text-zinc-400">
                PC, Mobile &amp; Server-Off Vercel usage instructions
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

        {/* GitHub Repo Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.04] p-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <Github className="h-6 w-6 shrink-0 text-white" />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                GitHub Source Repository
              </p>
              <p className="truncate text-sm font-semibold text-white">
                {GITHUB_REPO_URL}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copy(GITHUB_REPO_URL, 'repo')}
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/20"
            >
              {copiedKey === 'repo' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'repo' ? 'Copied' : 'Copy'}</span>
            </button>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open Repo</span>
            </a>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('no-server')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold ring-1 transition ${
              tab === 'no-server'
                ? 'bg-[#E50914] text-white ring-[#E50914]'
                : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
            }`}
          >
            <ServerOff className="h-3.5 w-3.5 shrink-0" />
            <span>Server PC Off</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('pc-direct')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold ring-1 transition ${
              tab === 'pc-direct'
                ? 'bg-[#E50914] text-white ring-[#E50914]'
                : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
            }`}
          >
            <Laptop className="h-3.5 w-3.5 shrink-0" />
            <span>PC No-Server</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('full-proxy')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold ring-1 transition ${
              tab === 'full-proxy'
                ? 'bg-[#E50914] text-white ring-[#E50914]'
                : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
            }`}
          >
            <Terminal className="h-3.5 w-3.5 shrink-0" />
            <span>Full MKV Setup</span>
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
            <span>Mobile Guide</span>
          </button>
        </div>

        {/* Tab Contents */}
        {tab === 'no-server' && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <h3 className="text-sm sm:text-base font-bold text-white">
              Use Vercel 24/7 Even When Your Server PC is OFF
            </h3>
            <p>
              All <strong>39,554+ movies &amp; series</strong>, Search, My List, and Watch History run 100% as static data on Vercel even when your PC is turned off. Because DhakaFlix media servers (<code className="text-white">172.16.50.7/.10/.12/.14</code>) are private ISP HTTP IPs, follow this when your server PC is off:
            </p>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                <strong>On PC Browser (No Server Needed):</strong> Click the Lock/Tune icon in the address bar → <strong>Site settings → Insecure content → Allow</strong>, then reload. Posters and browser-compatible movies will play directly from DhakaFlix.
              </li>
              <li>
                <strong>For Unsupported MKV / HEVC / Dual Audio (No Server Needed):</strong> Inside any movie/episode or error popup, click <strong>Open in VLC Player</strong>, <strong>Play in Direct Tab</strong>, or <strong>Download</strong>.
              </li>
              <li>
                <strong>On Mobile (PC Off):</strong> Open any title on Vercel and tap <strong>MX Player</strong> (Android) or <strong>Open in VLC</strong> to stream every MKV &amp; audio track natively at full Wi-Fi speed.
              </li>
            </ol>
          </div>
        )}

        {tab === 'pc-direct' && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <h3 className="text-sm sm:text-base font-bold text-white">
              Run on Windows PC Without Running a Node Proxy Server
            </h3>
            <p>
              To browse posters and direct HTTP streams on PC over pure <code className="text-white">http://</code> (zero browser Mixed-Content settings, no Node proxy required while watching):
            </p>
            <div className="rounded-lg bg-black/50 p-3 font-mono text-xs text-emerald-300 space-y-1">
              <p>git clone {GITHUB_REPO_URL}.git</p>
              <p>cd DhakaFlix</p>
              <p>Start-PC-Direct.bat</p>
            </div>
            <p className="text-xs text-zinc-400">
              <strong>Start-PC-Direct.bat</strong> uses Windows&apos; built-in PowerShell HTTP server on{' '}
              <code className="text-zinc-200">http://localhost:8080/</code> so browsers connect directly to{' '}
              <code className="text-zinc-200">172.16.50.x</code> without HTTPS blocking. *(Note: Live MKV Dual Audio/HEVC transcoding still requires FFmpeg mode.)*
            </p>
          </div>
        )}

        {tab === 'full-proxy' && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <h3 className="text-sm sm:text-base font-bold text-white">
              Full Clone &amp; FFmpeg Setup (Dual Audio + Embedded Subtitles + Mobile H.264)
            </h3>
            <p className="text-xs text-zinc-400">
              Requires <strong>Node.js 18+</strong> and <strong>FFmpeg / FFprobe</strong> in system PATH.
            </p>
            <div className="relative rounded-lg bg-black/60 p-3 font-mono text-xs text-sky-300 space-y-1">
              <button
                type="button"
                onClick={() => copy(`git clone ${GITHUB_REPO_URL}.git\ncd DhakaFlix\nnpm install\nnpm run dev`, 'cmd')}
                className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded bg-white/10 px-2 py-1 text-[11px] font-sans font-semibold text-white hover:bg-white/20"
              >
                {copiedKey === 'cmd' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedKey === 'cmd' ? 'Copied' : 'Copy'}</span>
              </button>
              <p>git clone {GITHUB_REPO_URL}.git</p>
              <p>cd DhakaFlix</p>
              <p>npm install</p>
              <p>npm run dev</p>
            </div>
            <ul className="list-disc pl-5 space-y-1.5 text-xs">
              <li>On Windows, you can simply double-click <strong>Start-DhakaFlix.bat</strong>.</li>
              <li>Open <code className="text-white">http://localhost:5173</code> on PC (or visit Vercel HTTPS—it auto-bridges to local port 8787/5173).</li>
              <li>To refresh the 39,554+ title index from DhakaFlix servers anytime, run <code className="text-white">npm run sync</code>.</li>
            </ul>
          </div>
        )}

        {tab === 'mobile' && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-white/10 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <h3 className="text-sm sm:text-base font-bold text-white">
              Watch on Mobile (Android &amp; iOS)
            </h3>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                <strong>Same Wi-Fi (PC On):</strong> Run <code className="text-white">Start-DhakaFlix.bat</code> on PC, check the LAN URL in{' '}
                <button type="button" onClick={() => { onClose(); onOpenSettings(); }} className="underline text-[#E50914] font-semibold">
                  Settings
                </button>{' '}
                (e.g. <code className="text-white">http://192.168.0.x:5173</code>), and open it on your phone. Full Dual Audio, subtitles &amp; Rotate Screen work directly in mobile Chrome/Safari.
              </li>
              <li>
                <strong>Mobile Data / Anywhere (Tunnel):</strong> Run <code className="text-white">Start-DhakaFlix-Mobile.bat</code> (<code className="text-white">winget install Cloudflare.cloudflared</code> once) and open the 1-Tap <code className="text-white">?proxy=</code> link on your phone.
              </li>
              <li>
                <strong>PC Off (Direct Wi-Fi):</strong> Tap <strong>MX Player</strong> (Android) or <strong>Open in VLC Player</strong> on any movie/episode card to play raw MKVs with zero PC required.
              </li>
            </ol>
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
