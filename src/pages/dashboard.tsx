import { ArrowRight, BookOpen, CalendarClock, ClipboardList, Flame, GraduationCap, Plus, School, Sparkles, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import { useUser } from '../lib/user';
import type { Assessment, ClassroomSummary, ProgressResponse, Question, TestRow } from '../lib/types';
import { Badge, Button, Card, CardHead, Empty, ProgressBar, Spinner, Stat, formatDate, phaseTone, relative } from '../ui';

export default function Dashboard() {
  const user = useUser();
  if (user.role === 'student') return <StudentHome />;
  if (user.role === 'teacher') return <TeacherHome />;
  return <AdminHome />;
}

function StudentHome() {
  const user = useUser();
  const { navigate } = useRouter();
  const assessments = useAsync(() => api.get<{ assessments: Assessment[] }>('/api/student/assessments'), []);
  const progress = useAsync(() => api.get<ProgressResponse>('/api/student/progress'), []);

  const list = assessments.data?.assessments ?? [];
  const live = list.filter(item => item.phase === 'live');
  const upcoming = list.filter(item => item.phase === 'scheduled');
  const closed = list.filter(item => item.phase === 'closed').slice(0, 4);
  const summary = progress.data?.summary;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Student workspace</p>
          <h1 className="mt-1 text-3xl">Hello, {user.name.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-ink-500">Your assigned assessments, results and revision targets in one place.</p>
        </div>
        <Button variant="subtle" onClick={() => navigate('/tools')}><Sparkles className="h-4 w-4" aria-hidden /> Study tools</Button>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Available now" value={live.length} note={live.length ? 'Open until the scheduled end' : 'Nothing live right now'} icon={<ClipboardList className="h-4 w-4" />} />
        <Stat label="Average accuracy" value={summary ? summary.average + '%' : '—'} note={summary ? summary.tests + ' submitted attempts' : 'No attempts yet'} icon={<Flame className="h-4 w-4" />} />
        <Stat label="XP earned" value={summary?.xp ?? 0} note="10 XP per correct answer" icon={<GraduationCap className="h-4 w-4" />} />
        <Stat label="Reviews due" value={summary?.dueReviews ?? 0} note="Smart review queue" icon={<CalendarClock className="h-4 w-4" />} />
      </div>

      <Card>
        <CardHead title="Available assessments" subtitle="Only assessments assigned to your classrooms appear here."
          action={<Button size="sm" variant="ghost" onClick={() => assessments.reload()}>Refresh</Button>} />
        <div className="p-4 sm:p-5">
          {assessments.loading && !assessments.data ? <Spinner /> : assessments.error ? (
            <p className="text-sm text-bad">{assessments.error}</p>
          ) : live.length === 0 ? (
            <Empty icon={<ClipboardList className="h-7 w-7" />} title="Nothing is open right now"
              hint={upcoming.length ? 'Your next assessment opens ' + formatDate(upcoming[0].startAt) + '.' : 'Your teacher has not scheduled a live assessment yet.'} />
          ) : (
            <ul className="space-y-3">
              {live.map(item => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-ink/10 bg-paper/60 p-3 sm:p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{item.title}</p>
                      <Badge tone={item.mode === 'learning' ? 'brand' : 'warn'}>{item.mode === 'learning' ? 'Learning mode' : 'Demo/Test mode'}</Badge>
                      {item.attemptsUsed > 0 && <Badge tone="neutral">{item.attemptsUsed}/{item.attemptLimit} attempts used</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-500">{item.classroom} · {item.questionCount} questions · {item.durationMinutes} min · closes {formatDate(item.endAt)}</p>
                  </div>
                  <Button variant="primary" size="sm" onClick={() => navigate('/assessments')}>
                    {item.lastAttemptId ? 'Open' : 'Start'} <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHead title="Upcoming" subtitle="Scheduled by your teachers" />
          <div className="p-4 sm:p-5">
            {upcoming.length === 0 ? (
              <p className="text-sm text-ink-400">No scheduled assessments.</p>
            ) : (
              <ul className="space-y-3">
                {upcoming.map(item => (
                  <li key={item.id} className="rounded-lg border border-ink/10 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{item.title}</p>
                      <Badge tone="brand">Opens {formatDate(item.startAt, false)}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-ink-500">{item.classroom} · {formatDate(item.startAt)} → {formatDate(item.endAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHead title="Revision targets" subtitle="Built from your real answer history" action={<Button size="sm" variant="ghost" onClick={() => navigate('/tools')}>Open review</Button>} />
          <div className="p-4 sm:p-5">
            {!summary?.recommended.length ? (
              <p className="text-sm text-ink-400">Complete an assessment to see topic-level recommendations.</p>
            ) : (
              <ul className="space-y-3">
                {summary.recommended.slice(0, 4).map(item => (
                  <li key={item.chapter}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="truncate pr-2 font-medium text-ink">{item.chapter}</span>
                      <span className={item.accuracy < 50 ? 'font-semibold text-bad' : 'font-semibold text-accent'}>{item.accuracy}%</span>
                    </div>
                    <div className="mt-1.5"><ProgressBar value={item.accuracy} tone={item.accuracy < 50 ? 'bad' : 'brand'} label={item.chapter + ' accuracy'} /></div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {closed.length > 0 && (
        <Card>
          <CardHead title="Recently closed" subtitle="Results page opens only when your teacher releases answers." />
          <div className="p-2 sm:p-3">
            <ul className="divide-y divide-ink/5">
              {closed.map(item => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-2 py-3">
                  <div>
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-ink-400">{item.classroom} · closed {formatDate(item.endAt)}</p>
                  </div>
                  <Badge tone={phaseTone(item.phase)}>{item.phase}</Badge>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}
    </div>
  );
}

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
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Teacher workspace</p>
          <h1 className="mt-1 text-3xl">Good to see you, {user.name.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-ink-500">Run your classrooms, publish material and review learner performance.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => navigate('/materials')}><BookOpen className="h-4 w-4" aria-hidden /> Materials</Button>
          <Button variant="primary" onClick={() => navigate('/classrooms')}><Plus className="h-4 w-4" aria-hidden /> Classroom</Button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Classrooms" value={rooms.length} note={rooms.filter(room => !room.archived).length + ' active'} icon={<School className="h-4 w-4" />} />
        <Stat label="Students" value={students} note="Enrolled across your classrooms" icon={<Users className="h-4 w-4" />} />
        <Stat label="Live assessments" value={live.length} note={list.length + ' published in total'} icon={<ClipboardList className="h-4 w-4" />} />
        <Stat label="Submissions" value={submissions} note="On your recent assessments" icon={<GraduationCap className="h-4 w-4" />} />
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
                    <button onClick={() => navigate('/classrooms/' + room.id)} className="w-full rounded-lg border border-ink/10 p-3 text-left transition hover:border-brand/40 hover:bg-brand-soft/40">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold">{room.name}</p>
                        {room.archived ? <Badge tone="neutral">Archived</Badge> : <Badge tone="brand">{room.subject || 'General'}</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-ink-500">{room.students} students · {room.materials} shared materials · {room.tests} assessments</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHead title="Needs review" subtitle="AI-generated questions stay hidden from students until approved"
            action={<Button size="sm" variant="ghost" onClick={() => navigate('/library')}>Question bank</Button>} />
          <div className="p-4 sm:p-5">
            {drafts.loading && !drafts.data ? <Spinner /> : (drafts.data?.questions.length ?? 0) === 0 ? (
              <p className="text-sm text-ink-400">No questions waiting for review.</p>
            ) : (
              <ul className="space-y-2">
                {drafts.data!.questions.slice(0, 4).map(question => (
                  <li key={question.id} className="rounded-lg border border-accent/25 bg-accent-soft/50 p-2.5">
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
                    <p className="truncate text-sm font-medium">{test.title}</p>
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

function AdminHome() {
  const { navigate } = useRouter();
  const overview = useAsync(() => api.get<{
    users: { total: number; admins: number; teachers: number; students: number; suspended: number };
    classrooms: number; materials: { count: number; bytes: number }; tests: number; submissions: number; submissionsToday: number;
    recentAudit: Array<{ id: string; action: string; entity_type: string; detail: string; created_at: string; actor: string | null }>;
    topClassrooms: Array<{ id: string; name: string; owner: string; students: number; attempts: number }>;
  }>('/api/admin/overview'), []);

  const data = overview.data;
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Platform administration</p>
          <h1 className="mt-1 text-3xl">Platform overview</h1>
          <p className="mt-1 text-sm text-ink-500">Operational health, account activity and the audit trail.</p>
        </div>
        <Button variant="primary" onClick={() => navigate('/admin')}>Manage users</Button>
      </header>

      {overview.loading && !data ? <Spinner /> : overview.error ? <p className="text-sm text-bad">{overview.error}</p> : data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Accounts" value={data.users.total} note={data.users.admins + ' admins · ' + data.users.teachers + ' teachers'} icon={<Users className="h-4 w-4" />} />
            <Stat label="Classrooms" value={data.classrooms} note={data.tests + ' assessments created'} icon={<School className="h-4 w-4" />} />
            <Stat label="Submissions" value={data.submissions} note={data.submissionsToday + ' in the last 24 h'} icon={<ClipboardList className="h-4 w-4" />} />
            <Stat label="Stored materials" value={data.materials.count} note="Metadata only; files live in object storage" icon={<BookOpen className="h-4 w-4" />} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHead title="Most active classrooms" subtitle="By enrolled students" />
              <div className="p-4 sm:p-5">
                {data.topClassrooms.length === 0 ? <p className="text-sm text-ink-400">No classrooms yet.</p> : (
                  <ul className="space-y-2">
                    {data.topClassrooms.map(room => (
                      <li key={room.id} className="flex items-center justify-between gap-2 rounded-lg border border-ink/10 p-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{room.name}</p>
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
              <CardHead title="Recent audit events" subtitle="Sensitive actions are logged without secrets" />
              <div className="p-4 sm:p-5">
                {data.recentAudit.length === 0 ? <p className="text-sm text-ink-400">No audit events yet.</p> : (
                  <ul className="space-y-2.5">
                    {data.recentAudit.slice(0, 7).map(event => (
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
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
