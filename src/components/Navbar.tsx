import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Bookmark, Clock, Github, Search, Settings, X } from 'lucide-react';
import { GITHUB_REPO_URL } from '../lib/catalog';

export type NavTab = 'home' | 'movies' | 'series' | 'anime' | 'korean' | 'mylist' | 'history' | 'browse';

interface NavbarProps {
  activeTab: NavTab;
  searchQuery: string;
  myListCount: number;
  historyCount: number;
  onSelectTab: (tab: NavTab) => void;
  onSearchChange: (q: string) => void;
  onOpenSettings: () => void;
  onOpenSetup: () => void;
}

const DESKTOP_TABS: { id: NavTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'movies', label: 'Movies' },
  { id: 'series', label: 'TV Series' },
  { id: 'korean', label: 'Korean' },
  { id: 'anime', label: 'Anime' },
  { id: 'mylist', label: 'My List' },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  searchQuery,
  myListCount,
  historyCount,
  onSelectTab,
  onSearchChange,
  onOpenSettings,
  onOpenSetup,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        setMobileSearchOpen(true);
        setTimeout(() => inputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-300 ${
        scrolled
          ? 'bg-[#0b0b0e]/95 backdrop-blur-md border-b border-white/10 shadow-lg'
          : 'bg-gradient-to-b from-black/85 via-black/45 to-transparent'
      }`}
    >
      <div className="mx-auto flex h-14 sm:h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        {/* Brand + Desktop Links */}
        <div className="flex items-center gap-4 lg:gap-7 min-w-0">
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              onSelectTab('home');
            }}
            className="flex items-center gap-1.5 shrink-0 focus:outline-none"
          >
            <span className="font-display text-2xl sm:text-3xl tracking-wider text-[#E50914] drop-shadow">
              DHAKAFLIX
            </span>
          </button>

          <nav className="no-scrollbar hidden md:flex items-center gap-0.5 lg:gap-1.5 overflow-x-auto">
            {DESKTOP_TABS.map((tab) => {
              const isActive = activeTab === tab.id && !searchQuery;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    onSelectTab(tab.id);
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-md px-2.5 lg:px-3 py-1.5 text-xs lg:text-sm font-medium transition ${
                    isActive
                      ? 'bg-white/15 text-white font-semibold'
                      : 'text-zinc-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'mylist' && myListCount > 0 && (
                    <span className="ml-1.5 rounded-full bg-[#E50914] px-1.5 py-0.2 text-[10px] font-bold text-white">
                      {myListCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Controls: Search + History + Settings */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          {/* Desktop Search Bar */}
          <div className="hidden sm:flex items-center relative w-36 md:w-40 lg:w-64 xl:w-72">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-zinc-400" />
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search titles, year... ( / )"
              className="w-full rounded-full bg-white/10 py-1.5 pl-9 pr-8 text-sm text-white placeholder-zinc-400 ring-1 ring-white/15 backdrop-blur-md transition focus:bg-black/80 focus:outline-none focus:ring-white/40"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Mobile Search Toggle */}
          <button
            type="button"
            aria-label="Search"
            onClick={() => {
              setMobileSearchOpen((prev) => !prev);
              setTimeout(() => inputRef.current?.focus(), 60);
            }}
            className="flex sm:hidden h-9 w-9 items-center justify-center rounded-full bg-white/10 text-zinc-200 ring-1 ring-white/10"
          >
            {mobileSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
          </button>

          {/* My List Quick Icon (small screens between sm & md) */}
          <button
            type="button"
            aria-label="My List"
            onClick={() => {
              onSearchChange('');
              onSelectTab('mylist');
            }}
            className={`hidden sm:flex md:hidden relative h-9 w-9 items-center justify-center rounded-full ring-1 transition ${
              activeTab === 'mylist'
                ? 'bg-[#E50914] text-white ring-[#E50914]'
                : 'bg-white/10 text-zinc-200 ring-white/10 hover:bg-white/20'
            }`}
          >
            <Bookmark className="h-4 w-4" />
          </button>

          {/* History Button */}
          <button
            type="button"
            title="Watch History"
            onClick={() => {
              onSearchChange('');
              onSelectTab('history');
            }}
            className={`relative flex h-9 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-xs font-semibold ring-1 transition ${
              activeTab === 'history' && !searchQuery
                ? 'bg-white text-black ring-white'
                : 'bg-white/10 text-zinc-200 ring-white/15 hover:bg-white/20'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span className="hidden lg:inline">History</span>
            {historyCount > 0 && (
              <span className="rounded-full bg-[#E50914] px-1.5 text-[10px] font-bold text-white">
                {historyCount}
              </span>
            )}
          </button>

          {/* Setup Guide Button */}
          <button
            type="button"
            title="Setup Guide (PC / Mobile / Server Off)"
            onClick={onOpenSetup}
            className="flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-2.5 sm:px-3 text-xs font-semibold text-zinc-200 ring-1 ring-white/15 transition hover:bg-white/20 hover:text-white"
          >
            <BookOpen className="h-4 w-4" />
            <span className="hidden lg:inline">Setup</span>
          </button>

          {/* GitHub Repository Link */}
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="GitHub Repository"
            aria-label="GitHub Repository"
            className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-zinc-200 ring-1 ring-white/15 transition hover:bg-white/20 hover:text-white"
          >
            <Github className="h-4 w-4" />
          </a>

          {/* Settings Button */}
          <button
            type="button"
            title="Settings & Cache"
            onClick={onOpenSettings}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-zinc-200 ring-1 ring-white/15 transition hover:bg-white/20 hover:text-white"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mobile Expandable Search Bar */}
      {mobileSearchOpen && (
        <div className="sm:hidden border-t border-white/10 bg-[#0b0b0e]/95 px-4 py-2.5 backdrop-blur-md">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-zinc-400" />
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search movies, series, year..."
              className="w-full rounded-full bg-zinc-900 py-2 pl-9 pr-9 text-sm text-white placeholder-zinc-400 ring-1 ring-white/15 focus:outline-none focus:ring-[#E50914]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
                className="absolute right-3 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
