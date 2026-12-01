import React from 'react';
import { Bookmark, Film, Home, Settings, Tv } from 'lucide-react';
import type { NavTab } from './Navbar';

interface MobileBottomNavProps {
  activeTab: NavTab;
  myListCount: number;
  onSelectTab: (tab: NavTab) => void;
  onOpenSettings: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  myListCount,
  onSelectTab,
  onOpenSettings,
}) => {
  const navItems: { id: NavTab | 'settings'; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: 'Home', icon: <Home className="h-5 w-5" /> },
    { id: 'movies', label: 'Movies', icon: <Film className="h-5 w-5" /> },
    { id: 'series', label: 'Series', icon: <Tv className="h-5 w-5" /> },
    { id: 'mylist', label: 'My List', icon: <Bookmark className="h-5 w-5" />, badge: myListCount },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
  ];

  return (
    <nav className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0b0b0e]/95 backdrop-blur-lg pb-safe">
      <div className="grid grid-cols-5 h-14">
        {navItems.map((item) => {
          const isActive = item.id !== 'settings' && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'settings') onOpenSettings();
                else onSelectTab(item.id);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition ${
                isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="relative">
                {item.icon}
                {item.badge ? (
                  <span className="absolute -right-2 -top-1 rounded-full bg-[#E50914] px-1 text-[9px] font-bold text-white">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </div>
              <span className={isActive ? 'text-[#E50914] font-semibold' : ''}>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
