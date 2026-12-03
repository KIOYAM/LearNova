import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell, BookOpen, ClipboardList, Compass, Crown, Home, LayoutDashboard, Library, LogOut, MessageCircle,
  School, Settings as SettingsIcon, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react';
import { api, errorMessage } from './lib/api';
import { Glass } from './components/glass';
import { BrandTile, MarkGlyph } from './components/effects';
import { StreakPill } from './components/kit';
import { useAsync } from './lib/hooks';
import { RouterContext, segments } from './lib/router';
import { streakFromDates } from './lib/streak';
import { UserContext } from './lib/user';
import type { Bootstrap, NotificationItem, ProgressResponse, User } from './lib/types';
import { Badge, Button, Empty, Modal, ToastProvider, cx, initials, relative } from './ui';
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
import ExplorePage from './pages/explore';
import PlansPage from './pages/plans';
import Landing from './pages/landing';

type NavItem = { label: string; path: string; icon: typeof Home; short?: string };

const NAV: Record<User['role'], NavItem[]> = {
  student: [
    { label: 'Home', path: '/', icon: Home },
    { label: 'Explore', path: '/explore', icon: Compass },
    { label: 'Assessments', path: '/assessments', icon: ClipboardList, short: 'Tests' },
    { label: 'Study', path: '/tools', icon: MessageCircle },
    { label: 'Profile', path: '/settings', icon: SettingsIcon },
  ],
  teacher: [
    { label: 'Home', path: '/', icon: Home },
    { label: 'Classrooms', path: '/classrooms', icon: School },
    { label: 'Assessments', path: '/assessments', icon: ClipboardList, short: 'Tests' },
    { label: 'Materials', path: '/materials', icon: Library },
    { label: 'Question bank', path: '/library', icon: BookOpen, short: 'Bank' },
    { label: 'Settings', path: '/settings', icon: SettingsIcon },
  ],
  admin: [
    { label: 'Platform', path: '/', icon: LayoutDashboard },
    { label: 'Users', path: '/admin', icon: Users },
    { label: 'Classrooms', path: '/classrooms', icon: School },
    { label: 'Settings', path: '/settings', icon: SettingsIcon },
  ],
};

const TAB_COUNT = 5;

function Wordmark({ light }: { light?: boolean }) {
  return (
    <span className="leading-none">
      <span className={cx('block font-display text-[21px] font-extrabold tracking-[-0.035em]', light ? 'text-white' : 'text-ink')}>Learnova</span>
    </span>
  );
}

function Splash() {
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-brand">
      <BrandTile size={72} />
      <p className="mt-4 font-display text-[34px] font-extrabold tracking-[-0.04em] text-white">Learnova</p>
      <div className="mt-8 h-1 w-24 overflow-hidden rounded-full bg-white/25">
        <div className="h-full w-1/2 animate-[shimmer_1.4s_linear_infinite] rounded-full bg-white/80" />
      </div>
    </div>
  );
}

function Shell() {
  const [path, setPath] = useState(window.location.pathname);
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [bellOpen, setBellOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (to === window.location.pathname + window.location.search) return;
    if (options?.replace) window.history.replaceState({}, '', to);
    else window.history.pushState({}, '', to);
    setPath(to);
    setBellOpen(false);
    setAccountOpen(false);
    window.scrollTo({ top: 0 });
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
  const progress = useAsync(
    () => (user?.role === 'student' ? api.get<ProgressResponse>('/api/student/progress') : Promise.resolve(null)),
    [user?.id, user?.role],
  );

  const streak = streakFromDates((progress.data?.attempts ?? []).map(item => item.submitted_at));
  const parts = useMemo(() => segments(path), [path]);
  const publicKey = parts[0] === 'achievement' ? 'achievement' : parts[0] === 'invite' ? 'invite' : null;
  // Separate entrances: /join/:portal (registration) and /login/:portal (sign in), where
  // portal is student, teacher or admin. Unknown values fall back to the chooser.
  const entrance = parts[0] === 'join' || parts[0] === 'login'
    ? (['student', 'teacher', 'admin'].includes(parts[1] ?? '') ? parts[1] as 'student' | 'teacher' | 'admin' : null)
    : null;

  async function signOut() {
    try { await api.post('/api/auth/logout'); } catch { /* session may already be gone */ }
    setBootstrap(null);
    setNotifications([]);
    setAccountOpen(false);
    navigate('/');
  }

  async function openNotifications() {
    setBellOpen(true);
    try {
      const data = await api.get<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(data.notifications);
      await api.post('/api/notifications/read');
      setBootstrap(old => (old ? { ...old, unreadNotifications: 0 } : old));
    } catch (err) {
      setNotice(errorMessage(err));
    }
  }

  if (!ready) return <Splash />;

  if (publicKey === 'achievement' && parts[1]) return <AchievementPage id={parts[1]} />;

  if (!user) {
    // The signed-out front door is the marketing landing page; /login/* and /join/* keep
    // their role-specific entrances so deep links and invites still work.
    const authPath = parts[0] === 'login' || parts[0] === 'join';
    if (!authPath && publicKey !== 'invite') {
      return (
        <Landing
          onStart={() => navigate('/join/student')}
          onSignIn={() => navigate('/login/student')}
        />
      );
    }
    return (
      <AuthPage
        inviteToken={publicKey === 'invite' ? parts[1] : undefined}
        portal={entrance}
        initialMode={parts[0] === 'login' ? 'signin' : parts[0] === 'join' ? 'register' : undefined}
        onSignedIn={async data => {
          // Use the freshly fetched bootstrap so the shell renders immediately, then send
          // each role to its own home instead of landing everyone on '/'.
          setBootstrap(data);
          setReady(true);
          if (path.startsWith('/invite/')) return;
          navigate(data.user.role === 'admin' ? '/admin' : '/', { replace: true });
        }}
      />
    );
  }

  if (parts[0] === 'plans') {
    return (
      <UserContext.Provider value={user}>
        <RouterContext.Provider value={{ path, navigate }}>
          <PlansPage />
        </RouterContext.Provider>
      </UserContext.Provider>
    );
  }

  const nav = NAV[user.role];
  const active = (item: NavItem) => (item.path === '/' ? path === '/' : path.startsWith(item.path));
  const tabs = nav.slice(0, TAB_COUNT);

  const rail = (
    <div className="flex h-full flex-col rounded-[24px] border border-ink/[0.06] bg-white p-3 shadow-card">
      <button onClick={() => navigate('/')} className="flex items-center gap-2.5 px-2 py-2 text-left">
        <span className="flex h-9 w-9 items-center justify-center rounded-[12px] bg-brand text-white">
          <MarkGlyph className="h-5 w-5" />
        </span>
        <Wordmark />
      </button>

      <nav className="mt-5 flex-1 space-y-1" aria-label="Main navigation">
        {nav.map(item => (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            aria-current={active(item) ? 'page' : undefined}
            className={cx(
              'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-bold transition',
              active(item) ? 'bg-brand-soft text-brand' : 'text-ink-500 hover:bg-paper hover:text-ink',
            )}
          >
            <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
            {item.label}
          </button>
        ))}
      </nav>

      <button
        onClick={() => navigate('/plans')}
        className="relative mt-3 overflow-hidden rounded-2xl bg-brand p-4 text-left text-white"
      >
        <Crown className="absolute right-2.5 top-2.5 h-4 w-4 text-white/50" aria-hidden />
        <p className="text-[13px] font-extrabold">{bootstrap?.entitlements?.planName ? bootstrap.entitlements.planName + ' plan' : 'Go further'}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-white/70">
          {bootstrap?.entitlements
            ? bootstrap.entitlements.usage.classrooms + ' of ' + (bootstrap.entitlements.limits.maxClassrooms || '∞') + ' classrooms in use'
            : 'See the plans and free allowance.'}
        </p>
        <span className="mt-2 inline-block rounded-[8px] bg-white/15 px-2 py-1 text-[11px] font-semibold">
          {bootstrap?.entitlements?.upgradeSuggested ? 'View plans' : 'Manage plan'}
        </span>
      </button>

      <div className="mt-3 border-t border-ink/[0.06] pt-2.5">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-extrabold text-brand">{initials(user.name)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold">{user.name}</p>
            <p className="truncate text-[11px] font-semibold capitalize text-ink-400">{user.role === 'admin' ? 'Platform admin' : user.role}</p>
          </div>
          <button onClick={signOut} aria-label="Sign out" className="rounded-full p-1.5 text-ink-400 transition hover:bg-paper hover:text-ink">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <UserContext.Provider value={user}>
      <RouterContext.Provider value={{ path, navigate }}>
        <div className="min-h-[100dvh]">
          <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] p-3 lg:block">{rail}</aside>

          <div className="lg:pl-[264px]">
            <header className="sticky top-0 z-30 border-b border-ink/[0.05] bg-paper/85 backdrop-blur-md lg:border-transparent lg:bg-transparent">
              <div className="mx-auto flex max-w-[1120px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-8 lg:py-5">
                <button onClick={() => navigate('/')} className="flex items-center gap-2 lg:hidden">
                  <span className="flex h-8 w-8 items-center justify-center rounded-[11px] bg-brand text-white">
                    <MarkGlyph className="h-4 w-4" />
                  </span>
                  <Wordmark />
                </button>

                <button
                  onClick={() => navigate('/explore')}
                  className="hidden max-w-[320px] flex-1 items-center gap-2 rounded-[10px] bg-white px-4 py-2.5 text-left text-[13px] font-semibold text-ink-400 shadow-card ring-1 ring-ink/[0.05] transition-colors hover:text-ink lg:flex"
                >
                  <Compass className="h-4 w-4" aria-hidden />
                  Explore classrooms, books and topics
                </button>

                <div className="flex-1 lg:hidden" />

                <div className="flex items-center gap-1.5">
                  {user.role === 'student' && (
                    <span className="hidden h-10 items-center gap-2 rounded-full bg-white/80 px-3 shadow-card ring-1 ring-ink/[0.05] backdrop-blur sm:flex">
                      <StreakPill days={streak} />
                      <span className="h-4 w-px bg-ink/15" aria-hidden />
                      <span className="text-[12px] font-bold text-ink-500">{progress.data?.summary.xp ?? 0} XP</span>
                    </span>
                  )}
                  {user.role === 'student' && (
                    <span className="flex h-10 items-center rounded-full bg-white/80 px-3 shadow-card ring-1 ring-ink/[0.05] backdrop-blur sm:hidden">
                      <StreakPill days={streak} />
                    </span>
                  )}

                  <button onClick={openNotifications} aria-label="Notifications" className="relative rounded-full bg-white p-2.5 text-ink-500 shadow-card ring-1 ring-ink/[0.05] transition hover:text-ink">
                    <Bell className="h-[18px] w-[18px]" aria-hidden />
                    {bootstrap && bootstrap.unreadNotifications > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-extrabold text-white">
                        {bootstrap.unreadNotifications > 9 ? '9+' : bootstrap.unreadNotifications}
                      </span>
                    )}
                  </button>

                  <button
                    onClick={() => setAccountOpen(true)}
                    aria-label="Your account"
                    className="flex items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-3 shadow-card ring-1 ring-ink/[0.05] transition hover:ring-ink/15"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-[11px] font-extrabold text-brand">{initials(user.name)}</span>
                    <span className="hidden text-[12px] font-bold text-ink-500 lg:block">{user.name.split(' ')[0]}</span>
                  </button>
                </div>
              </div>
            </header>

            {notice && (
              <div className="mx-auto mt-2 flex max-w-[1120px] items-start gap-2 px-4 sm:px-6 lg:px-8">
                <div className="flex flex-1 items-start gap-2 rounded-2xl border border-bad/20 bg-bad-soft px-3.5 py-2.5 text-[13px] text-bad">
                  <span className="flex-1">{notice}</span>
                  <button onClick={() => setNotice('')} aria-label="Dismiss"><X className="h-4 w-4" /></button>
                </div>
              </div>
            )}

            <main className="mx-auto w-full max-w-[1120px] px-4 pb-36 pt-3 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6">
              {parts.length === 0 && <Dashboard />}
              {parts[0] === 'explore' && <ExplorePage />}
              {parts[0] === 'plans' && <PlansPage />}
              {parts[0] === 'classrooms' && !parts[1] && <ClassroomsPage />}
              {parts[0] === 'classrooms' && parts[1] && <ClassroomPage id={parts[1]} />}
              {parts[0] === 'assessments' && <AssessmentsPage />}
              {parts[0] === 'attempts' && parts[1] && <AttemptPage id={parts[1]} />}
              {parts[0] === 'tests' && parts[1] && <BuilderPage id={parts[1]} />}
              {parts[0] === 'materials' && <MaterialsPage />}
              {parts[0] === 'library' && <LibraryPage />}
              {parts[0] === 'tools' && <ToolsPage />}
              {parts[0] === 'settings' && <SettingsPage />}
              {(parts[0] === 'login' || parts[0] === 'join') && <Dashboard />}
              {parts[0] === 'admin' && (user.role === 'admin' ? <AdminPage /> : (
                <Empty icon={<ShieldCheck className="h-8 w-8" />} title="Administrator access only" hint="This area is available to platform administrators." />
              ))}
              {parts[0] === 'invite' && parts[1] && <InvitePage token={parts[1]} />}
              {parts[0] && !['explore', 'plans', 'classrooms', 'assessments', 'attempts', 'tests', 'materials', 'library', 'tools', 'settings', 'admin', 'invite'].includes(parts[0]) && (
                <Empty title="Page not found" hint="That link does not point to a Learnova page." action={<Button variant="primary" onClick={() => navigate('/')}>Back to home</Button>} />
              )}
            </main>

            <footer className="no-print hidden border-t border-ink/[0.06] px-8 py-4 text-[11px] text-ink-400 lg:block">
              <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-2">
                <span>Learnova · shared classrooms, materials and secure assessments</span>
                <span className="inline-flex items-center gap-1">Server-enforced grading <Badge tone="good">answer-safe</Badge></span>
              </div>
            </footer>
          </div>

          {/* Mobile tab bar */}
          <nav aria-label="Primary" className="fixed inset-x-3 bottom-3 z-40 flex h-[70px] justify-center lg:hidden">
            <Glass radius={30} padding="5px 7px" className="h-full w-full">
              <div className="flex items-stretch justify-between gap-0.5">
                {tabs.map(item => {
                  const isActive = active(item);
                  return (
                    <button
                      key={item.path}
                      onClick={() => navigate(item.path)}
                      aria-current={isActive ? 'page' : undefined}
                      className={cx(
                        'flex min-w-[58px] flex-col items-center gap-1 rounded-[24px] px-2 py-2 transition',
                        isActive ? 'bg-brand-soft text-brand' : 'text-ink-500 hover:text-ink',
                      )}
                    >
                      <item.icon className="h-[21px] w-[21px]" aria-hidden />
                      <span className={cx('text-[10px] leading-none', isActive ? 'font-extrabold' : 'font-bold')}>{item.short ?? item.label}</span>
                    </button>
                  );
                })}
              </div>
            </Glass>
          </nav>

          {/* Notifications */}
          <Modal open={bellOpen} onClose={() => setBellOpen(false)} title="Notifications">
            {notifications.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-400">You are all caught up.</p>
            ) : (
              <ul className="-mx-1 divide-y divide-ink/[0.06]">
                {notifications.map(item => (
                  <li
                    key={item.id}
                    role={item.link ? 'button' : undefined}
                    tabIndex={item.link ? 0 : undefined}
                    onClick={() => {
                      if (!item.link) return;
                      setBellOpen(false);
                      navigate(item.link);
                    }}
                    onKeyDown={event => {
                      if (!item.link) return;
                      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setBellOpen(false); navigate(item.link); }
                    }}
                    className="px-1 py-3 transition hover:bg-paper/60"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
                        <Bell className="h-3.5 w-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-bold">{item.title}</p>
                        {item.body && <p className="mt-0.5 text-[13px] text-ink-500">{item.body}</p>}
                        <p className="mt-1 flex items-center gap-2 text-[11px] text-ink-400">
                          {relative(item.created_at)}
                          {item.channel && item.channel !== 'in_app' && <span className="rounded-full bg-paper px-1.5 py-0.5">{item.channel}</span>}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Modal>

          {/* Account */}
          <Modal open={accountOpen} onClose={() => setAccountOpen(false)} title="Your account">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-[14px] font-extrabold text-brand">{initials(user.name)}</span>
              <div className="min-w-0">
                <p className="truncate text-[15px] font-bold">{user.name}</p>
                <p className="truncate text-[12px] text-ink-500">{user.email}</p>
                <p className="mt-0.5 text-[11px] font-semibold capitalize text-ink-400">{user.role === 'admin' ? 'Platform admin' : user.role}</p>
              </div>
            </div>
            <div className="mt-4 space-y-1.5">
              {[
                { label: 'Settings and profile', icon: SettingsIcon, to: '/settings' },
                { label: 'Explore catalogue', icon: Compass, to: '/explore' },
                { label: 'Plans and free trial', icon: Crown, to: '/plans' },
                ...(user.role === 'student' ? [{ label: 'Study tools', icon: Sparkles, to: '/tools' }] : [{ label: 'Question bank', icon: BookOpen, to: '/library' }]),
              ].map(item => (
                <button
                  key={item.to}
                  onClick={() => { setAccountOpen(false); navigate(item.to); }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold text-ink transition hover:bg-paper"
                >
                  <item.icon className="h-4 w-4 text-ink-400" aria-hidden />
                  {item.label}
                </button>
              ))}
              <button onClick={signOut} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold text-bad transition hover:bg-bad-soft">
                <LogOut className="h-4 w-4" aria-hidden /> Sign out
              </button>
            </div>
          </Modal>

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
