import React from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Bolt,
  Bot,
  Globe,
  Moon,
  NotebookPen,
  Rss,
  Settings,
  Sun,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const NAV_ITEMS = [
  { to: '/feed/all', label: '推荐', icon: Rss },
  { to: '/feed/ai', label: 'AI', icon: Bot },
  { to: '/feed/power', label: '继保', icon: Bolt },
  { to: '/feed/world', label: '国际', icon: Globe },
  { to: '/notes', label: '笔记', icon: NotebookPen },
] as const;

export const HomeShell: React.FC = () => {
  const { theme, toggleTheme } = useApp();
  const location = useLocation();
  const activeIndex = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => location.pathname.startsWith(item.to))
  );

  return (
    <div className="ambient-canvas min-h-screen flex flex-col">
      {/* Compact Mobile-First App Top Bar */}
      <header className="sticky top-0 z-30 pt-3 px-4 sm:px-6 pointer-events-none">
        <div className="max-w-5xl mx-auto h-12 flex items-center justify-between gap-4">
          <Link
            to="/feed/all"
            className="pointer-events-auto glass-nav h-10 px-3.5 rounded-full inline-flex items-center gap-2 text-[14.5px] font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954]"
          >
            <span className="w-2 h-2 rounded-full bg-[#1db954]" aria-hidden="true" />
            <span>News view</span>
          </Link>

          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? '切换为浅色模式' : '切换为深色模式'}
              title={theme === 'dark' ? '浅色模式' : '深色模式'}
              className="glass-nav w-10 h-10 rounded-full inline-flex items-center justify-center text-slate-700 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-[#1ed760] transition-transform duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954]"
            >
              {theme === 'dark' ? (
                <Sun className="w-[16px] h-[16px]" />
              ) : (
                <Moon className="w-[16px] h-[16px]" />
              )}
            </button>

            <Link
              to="/settings"
              aria-label="设置"
              title="设置"
              className="glass-nav w-10 sm:w-auto sm:px-3.5 h-10 rounded-full inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-slate-700 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-[#1ed760] whitespace-nowrap transition-transform duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954]"
            >
              <Settings className="w-[16px] h-[16px]" />
              <span className="hidden sm:inline">设置</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Compact Tile Canvas */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 pb-dock-safe">
        <Outlet />
      </main>

      {/* Primary Floating Liquid Glass Bottom Navigation Dock (All Viewports) */}
      <nav
        aria-label="底部主导航"
        className="fixed bottom-dock-offset left-3 right-3 z-40 flex justify-center pointer-events-none"
      >
        <div className="pointer-events-auto glass-nav w-full max-w-[432px] rounded-[24px] p-1.5 shadow-xl">
          <div className="relative grid grid-cols-5 h-[50px]">
            <span
              aria-hidden="true"
              className="glass-lens absolute top-0 bottom-0 left-0 rounded-[18px] transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                width: '20%',
                transform: `translateX(${activeIndex * 100}%)`,
              }}
            />
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative z-10 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium whitespace-nowrap rounded-[18px] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954] ${
                    isActive
                      ? 'text-emerald-700 dark:text-[#1ed760]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`
                }
              >
                <Icon className="w-[17px] h-[17px]" strokeWidth={2} />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </div>
      </nav>
    </div>
  );
};
