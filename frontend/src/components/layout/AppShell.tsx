import React, { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Box,
  Cpu,
  FolderKanban,
  LayoutDashboard,
  PlusCircle,
  Settings,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAppStore } from '../../store/useAppStore';

interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { to: '/workspace', label: 'Workspace', icon: LayoutDashboard },
  { to: '/scan/new', label: 'New Object Scan', icon: PlusCircle },
  { to: '/library', label: 'Asset Library', icon: FolderKanban },
  { to: '/intelligence', label: 'Object Intelligence', icon: Sparkles },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({ title, subtitle, actions, children }) => {
  const systemStatus = useAppStore((s) => s.systemStatus);
  const refreshSystemStatus = useAppStore((s) => s.refreshSystemStatus);
  const theme = useAppStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (!systemStatus) {
      refreshSystemStatus();
    }
  }, [theme, systemStatus, refreshSystemStatus]);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--mm-bg)] text-[var(--mm-text)]">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--mm-border)] bg-[var(--mm-surface)] flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--mm-border)]">
            <Link to="/" className="focus:outline-none">
              <BrandLogo size={32} subtitle="Digital Twin Studio" />
            </Link>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto p-3" aria-label="Main navigation">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                      : 'text-slate-400 border border-transparent hover:bg-white/5 hover:text-slate-100'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Live Telemetry Summary */}
        <div className="hidden lg:block p-4 border-t border-[var(--mm-border)] space-y-2.5 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Box className="h-3.5 w-3.5 text-blue-400" />
              COLMAP Engine
            </span>
            <span
              className={`font-mono-tech text-[11px] ${
                systemStatus?.reconstruction_engine.available ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {systemStatus
                ? systemStatus.reconstruction_engine.available
                  ? 'READY'
                  : 'UNAVAILABLE'
                : '...'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-violet-400" />
              Gemini Vision
            </span>
            <span
              className={`font-mono-tech text-[11px] ${
                systemStatus?.gemini_configured ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {systemStatus
                ? systemStatus.gemini_configured
                  ? 'ACTIVE'
                  : 'METADATA MODE'
                : '...'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 border-b border-[var(--mm-border)] bg-[var(--mm-bg)]/85 backdrop-blur-md px-5 py-4 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-slate-100">
                {title}
              </h1>
              {subtitle && <p className="mt-0.5 text-xs sm:text-sm text-slate-400">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 mm-grid-backdrop">{children}</main>
      </div>
    </div>
  );
};
