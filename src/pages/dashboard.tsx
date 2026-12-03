import { useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, BookOpen, ChevronRight, ClipboardList, Flame, GraduationCap, Layers, Plus, School,
  Sparkles, Target, Timer, Users, Zap,
} from 'lucide-react';
import { BookCover, coverVariant } from '../components/covers';
import { GrainWash } from '../components/effects';
import { BookmarkButton, HScroll, IconTile, SectionTitle } from '../components/kit';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import { greeting, streakFromDates, todayLabel } from '../lib/streak';
import { useUser } from '../lib/user';
import type { Assessment, ClassroomSummary, ProgressResponse, Question, TestRow } from '../lib/types';
import { Badge, Button, Card, CardHead, Empty, Pager, ProgressBar, Spinner, Stat, cx, formatDate, phaseTone, plural, relative } from '../ui';

export default function Dashboard() {
  const user = useUser();
  if (user.role === 'student') return <StudentHome />;
  if (user.role === 'teacher') return <TeacherHome />;
  return <AdminHome />;
}

/* ================================= student ================================ */

const PLAN_UPSELL = [
  { title: 'Exam readiness', blurb: 'Practise, review, then test', tone: 'from-[#0B57FF] to-[#052C86]', icon: GraduationCap },
  { title: 'Daily reading', blurb: 'Ten minutes a day', tone: 'from-[#FF7A1A] to-[#A83A00]', icon: BookOpen },
  { title: 'Study circles', blurb: 'Learn with your class', tone: 'from-[#0F9D58] to-[#05512F]', icon: Users },
];

function StudentHome() {
  const user = useUser();
  const { navigate } = useRouter();
  const assessments = useAsync(() => api.get<{ assessments: Assessment[] }>('/api/student/assessments'), []);
  const progress = useAsync(() => api.get<ProgressResponse>('/api/student/progress'), []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);

  const list = assessments.data?.assessments ?? [];
  const live = list.filter(item => item.phase === 'live');
  const upcoming = list.filter(item => item.phase === 'scheduled');
  const summary = progress.data?.summary;
  const attempts = progress.data?.attempts ?? [];
  const streak = streakFromDates(attempts.map(item => item.submitted_at));
  const next = live[0] ?? upcoming[0] ?? list.find(item => item.lastAttemptId) ?? null;
  const suggestions = list.filter(item => item.id !== next?.id).slice(0, 6);
  const inProgress = attempts.slice(0, 3);

  function goPrimary() {
    if (next) navigate('/assessments');
    else navigate('/tools');
  }

  return (
    <div className="animate-fade-up pb-24 lg:pb-6">
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-ink-400">{todayLabel()}</p>
          <h1 className="mt-1 text-[30px] leading-tight sm:text-[34px]">
            {greeting()}, {user.name.split(' ')[0]}
          </h1>
        </div>
        <button onClick={() => navigate('/settings')} className="hidden shrink-0 rounded-full bg-white px-3 py-2 text-[12px] font-bold text-ink-500 shadow-card sm:block">
          {summary ? `${summary.xp} XP` : 'Your profile'}
        </button>
      </header>

      <button
        onClick={() => navigate('/tools')}
        className="mt-5 flex w-full items-center gap-3 rounded-[18px] border border-[#F4D9BE] bg-[#FDEFE1] px-4 py-3.5 text-left transition hover:bg-[#FCE6D2]"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/70">
          <Target className="h-5 w-5 text-accent" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#B4693B]">First for today</span>
          <span className="block text-[15px] font-bold text-ink">{streak > 0 ? `Keep your ${streak}-day streak alive` : 'Start a streak'}</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-[#B4693B]" aria-hidden />
      </button>

      {/* Hero */}
      <div className="relative mt-4 overflow-hidden rounded-[26px] bg-brand text-white shadow-blue">
        <GrainWash />
        <div className="relative z-10 flex min-h-[192px] items-center justify-between gap-3 p-5 sm:p-6">
          <div className="relative z-10 min-w-0 flex-1 pr-1">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-white/70">
              {next ? (live.length ? 'Open right now' : 'Coming up') : 'Daily read'}
            </p>
            <h2 className="mt-1.5 line-clamp-3 text-[26px] font-extrabold leading-[1.08] tracking-[-0.035em] text-white sm:text-[30px]">
              {next ? next.title : 'One calm read, every day'}
            </h2>
            <p className="mt-1.5 line-clamp-1 text-[13px] font-medium text-white/70">
              {next
                ? `${next.classroom} · ${next.questionCount} questions · ${next.durationMinutes} min`
                : 'A short summary tuned to your ratings'}
            </p>
            <button
              onClick={goPrimary}
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-1 py-1 pr-3 text-[14px] font-bold text-white backdrop-blur transition hover:bg-white/25"
            >
              <span className="rounded-full bg-white px-3 py-1.5 text-[13px] font-extrabold text-brand">{next ? (live.length ? 'Start now' : 'Preview') : 'Get it now'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {next && (
            <div className="relative -mr-1 w-[84px] shrink-0 rotate-[8deg] sm:w-[104px]" aria-hidden>
              <BookCover title={next.title} eyebrow={next.classroom} variant={coverVariant(3)} compact className="w-full" />
            </div>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {[
          { icon: Flame, label: 'Day streak', value: streak, tone: 'bg-accent-soft text-accent' },
          { icon: Zap, label: 'XP earned', value: summary?.xp ?? 0, tone: 'bg-sun-soft text-[#B98600]' },
          { icon: Sparkles, label: 'Accuracy', value: summary ? `${summary.average}%` : '—', tone: 'bg-brand-soft text-brand' },
        ].map(item => (
          <div key={item.label} className="rounded-2xl bg-white p-3 shadow-card">
            <span className={cx('flex h-7 w-7 items-center justify-center rounded-lg', item.tone)}>
              <item.icon className="h-3.5 w-3.5" aria-hidden />
            </span>
            <p className="mt-2 text-[20px] font-extrabold leading-none">{item.value}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-ink-400">{item.label}</p>
          </div>
        ))}
      </div>

      {/* Suggestions */}
      {suggestions.length > 0 && (
        <section className="mt-7">
          <SectionTitle title="You might also like" subtitle="Based on your ratings" action="See all" onAction={() => navigate('/explore')} />
          <HScroll className="mt-3">
            {suggestions.map((item, index) => (
              <div key={item.id} className="w-[148px] shrink-0">
                <div className="relative">
                  <BookcoverButton onClick={() => navigate('/assessments')}>
                    <BookCover title={item.title} eyebrow={item.classroom} footer={`${item.questionCount} questions`} variant={coverVariant(index)} />
                  </BookcoverButton>
                  <BookmarkButton label={item.title} />
                </div>
                <p className="mt-2 line-clamp-2 text-[13px] font-bold leading-snug">{item.title}</p>
                <p className="text-[11px] text-ink-500">{item.classroom}</p>
              </div>
            ))}
          </HScroll>
        </section>
      )}

      {/* Jump back in */}
      {inProgress.length > 0 && (
        <section className="mt-7">
          <SectionTitle title="Jump back in" />
          <div
            ref={scrollRef}
            onScroll={event => {
              const element = event.currentTarget;
              const width = element.clientWidth || 1;
              setSlide(Math.round(element.scrollLeft / width));
            }}
            className="snap-row -mx-4 mt-3 px-4 sm:-mx-1 sm:px-1"
          >
            {inProgress.map(item => {
              const percent = item.total ? Math.round((item.correct_count / item.total) * 100) : 0;
              return (
                <div key={item.id} className="w-[268px] shrink-0 rounded-xl2 bg-white p-4 shadow-card">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 text-[16px] font-extrabold leading-snug">{item.title}</p>
                    <button aria-label="More options" className="rounded-full p-1 text-ink-400 hover:bg-paper">
                      <span className="block h-1 w-1 rounded-full bg-current shadow-[0_4px_0_currentColor,0_-4px_0_currentColor]" />
                    </button>
                  </div>
                  <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-ink/10">
                    {percent > 0 && <span className="h-full bg-[#4CAF7D]" style={{ width: `${percent}%` }} />}
                    {percent > 0 && percent < 100 && <span className="h-full w-3 bg-accent" />}
                    {percent === 0 && <span className="h-full w-3 bg-accent" />}
                  </div>
                  <p className="mt-1.5 text-[12px] font-semibold text-ink-500">
                    {item.correct_count}/{item.total} answers correct
                  </p>
                  <button
                    onClick={() => navigate('/assessments')}
                    className="mt-3 w-full rounded-full bg-[#4B55E8] py-2.5 text-[14px] font-bold text-white transition hover:brightness-105"
                  >
                    Continue
                  </button>
                </div>
              );
            })}
          </div>
          {inProgress.length > 1 && (
            <div className="mt-3 flex items-center justify-center gap-1.5" aria-hidden>
              {inProgress.map((item, index) => (
                <span key={item.id} className={cx('h-2 rounded-full transition-all', slide === index ? 'w-2 bg-[#4B55E8]' : 'w-2 bg-ink/15')} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Recents */}
      <section className="mt-7">
        <SectionTitle title="Recents" action="See all" onAction={() => navigate('/assessments')} />
        {assessments.loading && !assessments.data ? (
          <Spinner label="Loading your activity…" />
        ) : attempts.length === 0 && live.length === 0 ? (
          <Empty
            icon={<ClipboardList className="h-7 w-7" />}
            title="Nothing opened yet"
            hint={upcoming.length ? `Your next assessment opens ${formatDate(upcoming[0].startAt)}.` : 'Your teacher has not scheduled an assessment yet.'}
          />
        ) : (
          <ul className="mt-2 divide-y divide-ink/[0.06]">
            {attempts.slice(0, 3).map((item, index) => (
              <li key={item.id}>
                <button onClick={() => navigate('/assessments')} className="flex w-full items-center gap-3 py-3 text-left">
                  <IconTile tone={index % 2 === 0 ? 'sky' : 'mint'}>
                    {item.mode === 'learning' ? <Layers className="h-5 w-5" aria-hidden /> : <ClipboardList className="h-5 w-5" aria-hidden />}
                  </IconTile>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold">{item.title}</span>
                    <span className="block text-[12px] text-ink-500">{item.correct_count}/{item.total} correct · {relative(item.submitted_at)}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-300" aria-hidden />
                </button>
              </li>
            ))}
            {live.slice(0, 2).map(item => (
              <li key={item.id}>
                <button onClick={() => navigate('/assessments')} className="flex w-full items-center gap-3 py-3 text-left">
                  <IconTile tone="accent">
                    <Timer className="h-5 w-5" aria-hidden />
                  </IconTile>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold">{item.title}</span>
                    <span className="block text-[12px] text-ink-500">{item.classroom} · open · {item.durationMinutes} min</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-good-soft px-2.5 py-1 text-[11px] font-bold text-good">Live</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Revision targets */}
      {summary && summary.recommended.length > 0 && (
        <section className="mt-7 rounded-xl2 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-extrabold">Revision targets</h2>
            <button onClick={() => navigate('/tools')} className="text-[13px] font-bold text-brand">Review</button>
          </div>
          <ul className="mt-3 space-y-3">
            {summary.recommended.slice(0, 3).map(item => (
              <li key={item.chapter}>
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="truncate font-semibold">{item.chapter}</span>
                  <span className={cx('font-bold', item.accuracy < 50 ? 'text-bad' : 'text-ink-500')}>{item.accuracy}%</span>
                </div>
                <div className="mt-1.5">
                  <ProgressBar value={item.accuracy} tone={item.accuracy < 50 ? 'bad' : 'brand'} label={item.chapter + ' accuracy'} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Plans */}
      <section className="mt-7">
        <SectionTitle title="Go further" subtitle="Guided paths built from your classrooms" />
        <HScroll className="mt-3">
          {PLAN_UPSELL.map(path => (
            <button
              key={path.title}
              onClick={() => navigate('/plans')}
              className={cx('relative flex h-[124px] w-[196px] shrink-0 flex-col justify-end overflow-hidden rounded-xl2 bg-gradient-to-br p-3.5 text-left text-white', path.tone)}
            >
              <path.icon className="absolute right-3 top-3 h-8 w-8 opacity-30" aria-hidden />
              <p className="text-[15px] font-extrabold">{path.title}</p>
              <p className="text-[11px] text-white/80">{path.blurb}</p>
            </button>
          ))}
        </HScroll>
      </section>

      {/*
        The old fixed "Scan the cover" pill lived here. It looked like a camera feature but
        only navigated to /explore, so it was removed rather than faking scanning. Real
        page-image capture happens through the book import flow (scanned-PDF OCR).
      */}
    </div>
  );
}

function BookcoverButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="block w-full text-left">
      {children}
    </button>
  );
}

/* ================================= teacher ================================ */

function TeacherHome() {
  const user = useUser();
  const { navigate } = useRouter();
  const classrooms = useAsync(() => api.get<{ classrooms: ClassroomSummary[] }>('/api/classrooms'), []);
  const tests = useAsync(() => api.get<{ tests: TestRow[] }>('/api/tests'), []);
  const drafts = useAsync(() => api.get<{ questions: Question[] }>('/api/questions?status=draft'), []);

  const rooms = classrooms.data?.classrooms ?? [];
  const students = rooms.reduce((sum, room) => sum + room.students, 0);
  const list = (tests.data?.tests ?? []).filter(test => test.published_at).slice(0, 5);
  const live = list.filter(test => test.phase === 'live');
  const submissions = list.reduce((sum, test) => sum + Number(test.submissions ?? 0), 0);

  return (
    <div className="animate-fade-up space-y-6 pb-24 lg:pb-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-ink-400">{todayLabel()}</p>
          <h1 className="mt-1 text-[30px] leading-tight sm:text-[34px]">{greeting()}, {user.name.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-ink-500">Run your classrooms, publish material and review learner performance.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => navigate('/materials')}><BookOpen className="h-4 w-4" aria-hidden /> Materials</Button>
          <Button variant="primary" onClick={() => navigate('/classrooms')}><Plus className="h-4 w-4" aria-hidden /> Classroom</Button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Classrooms" value={rooms.length} note={rooms.filter(room => !room.archived).length + ' active'} icon={<School className="h-4 w-4" />} />
        <Stat label="Students" value={students} note="Across your classrooms" icon={<Users className="h-4 w-4" />} />
        <Stat label="Live assessments" value={live.length} note={list.length + ' published'} icon={<ClipboardList className="h-4 w-4" />} />
        <Stat label="Submissions" value={submissions} note="On recent assessments" icon={<GraduationCap className="h-4 w-4" />} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHead title="Your classrooms" subtitle="Each classroom keeps its own students and material shares"
            action={<Button size="sm" variant="ghost" onClick={() => navigate('/classrooms')}>View all</Button>} />
          <div className="p-4 sm:p-5">
            {classrooms.loading && !classrooms.data ? <Spinner /> : rooms.length === 0 ? (
              <Empty icon={<School className="h-7 w-7" />} title="Create your first classroom"
                hint="Then invite students and share selected materials with it."
                action={<Button variant="primary" size="sm" onClick={() => navigate('/classrooms')}>Create classroom</Button>} />
            ) : (
              <ul className="space-y-2">
                {rooms.slice(0, 4).map(room => (
                  <li key={room.id}>
                    <button onClick={() => navigate('/classrooms/' + room.id)} className="w-full rounded-xl border border-ink/[0.07] p-3 text-left transition hover:border-brand/40 hover:bg-brand-soft/40">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-bold">{room.name}</p>
                        {room.archived ? <Badge tone="neutral">Archived</Badge> : <Badge tone="brand">{room.subject || 'General'}</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-ink-500">{plural(room.students, 'student')} · {plural(room.materials, 'shared material')} · {plural(room.tests, 'assessment')}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHead title="Needs review" subtitle="Generated questions stay hidden until approved"
            action={<Button size="sm" variant="ghost" onClick={() => navigate('/library')}>Question bank</Button>} />
          <div className="p-4 sm:p-5">
            {drafts.loading && !drafts.data ? <Spinner /> : (drafts.data?.questions.length ?? 0) === 0 ? (
              <p className="text-sm text-ink-400">No questions waiting for review.</p>
            ) : (
              <ul className="space-y-2">
                {drafts.data!.questions.slice(0, 4).map(question => (
                  <li key={question.id} className="rounded-xl border border-accent/25 bg-accent-soft/50 p-2.5">
                    <p className="line-clamp-2 text-sm text-ink">{question.prompt}</p>
                    <p className="mt-1 text-[11px] text-ink-500">{question.chapter} · {question.difficulty} · draft</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHead title="Recent assessments" subtitle="Scores are graded on the server" action={<Button size="sm" variant="ghost" onClick={() => navigate('/assessments')}>All assessments</Button>} />
        <div className="p-2 sm:p-3">
          {list.length === 0 ? (
            <p className="px-3 py-6 text-sm text-ink-400">Nothing published yet. Open a classroom to create an assessment.</p>
          ) : (
            <ul className="divide-y divide-ink/5">
              {list.map(test => (
                <li key={test.id} className="flex flex-wrap items-center justify-between gap-2 px-2 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{test.title}</p>
                    <p className="text-xs text-ink-400">{test.classroom} · {test.questions} questions · {test.submissions} submissions · updated {relative(test.updated_at)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={phaseTone(test.phase)}>{test.phase}</Badge>
                    <Button size="sm" variant="ghost" onClick={() => navigate('/tests/' + test.id)}>Open</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}

/* ================================== admin ================================= */

function AdminHome() {
  const { navigate } = useRouter();
  const overview = useAsync(() => api.get<{
    users: { total: number; admins: number; teachers: number; students: number; suspended: number };
    classrooms: number; materials: { count: number; bytes: number }; tests: number; submissions: number; submissionsToday: number;
    recentAudit: Array<{ id: string; action: string; entity_type: string; detail: string; created_at: string; actor: string | null }>;
    topClassrooms: Array<{ id: string; name: string; owner: string; students: number; attempts: number }>;
  }>('/api/admin/overview'), []);
  // The overview returns a preview of the trail; the audit feed itself is read page
  // by page from the same table the Audit log tab uses.
  const [auditPage, setAuditPage] = useState(1);
  const audit = useAsync(() => api.get<{
    events: Array<{ id: string; action: string; entity_type: string; detail: string; created_at: string; actor: string | null }>;
    page: number; pages: number; total: number;
  }>('/api/admin/audit?page=' + auditPage), [auditPage]);

  const data = overview.data;
  return (
    <div className="animate-fade-up space-y-6 pb-24 lg:pb-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-ink-400">Platform administration</p>
          <h1 className="mt-1 text-[30px] leading-tight sm:text-[34px]">Platform overview</h1>
          <p className="mt-1 text-sm text-ink-500">Operational health, account activity and the audit trail.</p>
        </div>
        <Button variant="primary" onClick={() => navigate('/admin')}>Manage users</Button>
      </header>

      {overview.loading && !data ? <Spinner /> : overview.error ? <p className="text-sm text-bad">{overview.error}</p> : data && (
        <>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Stat label="Accounts" value={data.users.total} note={data.users.admins + ' admins · ' + data.users.teachers + ' teachers'} icon={<Users className="h-4 w-4" />} />
            <Stat label="Classrooms" value={data.classrooms} note={data.tests + ' assessments created'} icon={<School className="h-4 w-4" />} />
            <Stat label="Submissions" value={data.submissions} note={data.submissionsToday + ' in the last 24 h'} icon={<ClipboardList className="h-4 w-4" />} />
            <Stat label="Stored materials" value={data.materials.count} note="Metadata only; files in R2" icon={<BookOpen className="h-4 w-4" />} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHead title="Most active classrooms" subtitle="By enrolled students" />
              <div className="p-4 sm:p-5">
                {data.topClassrooms.length === 0 ? <p className="text-sm text-ink-400">No classrooms yet.</p> : (
                  <ul className="space-y-2">
                    {data.topClassrooms.map(room => (
                      <li key={room.id} className="flex items-center justify-between gap-2 rounded-xl border border-ink/[0.07] p-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">{room.name}</p>
                          <p className="text-xs text-ink-400">{room.owner} · {room.students} students · {room.attempts} submissions</p>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => navigate('/classrooms/' + room.id)}>Open</Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>

            <Card>
              <CardHead title="Recent audit events" subtitle="Sensitive actions are logged without secrets"
                action={<Button size="sm" variant="ghost" onClick={() => navigate('/admin')}>Full audit log</Button>} />
              <div className="p-4 sm:p-5">
                {audit.loading && !audit.data ? <Spinner label="Loading audit events…" /> : audit.error ? (
                  <p className="text-sm text-bad">{audit.error}</p>
                ) : (audit.data?.events.length ?? 0) === 0 ? (
                  <p className="text-sm text-ink-400">No audit events yet.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {audit.data!.events.map(event => (
                      <li key={event.id} className="text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-brand">{event.action}</span>
                          <span className="text-[11px] text-ink-400">{relative(event.created_at)}</span>
                        </div>
                        <p className="text-xs text-ink-500">{event.actor ?? 'system'} · {event.entity_type}{event.detail ? ' · ' + event.detail : ''}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {audit.data && <Pager page={audit.data.page} pages={audit.data.pages} onPage={setAuditPage} />}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
