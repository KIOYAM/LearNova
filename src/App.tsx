import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell, BookOpen, ChevronRight, ClipboardList, GraduationCap, LayoutDashboard, Library, LogOut, Menu, MessageCircle,
  Settings as SettingsIcon, ShieldCheck, School, Users, X,
} from 'lucide-react';
import { api, errorMessage } from './lib/api';
import { RouterContext, segments } from './lib/router';
import { UserContext } from './lib/user';
import type { Bootstrap, NotificationItem, User } from './lib/types';
import { Badge, Button, Spinner, ToastProvider, cx, initials, relative } from './ui';
import AuthPage from './pages/auth';
import Dashboard from './pages/dashboard';
import ClassroomsPage, { ClassroomPage } from './pages/classrooms';
import AssessmentsPage from './pages/assessments';
import AttemptPage from './pages/attempt';
import BuilderPage from './pages/builder';
import MaterialsPage from './pages/materials';
import LibraryPage from './pages/library';
import ToolsPage from './pages/tools';
import AdminPage from './pages/admin';
import SettingsPage from './pages/settings';
import InvitePage from './pages/invite';
import AchievementPage from './pages/achievement';
import { Empty } from './ui';

type NavItem = { label: string; path: string; icon: typeof LayoutDashboard };

const NAV: Record<User['role'], NavItem[]> = {
  student: [
    { label: 'Overview', path: '/', icon: LayoutDashboard },
    { label: 'Assessments', path: '/assessments', icon: ClipboardList },
    { label: 'Study tools', path: '/tools', icon: MessageCircle },
    { label: 'Settings', path: '/settings', icon: SettingsIcon },
  ],
  teacher: [
    { label: 'Overview', path: '/', icon: LayoutDashboard },
    { label: 'Classrooms', path: '/classrooms', icon: School },
    { label: 'Assessments', path: '/assessments', icon: ClipboardList },
    { label: 'Materials', path: '/materials', icon: Library },
    { label: 'Question bank', path: '/library', icon: BookOpen },
    { label: 'Settings', path: '/settings', icon: SettingsIcon },
  ],
  admin: [
    { label: 'Platform', path: '/', icon: LayoutDashboard },
    { label: 'Users', path: '/admin', icon: Users },
    { label: 'Classrooms', path: '/classrooms', icon: School },
    { label: 'Settings', path: '/settings', icon: SettingsIcon },
  ],
};

function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-lg shadow-brand/30">
        <GraduationCap className="h-5 w-5" aria-hidden />
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block font-display text-lg text-white">Learnova</span>
          <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-white/50">Teach · learn · assess</span>
        </span>
      )}
    </div>
  );
}

function Shell() {
  const [path, setPath] = useState(window.location.pathname);
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notice, setNotice] = useState('');

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (to === window.location.pathname + window.location.search) return;
    if (options?.replace) window.history.replaceState({}, '', to);
    else window.history.pushState({}, '', to);
    setPath(to);
    setMenuOpen(false);
    setBellOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await api.get<Bootstrap>('/api/bootstrap');
      setBootstrap(data);
    } catch {
      setBootstrap(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    void loadBootstrap();
    return () => window.removeEventListener('popstate', onPop);
  }, [loadBootstrap]);

  const user = bootstrap?.user ?? null;

  async function signOut() {
    try { await api.post('/api/auth/logout'); } catch { /* session may already be gone */ }
    setBootstrap(null);
    setNotifications([]);
    navigate('/');
  }

  async function openNotifications() {
    const next = !bellOpen;
    setBellOpen(next);
    if (next) {
      try {
        const data = await api.get<{ notifications: NotificationItem[] }>('/api/notifications');
        setNotifications(data.notifications);
        await api.post('/api/notifications/read');
        setBootstrap(old => old ? { ...old, unreadNotifications: 0 } : old);
      } catch (err) {
        setNotice(errorMessage(err));
      }
    }
  }

  const parts = useMemo(() => segments(path), [path]);
  const publicKey = parts[0] === 'achievement' ? 'achievement' : parts[0] === 'invite' ? 'invite' : null;

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <Logo />
          <Spinner label="Preparing your workspace…" />
        </div>
      </div>
    );
  }

  if (publicKey === 'achievement' && parts[1]) {
    return <AchievementPage id={parts[1]} />;
  }

  if (!user) {
    return <AuthPage inviteToken={publicKey === 'invite' ? parts[1] : undefined} onSignedIn={async () => { await loadBootstrap(); if (!path.startsWith('/invite/')) navigate('/'); }} />;
  }

  const nav = NAV[user.role];
  const active = (item: NavItem) => item.path === '/' ? path === '/' : path.startsWith(item.path);

  const sidebar = (
    <div className="flex h-full flex-col bg-ink px-3 py-4 text-white">
      <div className="px-2"><Logo /></div>
      <nav className="mt-6 flex-1 space-y-1" aria-label="Main navigation">
        {nav.map(item => (
          <button key={item.path} onClick={() => navigate(item.path)} aria-current={active(item) ? 'page' : undefined}
            className={cx('flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition', active(item) ? 'bg-white/10 text-white' : 'text-white/65 hover:bg-white/5 hover:text-white')}>
            <item.icon className="h-4 w-4 shrink-0" aria-hidden />
            {item.label}
          </button>
        ))}
      </nav>
      <div className="mt-4 border-t border-white/10 pt-3">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/90 text-xs font-bold text-white">{initials(user.name)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-[11px] uppercase tracking-wider text-white/45">{user.role === 'admin' ? 'Platform admin' : user.role}</p>
          </div>
        </div>
        <button onClick={signOut} className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/60 transition hover:bg-white/5 hover:text-white">
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <UserContext.Provider value={user}>
      <RouterContext.Provider value={{ path, navigate }}>
        <div className="min-h-screen lg:flex">
          <aside className="fixed inset-y-0 left-0 hidden w-60 lg:block">{sidebar}</aside>

          {menuOpen && (
            <div className="fixed inset-0 z-40 lg:hidden">
              <div className="absolute inset-0 bg-ink/50" onClick={() => setMenuOpen(false)} aria-hidden />
              <div className="relative h-full w-64">
                {sidebar}
                <button onClick={() => setMenuOpen(false)} aria-label="Close menu" className="absolute right-2 top-3 rounded-full p-2 text-white/70 hover:bg-white/10">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
          )}

          <div className="flex min-h-screen w-full flex-col lg:pl-60">
            <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-ink/10 bg-paper/90 px-4 py-3 backdrop-blur lg:px-8">
              <button onClick={() => setMenuOpen(true)} className="rounded-lg p-2 text-ink-500 hover:bg-ink/5 lg:hidden" aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </button>
              <div className="lg:hidden"><Logo compact /></div>
              <div className="flex-1" />
              <div className="relative">
                <button onClick={openNotifications} className="relative rounded-full border border-ink/10 bg-white p-2 text-ink-500 hover:text-ink" aria-label="Notifications">
                  <Bell className="h-5 w-5" />
                  {bootstrap && bootstrap.unreadNotifications > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">
                      {bootstrap.unreadNotifications > 9 ? '9+' : bootstrap.unreadNotifications}
                    </span>
                  )}
                </button>
                {bellOpen && (
                  <div className="absolute right-0 top-12 z-40 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-ink/10 bg-white shadow-xl">
                    <div className="flex items-center justify-between border-b border-ink/10 px-4 py-2.5">
                      <p className="text-sm font-semibold">Notifications</p>
                      <button onClick={() => setBellOpen(false)} className="text-ink-400 hover:text-ink" aria-label="Close notifications"><X className="h-4 w-4" /></button>
                    </div>
                    <div className="max-h-80 overflow-y-auto scroll-thin">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-6 text-center text-sm text-ink-400">You are all caught up.</p>
                      ) : notifications.map(item => (
                        <div key={item.id} className="border-b border-ink/5 px-4 py-3 last:border-0">
                          <p className="text-sm font-medium text-ink">{item.title}</p>
                          {item.body && <p className="mt-0.5 text-xs text-ink-500">{item.body}</p>}
                          <p className="mt-1 text-[11px] text-ink-400">{relative(item.created_at)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="hidden items-center gap-2 sm:flex">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand">{initials(user.name)}</span>
                <div className="leading-tight">
                  <p className="text-sm font-semibold text-ink">{user.name}</p>
                  <p className="text-[11px] text-ink-400">{user.email}</p>
                </div>
              </div>
            </header>

            {notice && (
              <div className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-bad/20 bg-bad-soft px-3 py-2 text-sm text-bad lg:mx-8">
                <span className="flex-1">{notice}</span>
                <button onClick={() => setNotice('')} aria-label="Dismiss"><X className="h-4 w-4" /></button>
              </div>
            )}

            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
              {parts.length === 0 && <Dashboard />}
              {parts[0] === 'classrooms' && !parts[1] && <ClassroomsPage />}
              {parts[0] === 'classrooms' && parts[1] && <ClassroomPage id={parts[1]} />}
              {parts[0] === 'assessments' && <AssessmentsPage />}
              {parts[0] === 'attempts' && parts[1] && <AttemptPage id={parts[1]} />}
              {parts[0] === 'tests' && parts[1] && <BuilderPage id={parts[1]} />}
              {parts[0] === 'materials' && <MaterialsPage />}
              {parts[0] === 'library' && <LibraryPage />}
              {parts[0] === 'tools' && <ToolsPage />}
              {parts[0] === 'settings' && <SettingsPage />}
              {parts[0] === 'admin' && (user.role === 'admin' ? <AdminPage /> : (
                <Empty icon={<ShieldCheck className="h-8 w-8" />} title="Administrator access only" hint="This area is available to platform administrators." />
              ))}
              {parts[0] === 'invite' && parts[1] && <InvitePage token={parts[1]} />}
              {parts[0] && !['classrooms', 'assessments', 'attempts', 'tests', 'materials', 'library', 'tools', 'settings', 'admin', 'invite'].includes(parts[0]) && (
                <Empty title="Page not found" hint="That link does not point to a Learnova page." action={<Button variant="primary" onClick={() => navigate('/')}>Back to overview</Button>} />
              )}
            </main>

            <footer className="no-print border-t border-ink/10 px-4 py-4 text-xs text-ink-400 lg:px-8">
              <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
                <span>Learnova · shared classrooms, materials and secure assessments</span>
                <span className="inline-flex items-center gap-1">Server-enforced grading <Badge tone="good">answer-safe</Badge></span>
              </div>
            </footer>
          </div>
        </div>
      </RouterContext.Provider>
    </UserContext.Provider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}
