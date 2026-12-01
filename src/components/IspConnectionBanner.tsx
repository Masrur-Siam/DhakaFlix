import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, RefreshCw, Settings, ShieldAlert, X } from 'lucide-react';
import { buildMediaUrl, detectLocalProxyBridge, isHttpsOrigin } from '../lib/catalog';
import type { CatalogItem } from '../types';

interface IspConnectionBannerProps {
  probeItem?: CatalogItem;
  servers: Record<string, string>;
  customProxyUrl: string;
  onOpenSettings: () => void;
  onOpenSetup: () => void;
}

const DISMISS_KEY = 'dhakaflix_https_banner_dismissed';

export const IspConnectionBanner: React.FC<IspConnectionBannerProps> = ({
  probeItem,
  servers,
  customProxyUrl,
  onOpenSettings,
  onOpenSetup,
}) => {
  const [status, setStatus] = useState<'idle' | 'ok' | 'blocked'>('idle');
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [checking, setChecking] = useState(false);

  const runProbe = useCallback(async () => {
    if (!isHttpsOrigin() || customProxyUrl.trim() || !probeItem?.p) {
      setStatus('ok');
      return;
    }
    setChecking(true);
    const localBridge = await detectLocalProxyBridge(true);
    if (localBridge) {
      setStatus('ok');
      setChecking(false);
      return;
    }
    const url = buildMediaUrl(probeItem.s, probeItem.p, servers, probeItem.d);
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    const timer = window.setTimeout(() => {
      setStatus('blocked');
      setChecking(false);
    }, 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      setStatus('ok');
      setChecking(false);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      setStatus('blocked');
      setChecking(false);
    };
    img.src = `${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`;
  }, [probeItem, servers, customProxyUrl]);

  useEffect(() => {
    runProbe();
  }, [runProbe]);

  if (dismissed || status !== 'blocked') return null;

  return (
    <div className="relative z-30 mx-auto mt-16 max-w-[1440px] px-4 sm:px-6 lg:px-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs sm:text-sm text-amber-100 backdrop-blur-md">
        <div className="flex items-start gap-2.5 min-w-0">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div className="space-y-1">
            <p className="font-bold text-amber-200">
              ব্রাউজার সেটিংস না বদলেই Vercel-এ সব MKV ও পোস্টার চালাতে চাইলে:
            </p>
            <p className="text-xs text-amber-100/85 leading-relaxed">
              <code className="rounded bg-black/40 px-1 text-white">172.16.50.x</code> প্রাইভেট HTTP ISP সার্ভার হওয়ায় ব্রাউজার HTTPS-এ ব্লক করে। পিসিতে একবার <strong>Start-DhakaFlix.bat</strong> বা <code className="rounded bg-black/40 px-1 text-white">npm run proxy</code> চালু রাখলে এই সাইট কোনো সেটিংস ছাড়াই অটো-কানেক্ট হয়ে সব MKV/Dual-Audio প্লে করবে।
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
          <button
            type="button"
            disabled={checking}
            onClick={runProbe}
            className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-300 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking...' : 'Test Again'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenSetup}
            className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Setup Guide</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Proxy</span>
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => {
              setDismissed(true);
              try {
                sessionStorage.setItem(DISMISS_KEY, '1');
              } catch {
                // ignore
              }
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-amber-200 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
