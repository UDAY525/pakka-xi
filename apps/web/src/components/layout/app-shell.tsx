'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bell,
  Flame,
  Home,
  Layers,
  LogIn,
  MessageSquare,
  Moon,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { OfflineBanner } from '@/components/common/offline-banner';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { useUiStore } from '@/stores/ui-store';
import { cn, getInitials } from '@/lib/utils';

const DESKTOP_NAV = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/matches', label: 'Matches', icon: Flame },
  { href: '/rooms', label: 'Rooms', icon: Users },
  { href: '/leaderboards', label: 'Leaderboards', icon: Trophy },
  { href: '/rivalries', label: 'Rivalries', icon: Swords },
  { href: '/feed', label: 'Feed', icon: MessageSquare },
  { href: '/cards', label: 'Cards', icon: Layers },
  { href: '/wrapped', label: 'Wrapped', icon: Sparkles },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/settings', label: 'Settings', icon: Settings },
];

const MOBILE_NAV = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/matches', label: 'Matches', icon: Flame },
  { href: '/rooms', label: 'Rooms', icon: Users },
  { href: '/leaderboards', label: 'Board', icon: Trophy },
  { href: '/profile', label: 'Profile', icon: User },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;
  const { theme, toggleTheme } = useUiStore();

  const { data: notifData } = useQuery<{ unreadCount: number }>({
    queryKey: ['notifications'],
    queryFn: () => apiFetch('/notifications?limit=1'),
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const unreadCount = notifData?.unreadCount ?? 0;

  const profileHref = user ? `/profile/${user.username}` : '/login';

  return (
    <div className="min-h-screen bg-bg text-fg flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 border-r border-border bg-surface/80 backdrop-blur-sm z-30">
        <div className="h-16 px-5 flex items-center justify-between border-b border-border">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="h-8 w-8 rounded-lg bg-accent text-accent-fg flex items-center justify-center font-display font-bold text-sm tracking-tight">
              XI
            </span>
            <span className="font-display font-bold text-lg tracking-tight">PakkaXI</span>
          </Link>
          <button
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="h-8 w-8 rounded-lg border border-border flex items-center justify-center text-muted hover:text-fg hover:bg-surface-muted transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {DESKTOP_NAV.map((item) => {
            const Icon = item.icon;
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  active
                    ? 'bg-accent/15 text-accent'
                    : 'text-muted hover:text-fg hover:bg-surface-muted',
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.href === '/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-fg leading-none">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
          <Link
            href={profileHref}
            className={cn(
              'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
              pathname.startsWith('/profile')
                ? 'bg-accent/15 text-accent'
                : 'text-muted hover:text-fg hover:bg-surface-muted',
            )}
          >
            <User className="h-4 w-4 shrink-0" />
            <span>Profile</span>
          </Link>
        </nav>

        <div className="p-3 border-t border-border space-y-2">
          <div className="px-3 py-2 rounded-lg bg-surface-muted/60 flex items-center gap-2 text-[11px] text-muted">
            <Shield className="h-3.5 w-3.5 text-accent shrink-0" />
            <span>Free-to-play social cricket</span>
          </div>
          {user ? (
            <Link
              href={`/profile/${user.username}`}
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-surface-muted transition-colors"
            >
              <span
                className="h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                style={{
                  backgroundColor: user.favouriteTeam?.primaryColor || '#334155',
                  color: '#fff',
                }}
              >
                {getInitials(user.displayName)}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{user.displayName}</p>
                <p className="text-xs text-muted truncate">@{user.username}</p>
              </div>
            </Link>
          ) : (
            <Link
              href="/login"
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg bg-accent text-accent-fg font-semibold text-sm hover:opacity-90 transition-opacity"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign in</span>
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 md:pl-60 flex flex-col min-w-0">
        <OfflineBanner />
        {/* Mobile Header */}
        <header className="md:hidden h-14 px-4 flex items-center justify-between border-b border-border bg-surface/90 backdrop-blur-sm sticky top-0 z-30">
          <Link href="/" className="flex items-center gap-2">
            <span className="h-7 w-7 rounded-md bg-accent text-accent-fg flex items-center justify-center font-display font-bold text-xs">
              XI
            </span>
            <span className="font-display font-bold text-base">PakkaXI</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="h-8 w-8 rounded-lg border border-border flex items-center justify-center text-muted"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {!user && (
              <Link
                href="/login"
                className="px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-xs font-semibold"
              >
                Sign in
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 py-6 pb-24 md:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 h-16 bg-surface/95 backdrop-blur-sm border-t border-border flex items-center justify-around px-1 z-30">
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          const href = item.href === '/profile' ? profileHref : item.href;
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.label}
              href={href}
              className={cn(
                'flex flex-col items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-medium transition-colors',
                active ? 'text-accent' : 'text-muted',
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
