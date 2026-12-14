import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ExternalLink,
  Images,
  LayoutDashboard,
  LogOut,
  MessagesSquare,
  Settings,
  Users,
} from 'lucide-react';
import { api } from '../api';
import { Logo, LogoMark } from '../components/Logo';
import { cx, statusTone } from '../components/ui';
import { useAuth } from '../context';
import type { LiveWahaState } from '../types';
import { initials } from '../lib/format';

const NAV_ITEMS = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/inbox', label: 'Inbox', icon: MessagesSquare, end: false },
  { to: '/app/knowledge', label: 'Knowledge', icon: BookOpen, end: false },
  { to: '/app/media', label: 'Media', icon: Images, end: false },
  { to: '/app/leads', label: 'Leads', icon: Users, end: false },
  { to: '/app/settings', label: 'Settings', icon: Settings, end: false },
];

const STATUS_LABEL: Record<string, string> = {
  WORKING: 'WhatsApp connected',
  SCAN_QR_CODE: 'Waiting for QR scan',
  STARTING: 'Starting session…',
  STOPPED: 'WhatsApp disconnected',
  FAILED: 'Session failed',
};

export function AppLayout() {
  const { tenant, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState(tenant?.settings.wahaStatus || 'STOPPED');
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (tenant?.settings.wahaStatus) setStatus(tenant.settings.wahaStatus);
  }, [tenant?.settings.wahaStatus]);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const live = await api<LiveWahaState>('/waha/status');
        if (!cancelled) setStatus(live.status);
      } catch {
        /* API unavailable — keep the last known status */
      }
      try {
        const list = await api<{ unread: number }>('/inbox/conversations');
        if (!cancelled) setUnread(list.unread || 0);
      } catch {
        /* ignore */
      }
    };
    void tick();
    const timer = window.setInterval(tick, 20000);
    const onVisible = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [location.pathname === '/app/inbox']);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  if (!tenant) return null;

  const dotColor =
    statusTone(status) === 'green'
      ? 'bg-brand'
      : statusTone(status) === 'amber'
        ? 'bg-warning'
        : statusTone(status) === 'blue'
          ? 'bg-[#5a8fc9]'
          : statusTone(status) === 'red'
            ? 'bg-danger'
            : 'bg-[#7c8b94]';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    cx(
      'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition',
      isActive
        ? 'bg-brand-soft text-brand-deep shadow-[inset_0_0_0_1px_rgba(18,140,74,0.14)]'
        : 'text-ink-soft hover:bg-paper hover:text-ink'
    );

  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-[#fdfcf9] lg:flex">
        <div className="px-5 pb-5 pt-6">
          <Link to="/app" aria-label="Lwazi dashboard">
            <Logo />
          </Link>
        </div>

        <div className="mx-4 rounded-2xl border border-line bg-paper p-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-sm font-semibold text-brand-dark">
              {initials(tenant.businessName)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold text-ink">{tenant.businessName}</div>
              <div className="truncate text-[11.5px] text-muted">{tenant.email}</div>
            </div>
          </div>
        </div>

        <nav className="mt-6 flex-1 space-y-1 px-3">
          <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-soft">
            Workspace
          </div>
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
              <item.icon size={17} strokeWidth={2} />
              <span className="flex-1">{item.label}</span>
              {item.label === 'Inbox' && unread > 0 && (
                <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#062b16]">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="space-y-3 p-4">
          <Link
            to="/app/settings"
            className="block rounded-2xl border border-line bg-white p-3.5 transition hover:border-brand-dark/25 hover:bg-paper"
          >
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
              <span className={cx('h-2 w-2 rounded-full', dotColor, status === 'WORKING' && 'animate-pulse')} />
              {STATUS_LABEL[status] || status}
            </div>
            <div className="mt-1.5 truncate font-mono text-[10.5px] text-muted">
              {tenant.settings.wahaSession}
            </div>
            <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-brand-dark">
              {status === 'WORKING' ? 'Manage connection' : 'Open connection settings'}
              <ExternalLink size={11} />
            </div>
          </Link>
          <div className="flex items-center justify-between gap-2 px-1">
            <Link to="/" className="text-[11.5px] text-muted transition hover:text-ink">
              View website
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-medium text-ink-soft transition hover:bg-paper hover:text-ink"
            >
              <LogOut size={13} />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
        <Link to="/app" aria-label="Lwazi dashboard">
          <Logo compact />
        </Link>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-ink-soft">
            <span className={cx('h-1.5 w-1.5 rounded-full', dotColor)} />
            {STATUS_LABEL[status] || status}
          </span>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="rounded-lg p-2 text-muted hover:bg-paper hover:text-ink"
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="lg:pl-[248px]">
        <div className="mx-auto w-full max-w-[1240px] px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-10 lg:pt-8">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cx(
                'relative flex flex-col items-center gap-1 px-1 py-2.5 text-[10px] font-medium transition',
                isActive ? 'text-brand-dark' : 'text-muted'
              )
            }
          >
            <span className="relative">
              <item.icon size={19} />
              {item.label === 'Inbox' && unread > 0 && (
                <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-bold leading-none text-[#062b16]">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </span>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
